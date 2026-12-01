// コネクターの試験の共通の部品（模擬の中継・時計・接続の手順）。製品のコードからは読み込まない。
import type { BridgeActions, Reply } from './actions.js';

export interface RecordedAction {
  readonly name: keyof BridgeActions;
  readonly args: readonly unknown[];
}

export function mockActions(
  replies: Partial<Record<keyof BridgeActions, Reply>> = {},
): { actions: BridgeActions; calls: RecordedAction[] } {
  const calls: RecordedAction[] = [];
  const reply =
    (name: keyof BridgeActions) =>
    async (...args: unknown[]): Promise<Reply> => {
      calls.push({ name, args });
      return replies[name] ?? { status: 200, body: {} };
    };
  const actions: BridgeActions = {
    listCandidates: reply('listCandidates'),
    candidateEvidence: reply('candidateEvidence'),
    changeCandidateState: reply('changeCandidateState'),
    listConnections: reply('listConnections'),
    connectionTargets: reply('connectionTargets'),
    connectionSync: reply('connectionSync'),
    snapshot: reply('snapshot'),
    budgetUsage: reply('budgetUsage'),
    getOperation: reply('getOperation'),
    events: reply('events'),
    research: reply('research'),
  };
  return { actions, calls };
}

// RFC 7636 付録 B の例（手で書いた期待値。実装の計算で作らない）。
export const PKCE_VERIFIER = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
export const PKCE_CHALLENGE = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';

export const PUBLIC_BASE = 'https://bridge.example.com';
export const CLAUDE_CALLBACK = 'https://claude.ai/api/mcp/auth_callback';

export function requestIdOf(html: string): string {
  const match = /name="request_id" value="([^"]+)"/u.exec(html);
  if (match?.[1] === undefined) throw new Error('request_id not found');
  return match[1];
}

export const form = (values: Readonly<Record<string, string>>) => ({
  method: 'POST',
  headers: { 'content-type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(values).toString(),
  redirect: 'manual' as const,
});
