// 公開 Web 調査の検索・取得・要約の口を、起動の設定（鍵と送信の口）と予算の門から組み立てる（ADR 0214。ADR 0141・0208・
// 0210 の残件 U773・U800 の配線）。
//
// - 3 つの口がそろったときだけ返す。検索の鍵（BUDDY_BRAVE_SEARCH_API_KEY）・要約の鍵（BUDDY_GEMINI_API_KEY）のどちらかが
//   無い・形が違う・どちらかの単価の版が確認済みでない・要約の宛先が許せないときは null で、調査の受付は従来どおり閉じた
//   まま（「未対応」）。受付だけが先に開くことはない（ADR 0135・0141）。
// - 鍵がどちらも無ければ何も記録しない（既定の状態）。片方でもあって口がそろわなければ、理由の名前だけを記録する。
// - 送信の口を差し替えない（製品の）ときは、要約の鍵を送る宛先を generativelanguage.googleapis.com に限る。検索の宛先は
//   web-search.ts が api.search.brave.com に固定している。
// - 掃除のゲートは呼ぶ側の実行器（research-executor.ts）が通す。ここは組み立てだけで、外部へは送らない。

import type { PaidRequest } from './budget-gate.js';
import { createModelHttpsTransport } from './model-https.js';
import type {
  ResearchFetchPort,
  ResearchSearchPort,
  ResearchSummarizePort,
} from './research-executor.js';
import {
  RESEARCH_SUMMARY_ENDPOINT_HOST,
  researchSummarizeSetup,
  researchSummaryEndpointAllowed,
} from './research-summary.js';
import type {
  ResearchSummaryBudget,
  ResearchSummaryHttpTransport,
} from './research-summary.js';
import {
  createResearchFetchPort,
  createWebPageFetcher,
} from './web-page-fetch.js';
import type { WebPageFetcher } from './web-page-fetch.js';
import { createWebSearchTransport, webSearchPortSetup } from './web-search.js';
import type { WebSearchBudget, WebSearchTransport } from './web-search.js';

export interface ResearchPorts {
  readonly search: ResearchSearchPort;
  readonly fetch: ResearchFetchPort;
  readonly summarize: ResearchSummarizePort;
}

// 起動の設定から渡す鍵と送信の口（CLI の start が鍵を渡す。送信の口・endpoint の差し替えは試験だけ）。
export interface ResearchProviderOptions {
  // Brave の検索の鍵。null・空なら調査を開かない。
  readonly searchApiKey: string | null;
  // 要約の Gemini の鍵（レシートの読み取りと同じ鍵）。null・空なら調査を開かない。
  readonly modelApiKey: string | null;
  // 試験だけ: 検索の送信の口（模擬の HTTPS サーバーへつなぐ）。
  readonly searchTransport?: WebSearchTransport;
  // 試験だけ: ページの取得器（模擬の名前解決と HTTPS サーバー）。
  readonly fetcher?: WebPageFetcher;
  // 試験だけ: 要約の送信の口。省略すると node:https の送信（宛先は generativelanguage.googleapis.com だけ）。
  readonly modelTransport?: ResearchSummaryHttpTransport;
  // 試験だけ: 要約の endpoint。modelTransport も差し替えるときだけ任意のホストを許す。
  readonly modelEndpoint?: string;
}

export interface ResearchPortsBudget
  extends WebSearchBudget, ResearchSummaryBudget {
  priceVersionFor(
    request: Pick<PaidRequest, 'price_key' | 'quantities' | 'timeout_ms'>,
  ): string | null;
}

// 3 つの口を組み立てる。そろわなければ null（調査の受付は閉じたまま）。
export function researchPortsSetup(
  provider: ResearchProviderOptions,
  budget: ResearchPortsBudget,
  log: (message: string) => void = () => undefined,
): ResearchPorts | null {
  const searchKey = provider.searchApiKey ?? '';
  const modelKey = provider.modelApiKey ?? '';
  // 鍵がどちらも無いのが既定の状態。何も記録しない。
  if (searchKey === '' && modelKey === '') return null;
  const incomplete = (reason: string): null => {
    log(`公開 Web 調査を開きませんでした（${reason}）。`);
    return null;
  };
  if (searchKey === '') return incomplete('search_api_key_missing');
  if (modelKey === '') return incomplete('summary_api_key_missing');
  // 製品の送信の口のときは、要約の鍵を送る宛先を固定のホストに限る。
  if (
    provider.modelTransport === undefined &&
    provider.modelEndpoint !== undefined &&
    !researchSummaryEndpointAllowed(provider.modelEndpoint)
  )
    return incomplete('summary_endpoint_invalid');
  const search = webSearchPortSetup({
    apiKey: searchKey,
    budget,
    transport: provider.searchTransport ?? createWebSearchTransport(),
    log,
  });
  const summarize = researchSummarizeSetup({
    apiKey: modelKey,
    budget,
    transport:
      provider.modelTransport ??
      createModelHttpsTransport({
        allowedHosts: [RESEARCH_SUMMARY_ENDPOINT_HOST],
      }),
    ...(provider.modelEndpoint === undefined
      ? {}
      : { endpoint: provider.modelEndpoint }),
    log,
  });
  // 鍵の形・単価の版の理由は、それぞれの起動の設定が記録した。ここではそろわなかったことだけを記録する。
  if (search === null || summarize === null)
    return incomplete('research_ports_incomplete');
  return {
    search,
    fetch: createResearchFetchPort({
      fetcher: provider.fetcher ?? createWebPageFetcher(),
    }),
    summarize,
  };
}
