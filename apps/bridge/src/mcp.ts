// コネクターの MCP の JSON-RPC の処理（ADR 0211）。依存を足さずに、必要なメソッドだけを書く。
//
// - 受けるメソッド: initialize・ping・tools/list・tools/call・resources/list・resources/read・
//   resources/templates/list と、通知（notifications/*）。ほかは -32601。
// - プロトコルの版: 2025-11-25 を基本に、2025-06-18・2025-03-26 も受ける。クライアントが求めた版を扱えればその版、
//   扱えなければこちらの最新を返す（版の交渉。決めるのはクライアント）。
// - バッチ（配列）は受けない（2025-06-18 以降の仕様で外された。2025-03-26 のクライアントにも -32600 を返す。U816）。
// - ツールは、許可の範囲（scope）に入るものだけを一覧に出す。範囲の外のツールを呼ばれたら、ツールのエラーで返す。

import type { BridgeActions } from './actions.js';
import { isRecord } from './actions.js';
import type { ConnectorScope } from './connector-store.js';
import { candidatesViewHtml, MCP_APP_MIME_TYPE } from './mcp-app.js';
import {
  CANDIDATES_VIEW_URI,
  findTool,
  inputError,
  toolsFor,
} from './mcp-tools.js';
import type { ToolResult } from './mcp-tools.js';

export const LATEST_PROTOCOL_VERSION = '2025-11-25';
export const SUPPORTED_PROTOCOL_VERSIONS: readonly string[] = [
  '2025-11-25',
  '2025-06-18',
  '2025-03-26',
];

export const JSONRPC_PARSE_ERROR = -32700;
export const JSONRPC_INVALID_REQUEST = -32600;
export const JSONRPC_METHOD_NOT_FOUND = -32601;
export const JSONRPC_INVALID_PARAMS = -32602;
export const JSONRPC_INTERNAL_ERROR = -32603;
export const MCP_RESOURCE_NOT_FOUND = -32002;

export type JsonRpcId = string | number;

export interface JsonRpcResponse {
  readonly jsonrpc: '2.0';
  readonly id: JsonRpcId | null;
  readonly result?: unknown;
  readonly error?: { readonly code: number; readonly message: string };
}

export interface McpContext {
  readonly scopes: readonly ConnectorScope[];
}

export interface McpHandlerDeps {
  readonly actions: BridgeActions;
  readonly audit?: (route: string, status: number) => void;
  readonly serverVersion?: string;
}

export const jsonRpcError = (
  id: JsonRpcId | null,
  code: number,
  message: string,
): JsonRpcResponse => ({ jsonrpc: '2.0', id, error: { code, message } });

const isId = (value: unknown): value is JsonRpcId =>
  typeof value === 'string' ||
  (typeof value === 'number' && Number.isFinite(value));

export type McpMessageKind =
  | {
      readonly kind: 'request';
      readonly id: JsonRpcId;
      readonly method: string;
      readonly params: unknown;
    }
  | { readonly kind: 'notification'; readonly method: string }
  | { readonly kind: 'response' }
  | { readonly kind: 'invalid'; readonly id: JsonRpcId | null };

// 1 つの JSON-RPC のメッセージの種類を見分ける。
export function classifyMessage(message: unknown): McpMessageKind {
  if (!isRecord(message) || message['jsonrpc'] !== '2.0')
    return {
      kind: 'invalid',
      id: isRecord(message) && isId(message['id']) ? message['id'] : null,
    };
  const method = message['method'];
  if (typeof method === 'string') {
    if (!('id' in message)) return { kind: 'notification', method };
    if (!isId(message['id'])) return { kind: 'invalid', id: null };
    return {
      kind: 'request',
      id: message['id'],
      method,
      params: message['params'],
    };
  }
  if (
    'id' in message &&
    (isId(message['id']) || message['id'] === null) &&
    ('result' in message || 'error' in message)
  )
    return { kind: 'response' };
  return { kind: 'invalid', id: isId(message['id']) ? message['id'] : null };
}

export function negotiateProtocolVersion(requested: unknown): string {
  return typeof requested === 'string' &&
    SUPPORTED_PROTOCOL_VERSIONS.includes(requested)
    ? requested
    : LATEST_PROTOCOL_VERSION;
}

export interface McpHandler {
  // 要求なら応答を、通知・応答なら null を返す。
  handle(
    message: unknown,
    context: McpContext,
  ): Promise<JsonRpcResponse | null>;
}

export function createMcpHandler(deps: McpHandlerDeps): McpHandler {
  const audit = deps.audit ?? (() => undefined);
  const viewResource = {
    uri: CANDIDATES_VIEW_URI,
    name: 'candidates-view',
    title: '気づきの一覧の表示',
    description: 'list_candidates の結果を会話の中に出す表示（読み取りだけ）。',
    mimeType: MCP_APP_MIME_TYPE,
  };
  const viewMeta = {
    ui: { csp: { connectDomains: [] }, prefersBorder: false },
  };

  const callTool = async (
    params: Record<string, unknown>,
    context: McpContext,
    id: JsonRpcId,
  ): Promise<JsonRpcResponse> => {
    const name = params['name'];
    if (typeof name !== 'string')
      return jsonRpcError(id, JSONRPC_INVALID_PARAMS, 'name is required');
    const tool = findTool(name);
    if (tool === undefined)
      return jsonRpcError(id, JSONRPC_INVALID_PARAMS, `Unknown tool: ${name}`);
    const args = params['arguments'] ?? {};
    let result: ToolResult;
    if (!context.scopes.includes(tool.scope)) {
      result = {
        content: [
          {
            type: 'text',
            text: 'この接続には状態の変更と調べ物の許可がありません。使うには、コネクターを接続し直し、許可の画面で「状態の変更と調べ物」を選んでください。',
          },
        ],
        structuredContent: { error: { code: 'insufficient_scope' } },
        isError: true,
      };
      audit(`mcp_tool_${name}`, 403);
    } else if (!isRecord(args)) {
      result = inputError('arguments はオブジェクトにしてください。');
      audit(`mcp_tool_${name}`, 422);
    } else {
      result = await tool.run(args, deps.actions);
      audit(`mcp_tool_${name}`, result.isError === true ? 400 : 200);
    }
    return { jsonrpc: '2.0', id, result };
  };

  return {
    handle: async (message, context) => {
      const kind = classifyMessage(message);
      if (kind.kind === 'notification' || kind.kind === 'response') return null;
      if (kind.kind === 'invalid')
        return jsonRpcError(
          kind.id,
          JSONRPC_INVALID_REQUEST,
          'Invalid Request',
        );
      const { id, method } = kind;
      const params = kind.params === undefined ? {} : kind.params;
      if (!isRecord(params))
        return jsonRpcError(
          id,
          JSONRPC_INVALID_PARAMS,
          'params must be an object',
        );
      switch (method) {
        case 'initialize': {
          if (typeof params['protocolVersion'] !== 'string')
            return jsonRpcError(
              id,
              JSONRPC_INVALID_PARAMS,
              'protocolVersion is required',
            );
          audit('mcp_initialize', 200);
          return {
            jsonrpc: '2.0',
            id,
            result: {
              protocolVersion: negotiateProtocolVersion(
                params['protocolVersion'],
              ),
              capabilities: {
                tools: { listChanged: false },
                resources: { listChanged: false },
              },
              serverInfo: {
                name: 'buddy-bridge',
                title: 'Buddy',
                version: deps.serverVersion ?? '0.0.0',
              },
            },
          };
        }
        case 'ping':
          return { jsonrpc: '2.0', id, result: {} };
        case 'tools/list':
          return {
            jsonrpc: '2.0',
            id,
            result: { tools: toolsFor(context.scopes) },
          };
        case 'tools/call':
          return callTool(params, context, id);
        case 'resources/list':
          return {
            jsonrpc: '2.0',
            id,
            result: { resources: [{ ...viewResource, _meta: viewMeta }] },
          };
        case 'resources/templates/list':
          return { jsonrpc: '2.0', id, result: { resourceTemplates: [] } };
        case 'resources/read': {
          const uri = params['uri'];
          if (typeof uri !== 'string')
            return jsonRpcError(id, JSONRPC_INVALID_PARAMS, 'uri is required');
          if (uri !== CANDIDATES_VIEW_URI)
            return jsonRpcError(
              id,
              MCP_RESOURCE_NOT_FOUND,
              'Resource not found',
            );
          return {
            jsonrpc: '2.0',
            id,
            result: {
              contents: [
                {
                  uri,
                  mimeType: MCP_APP_MIME_TYPE,
                  text: candidatesViewHtml(),
                  _meta: viewMeta,
                },
              ],
            },
          };
        }
        default:
          return jsonRpcError(id, JSONRPC_METHOD_NOT_FOUND, 'Method not found');
      }
    },
  };
}
