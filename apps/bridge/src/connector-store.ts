// コネクター（MCP と OAuth）の保存（ADR 0211）。
//
// - 置き場所は設定と同じディレクトリの connector-state.json（権限 0600。設定と同じ扱い）。
// - 保持するのは、登録したクライアント（名前・リダイレクト先）、許可（範囲・アクセストークンと refresh token の
//   SHA-256）、接続コードの SHA-256 と失敗の回数、所有者の確認の失敗の記録だけ。トークン・コードの平文は置かない。
// - CLI（接続コードの発行・一覧・失効）と serve の両方が同じファイルを読み書きする。serve は要求ごとに読み直すので、
//   CLI の失効はすぐに効く。書き込みは一時ファイル → rename で置き換える（途中の形を読ませない）。
// - 読めない・形が違うときは例外にする（閉じる側に倒す。黙って空にすると許可の記録を失う）。

import { createHash } from 'node:crypto';
import { chmod, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

export type ConnectorScope = 'buddy.read' | 'buddy.write';

export interface StoredClient {
  readonly client_id: string;
  // クライアントが名乗った名前（検証していない。同意の画面では「名乗っている名前」として出す）。
  readonly client_name: string | null;
  readonly redirect_uris: readonly string[];
  readonly created_at: string;
}

export interface StoredGrant {
  readonly grant_id: string;
  readonly client_id: string;
  readonly scopes: readonly ConnectorScope[];
  readonly resource: string;
  readonly created_at: string;
  readonly last_used_at: string;
  readonly access_hash: string;
  readonly access_expires_at: string;
  readonly refresh_hash: string;
  readonly refresh_expires_at: string;
  // 回転で使い終わった refresh token の hash（再利用の検出に使う。新しい順に最大 20 件）。
  readonly previous_refresh_hashes: readonly string[];
}

export interface StoredConnectCode {
  readonly hash: string;
  readonly expires_at: string;
  readonly failures: number;
}

export interface ConnectorState {
  readonly version: 1;
  readonly clients: readonly StoredClient[];
  readonly grants: readonly StoredGrant[];
  readonly connect_code: StoredConnectCode | null;
  // 所有者の確認の失敗の時刻（直近の窓の分だけ）と、止めている期限。
  readonly owner_failures: readonly string[];
  readonly locked_until: string | null;
}

export const emptyConnectorState = (): ConnectorState => ({
  version: 1,
  clients: [],
  grants: [],
  connect_code: null,
  owner_failures: [],
  locked_until: null,
});

export interface ConnectorStore {
  read(): Promise<ConnectorState>;
  // 読み直した状態から次の状態と結果を作り、書く。同じプロセスの中では順に行う。
  update<T>(
    change: (state: ConnectorState) => {
      readonly state: ConnectorState;
      readonly result: T;
    },
  ): Promise<T>;
}

export const sha256Hex = (value: string): string =>
  createHash('sha256').update(value, 'utf8').digest('hex');

export class ConnectorStateInvalidError extends Error {
  constructor() {
    super('connector_state_invalid');
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const isString = (value: unknown): value is string => typeof value === 'string';
const isStringArray = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(isString);
const isScope = (value: unknown): value is ConnectorScope =>
  value === 'buddy.read' || value === 'buddy.write';

function parseClient(value: unknown): StoredClient {
  if (
    !isRecord(value) ||
    !isString(value['client_id']) ||
    !(value['client_name'] === null || isString(value['client_name'])) ||
    !isStringArray(value['redirect_uris']) ||
    !isString(value['created_at'])
  )
    throw new ConnectorStateInvalidError();
  return {
    client_id: value['client_id'],
    client_name: value['client_name'],
    redirect_uris: value['redirect_uris'],
    created_at: value['created_at'],
  };
}

function parseGrant(value: unknown): StoredGrant {
  if (!isRecord(value)) throw new ConnectorStateInvalidError();
  const scopes = value['scopes'];
  const strings = [
    'grant_id',
    'client_id',
    'resource',
    'created_at',
    'last_used_at',
    'access_hash',
    'access_expires_at',
    'refresh_hash',
    'refresh_expires_at',
  ] as const;
  if (
    !strings.every((key) => isString(value[key])) ||
    !Array.isArray(scopes) ||
    !scopes.every(isScope) ||
    !isStringArray(value['previous_refresh_hashes'])
  )
    throw new ConnectorStateInvalidError();
  return {
    grant_id: value['grant_id'] as string,
    client_id: value['client_id'] as string,
    scopes,
    resource: value['resource'] as string,
    created_at: value['created_at'] as string,
    last_used_at: value['last_used_at'] as string,
    access_hash: value['access_hash'] as string,
    access_expires_at: value['access_expires_at'] as string,
    refresh_hash: value['refresh_hash'] as string,
    refresh_expires_at: value['refresh_expires_at'] as string,
    previous_refresh_hashes: value['previous_refresh_hashes'],
  };
}

export function parseConnectorState(value: unknown): ConnectorState {
  if (
    !isRecord(value) ||
    value['version'] !== 1 ||
    !Array.isArray(value['clients']) ||
    !Array.isArray(value['grants']) ||
    !isStringArray(value['owner_failures']) ||
    !(value['locked_until'] === null || isString(value['locked_until']))
  )
    throw new ConnectorStateInvalidError();
  const code = value['connect_code'];
  let connectCode: StoredConnectCode | null = null;
  if (code !== null) {
    if (
      !isRecord(code) ||
      !isString(code['hash']) ||
      !isString(code['expires_at']) ||
      typeof code['failures'] !== 'number' ||
      !Number.isInteger(code['failures'])
    )
      throw new ConnectorStateInvalidError();
    connectCode = {
      hash: code['hash'],
      expires_at: code['expires_at'],
      failures: code['failures'],
    };
  }
  return {
    version: 1,
    clients: value['clients'].map(parseClient),
    grants: value['grants'].map(parseGrant),
    connect_code: connectCode,
    owner_failures: value['owner_failures'],
    locked_until: value['locked_until'],
  };
}

// 同じプロセスの中で更新を 1 つずつ行うための鎖。
function serialize(): <T>(task: () => Promise<T>) => Promise<T> {
  let chain: Promise<unknown> = Promise.resolve();
  return <T>(task: () => Promise<T>): Promise<T> => {
    const next = chain.then(task, task);
    chain = next.catch(() => undefined);
    return next;
  };
}

export function connectorStatePath(configPath: string): string {
  return join(dirname(configPath), 'connector-state.json');
}

export function createFileConnectorStore(path: string): ConnectorStore {
  const queue = serialize();
  const read = async (): Promise<ConnectorState> => {
    let text: string;
    try {
      text = await readFile(path, 'utf8');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT')
        return emptyConnectorState();
      throw error;
    }
    let value: unknown;
    try {
      value = JSON.parse(text) as unknown;
    } catch {
      throw new ConnectorStateInvalidError();
    }
    return parseConnectorState(value);
  };
  const write = async (state: ConnectorState): Promise<void> => {
    await mkdir(dirname(path), { recursive: true, mode: 0o700 });
    const temporary = `${path}.${process.pid}.tmp`;
    await writeFile(temporary, `${JSON.stringify(state, null, 2)}\n`, {
      encoding: 'utf8',
      mode: 0o600,
    });
    await chmod(temporary, 0o600);
    await rename(temporary, path);
  };
  return {
    read: () => queue(read),
    update: <T>(
      change: (state: ConnectorState) => {
        readonly state: ConnectorState;
        readonly result: T;
      },
    ) =>
      queue(async () => {
        const next = change(await read());
        await write(next.state);
        return next.result;
      }),
  };
}

// 試験と、保存を持たない使い方のための記憶の中の保存。
export function createMemoryConnectorStore(
  initial: ConnectorState = emptyConnectorState(),
): ConnectorStore & { snapshot(): ConnectorState } {
  let state = structuredClone(initial);
  const queue = serialize();
  return {
    read: () => queue(async () => structuredClone(state)),
    update: <T>(
      change: (current: ConnectorState) => {
        readonly state: ConnectorState;
        readonly result: T;
      },
    ) =>
      queue(async () => {
        const next = change(structuredClone(state));
        state = structuredClone(next.state);
        return next.result;
      }),
    snapshot: () => structuredClone(state),
  };
}
