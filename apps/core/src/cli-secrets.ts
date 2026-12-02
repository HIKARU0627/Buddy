// 起動の環境変数から受け取る秘密（Gemini の鍵〔レシートの読み取りと公開 Web 調査の要約〕、Brave の検索の鍵、Google の
// OAuth クライアントシークレット）の扱い。
//
// 読んだ直後に process.env から消す。消さないと、packages/platform の createNodeCommandRunner が起動する子プロセス
// （tailscale、macOS の security・launchctl など）が親の環境をそのまま受け継ぎ、鍵が子プロセスから見える。
// 限界: Linux の /proc/<pid>/environ は起動時の環境を見せ続けるので、同じ利用者の別のプロセスからは読める
// （環境変数で受け取る方式の限界。ADR 0178・0144 の追補）。
import type { CoreHouseholdOptions, CoreResearchOptions } from './core.js';
import { RECEIPT_API_KEY_ENV } from './household-receipt-reader.js';
import type { KeyProtectionMode } from './preflight.js';
import { WEB_SEARCH_API_KEY_ENV } from './web-search.js';

export const GOOGLE_OAUTH_CLIENT_SECRET_ENV =
  'BUDDY_GOOGLE_OAUTH_CLIENT_SECRET';

export interface StartupSecrets {
  // Gemini の鍵（BUDDY_GEMINI_API_KEY）。レシートの読み取りと公開 Web 調査の要約に使う（ADR 0178・0214）。値そのまま
  // （形の検査は起動の設定が行い、形の違いは receipt_api_key_invalid・summary_api_key_invalid として記録する）。なければ null。
  readonly receiptApiKey: string | null;
  // Brave の検索の鍵（BUDDY_BRAVE_SEARCH_API_KEY。ADR 0210・0214）。値そのまま。なければ null。
  readonly searchApiKey: string | null;
  readonly googleClientSecret: string | null;
}

const present = (value: string | undefined): string | null =>
  value === undefined || value === '' ? null : value;

// 秘密を読んで env から消す。読んだ値はそれぞれの起動の設定にだけ渡す。
export function takeStartupSecrets(env: NodeJS.ProcessEnv): StartupSecrets {
  const secrets: StartupSecrets = {
    receiptApiKey: present(env[RECEIPT_API_KEY_ENV]),
    searchApiKey: present(env[WEB_SEARCH_API_KEY_ENV]),
    googleClientSecret: present(env[GOOGLE_OAUTH_CLIENT_SECRET_ENV]),
  };
  delete env[RECEIPT_API_KEY_ENV];
  delete env[WEB_SEARCH_API_KEY_ENV];
  delete env[GOOGLE_OAUTH_CLIENT_SECRET_ENV];
  return secrets;
}

// レシートの読み取りの設定。模擬の起動（mock・mock_unavailable）では外部のモデルへ送らないので、鍵を渡さず
// household の provider を付けない。
export function householdOptionsFor(
  mode: KeyProtectionMode,
  receiptApiKey: string | null,
): { readonly household?: CoreHouseholdOptions } {
  return mode === 'os'
    ? { household: { receiptProvider: { apiKey: receiptApiKey } } }
    : {};
}

// 公開 Web 調査の設定（ADR 0214）。模擬の起動（mock・mock_unavailable）では外部へ送らないので、鍵を渡さず research を
// 付けない。os のときも検索の鍵が無ければ付けない（調査は従来どおり「未対応」。Gemini の鍵はレシートの読み取りだけに
// 置く人もいるので、それだけでは調査の設定とみなさない）。検索の鍵があって要約の鍵が無ければ付け、中枢が理由の名前
// （summary_api_key_missing）を記録して閉じたままにする。
export function researchOptionsFor(
  mode: KeyProtectionMode,
  secrets: Pick<StartupSecrets, 'receiptApiKey' | 'searchApiKey'>,
): { readonly research?: CoreResearchOptions } {
  if (mode !== 'os') return {};
  if (secrets.searchApiKey === null) return {};
  return {
    research: {
      provider: {
        searchApiKey: secrets.searchApiKey,
        modelApiKey: secrets.receiptApiKey,
      },
    },
  };
}
