// 経路の表（api-routes.ts）が OpenAPI（packages/contracts/openapi.yaml）と同じであることの試験（ADR 0020）。
// OpenAPI の YAML を試験の中で読み、方法・パス・パスの値・クエリー・本文の定義名・Buddy-Input-Origin・101 を照合する。

import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { parse } from 'yaml';
import { DEVICE_TOKEN_PATTERN } from './api-auth.js';
import { ROUTE_CHECKS } from '@buddy/domain';
import { DECLARED_LOCK_STATES } from './api-environment.js';
import { API_ROUTES, matchRoute } from './api-routes.js';
import { API_VERSION, INPUT_ORIGINS } from './api-server.js';

const SCHEMA_REF = './schemas/buddy.schema.json#/$defs/';

interface Parameter {
  readonly $ref?: string;
  readonly name?: string;
  readonly in?: string;
  readonly required?: boolean;
  readonly schema?: {
    readonly $ref?: string;
    readonly enum?: readonly string[];
  };
}
interface Operation {
  readonly operationId: string;
  readonly parameters?: readonly Parameter[];
  readonly requestBody?: {
    readonly content: Readonly<
      Record<string, { readonly schema: { readonly $ref: string } }>
    >;
  };
  readonly responses: Readonly<Record<string, unknown>>;
}
interface Spec {
  readonly info: { readonly version: string };
  readonly paths: Readonly<Record<string, Readonly<Record<string, Operation>>>>;
  readonly components: {
    readonly parameters: Readonly<Record<string, Parameter>>;
    readonly schemas?: unknown;
  };
}

const spec = parse(
  await readFile(
    new URL('../../../packages/contracts/openapi.yaml', import.meta.url),
    'utf8',
  ),
) as Spec;
const schema = JSON.parse(
  await readFile(
    new URL(
      '../../../packages/contracts/schemas/buddy.schema.json',
      import.meta.url,
    ),
    'utf8',
  ),
) as {
  $defs: Record<string, { properties?: Record<string, { pattern?: string }> }>;
};

const resolve = (parameter: Parameter): Parameter =>
  parameter.$ref
    ? (spec.components.parameters[parameter.$ref.split('/').pop() ?? ''] ?? {})
    : parameter;
const defName = (ref: string | undefined): string => {
  if (ref === undefined || !ref.startsWith(SCHEMA_REF))
    throw new Error(`unexpected schema reference: ${String(ref)}`);
  return ref.slice(SCHEMA_REF.length);
};

test(
  'the route table matches every OpenAPI operation',
  { timeout: 30_000 },
  () => {
    const operations = Object.entries(spec.paths).flatMap(([path, item]) =>
      Object.entries(item).map(([method, operation]) => ({
        path,
        method: method.toUpperCase(),
        operation,
      })),
    );
    // 気づきの一覧・根拠の再取得・状態の変更（B11-04 P2、ADR 0130）で 3 つ増えた。
    // 選べる取得対象（listConnectionTargetOptions、ADR 0145）で 1 つ増えた。
    // 家計簿の月ごとの合計・1 か月・分類の変更・削除（ADR 0161）で 4 つ、設定の変更（ADR 0163）で 1 つ、
    // 書き出しの取り込み（ADR 0164）で 1 つ、予算の変更（ADR 0166）で 1 つ、
    // 手入力（ADR 0167）で 1 つ、中身の変更（ADR 0169）で 1 つ、
    // レシートの写真の読み取りの入・切と読み取り（ADR 0177）で 2 つ、請求予定を消す操作（ADR 0179）で 1 つ増えた。
    // 忘却の計画・実行と忘却台帳の配信（B06-07b-2、ADR 0180）で 3 つ増えた。
    // 記憶の一覧（UI-10、ADR 0183）で 1 つ増えた。流れの今の保存モード（getStreamStorageMode、UI-05 の段階 6・
    // ADR 0189）で 1 つ増えた。保存してよい記憶の種類の設定の読み取りと変更（ADR 0191）で 2 つ増えた。
    // 流れの表示先の移動と今の表示先の読み取り（postStreamHandoff・getStreamHandoff、UI-05 の段階 5・ADR 0193）で 2 つ増えた。
    // 気づきの OS 通知の入・切の読み取りと変更（ADR 0196）で 2 つ増えた。
    // 記録しない会話の独立した確認の一覧・承認・断る（ADR 0197）で 3 つ増えた。
    // 区切りの指示（postStreamSegment、UI-05 の段階 2-ii・ADR 0205）で 1 つ増えた。
    assert.equal(operations.length, 78);
    assert.equal(API_ROUTES.length, 78);
    for (const { path, method, operation } of operations) {
      const route = API_ROUTES.find(
        (candidate) => candidate.operationId === operation.operationId,
      );
      assert(route, operation.operationId);
      const id = operation.operationId;
      assert.equal(route.method, method, id);
      assert.equal(route.path, path, id);
      const parameters = (operation.parameters ?? []).map(resolve);
      const pathParams = Object.fromEntries(
        parameters
          .filter((parameter) => parameter.in === 'path')
          .map((parameter) => [
            parameter.name,
            defName(parameter.schema?.$ref),
          ]),
      );
      assert.deepEqual(route.pathParams, pathParams, id);
      const query = Object.fromEntries(
        parameters
          .filter((parameter) => parameter.in === 'query')
          .map((parameter) => {
            assert.equal(parameter.required, true, id);
            return [parameter.name, defName(parameter.schema?.$ref)];
          }),
      );
      assert.deepEqual(route.query, query, id);
      const inputOrigin = parameters.some(
        (parameter) =>
          parameter.in === 'header' && parameter.name === 'Buddy-Input-Origin',
      );
      assert.equal(route.inputOrigin, inputOrigin, id);
      const body =
        operation.requestBody?.content['application/json']?.schema.$ref;
      assert.equal(route.body, body === undefined ? null : defName(body), id);
      assert.equal(route.websocket, '101' in operation.responses, id);
    }
    // 要求の起点の値・API の版・端末トークンの形式も契約と同じ。
    assert.deepEqual(
      [...INPUT_ORIGINS],
      [...(spec.components.parameters['InputOrigin']?.schema?.enum ?? [])],
    );
    assert.equal(
      API_VERSION,
      spec.info.version.split('.').slice(0, 2).join('.'),
    );
    assert.equal(
      DEVICE_TOKEN_PATTERN.source,
      schema.$defs['DeviceCredential']?.properties?.['device_token']?.pattern,
    );
  },
);

test(
  'Buddy-Lock-State is optional and declared exactly on the routes that use the lock state (ADR 0025)',
  { timeout: 30_000 },
  () => {
    const lock = spec.components.parameters['LockState'];
    assert.equal(lock?.name, 'Buddy-Lock-State');
    assert.equal(lock?.in, 'header');
    assert.equal(lock?.required, false);
    assert.deepEqual(
      [...(lock?.schema?.enum ?? [])],
      [...DECLARED_LOCK_STATES],
    );
    // unknown は申告しない（送らない）値なので列挙にない。
    assert(!(lock?.schema?.enum ?? []).includes('unknown'));
    const declared = Object.values(spec.paths)
      .flatMap((item) => Object.values(item))
      .filter((operation) =>
        (operation.parameters ?? []).some(
          (parameter) => parameter.$ref === '#/components/parameters/LockState',
        ),
      )
      .map((operation) => operation.operationId)
      .sort();
    const expected = Object.entries(ROUTE_CHECKS)
      .filter(
        ([id, checks]) => checks.includes('unlocked') || id === 'getSnapshot',
      )
      .map(([id]) => id)
      .sort();
    assert.deepEqual(declared, expected);
    // 内容の表示用の読み取り（displayOperation、ADR 0031）・流れへの発言（postStreamTurn、ADR 0032）・キャンバスの
    // 読み取り（getCanvas、UI-03）で 3 つ、予算の 4 経路（ADR 0034）で 4 つ、キャンバスのユーザーの操作の記録
    // （postCanvasUserOp、UI-06）で 1 つ、キャンバスの物の中身の読み取り（postCanvasContent、UI-07）で 1 つ増えた。
    // 取得対象と同期の状態（B08-01、ADR 0071）で 2 つ、保存モードの切り替え（postStreamStorageMode、U170・ADR 0060）
    // で 1 つ増えた。気づきの一覧・根拠の再取得・状態の変更（B11-04 P2、ADR 0130）で 3 つ増えた。
    // 選べる取得対象（listConnectionTargetOptions、ADR 0145）で 1 つ増えた。
    // 家計簿の 4 経路（ADR 0161）で 4 つ、設定の変更（ADR 0163）で 1 つ、取り込み（ADR 0164）で 1 つ、予算の変更（ADR 0166）で 1 つ、手入力（ADR 0167）で 1 つ、中身の変更（ADR 0169）で 1 つ、
    // レシートの写真の読み取りの入・切と読み取り（ADR 0177）で 2 つ、請求予定を消す操作（ADR 0179）で 1 つ増えた。
    // 忘却の計画と実行（B06-07b-2、ADR 0180）で 2 つ増えた（台帳の配信はロック中も返すので宣言しない）。
    // 記憶の一覧（UI-10、ADR 0183）で 1 つ増えた。流れの今の保存モードの読み取り（getStreamStorageMode、UI-05 の
    // 段階 6・ADR 0189）で 1 つ増えた。保存してよい記憶の種類の設定の読み取りと変更（ADR 0191）で 2 つ増えた。
    // 流れの表示先の移動と今の表示先の読み取り（UI-05 の段階 5・ADR 0193）で 2 つ増えた。
    // 気づきの OS 通知の入・切の読み取りと変更（ADR 0196）で 2 つ増えた。
    // 記録しない会話の独立した確認の一覧・承認・断る（ADR 0197）で 3 つ増えた。
    // 区切りの指示（UI-05 の段階 2-ii・ADR 0205）で 1 つ増えた。
    assert.equal(declared.length, 66);
  },
);

test(
  'route matching prefers literal segments and separates 404 from 405',
  { timeout: 30_000 },
  () => {
    const id = '00000000-0000-4000-8000-000000000001';
    const ok = (method: string, path: string) => {
      const match = matchRoute(method, path);
      assert(match.ok, `${method} ${path}`);
      return match;
    };
    assert.equal(
      ok('POST', '/v1/connections/oauth/start').route.operationId,
      'startOAuth',
    );
    const disconnect = ok('POST', `/v1/connections/${id}/disconnect`);
    assert.equal(disconnect.route.operationId, 'disconnectConnection');
    assert.deepEqual(disconnect.params, { connection_id: id });
    assert.equal(
      ok('GET', '/v1/events/stream').route.operationId,
      'streamEvents',
    );
    assert.equal(ok('GET', '/v1/events').route.operationId, 'getEvents');
    assert.deepEqual(matchRoute('GET', '/v1/connections/oauth/start'), {
      ok: false,
      status: 405,
    });
    assert.deepEqual(matchRoute('GET', '/v1/nothing'), {
      ok: false,
      status: 404,
    });
    assert.deepEqual(matchRoute('GET', '/v1/operations/'), {
      ok: false,
      status: 404,
    });
    assert.deepEqual(matchRoute('GET', '/v1/bootstrap/'), {
      ok: false,
      status: 404,
    });
    // パスの値は復号しない（形式の検査で Id に合わず拒否される）。
    assert.equal(ok('GET', '/v1/operations/%2e%2e').params['id'], '%2e%2e');
  },
);
