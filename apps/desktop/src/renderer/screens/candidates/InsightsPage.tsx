// 気づきのページ（ADR 0213 の決定 3）。「気づき」と「自動実行」（Buddy がしたこと）の 2 つのページを 1 つにまとめ、ページの中の
// 切り替え（Tabs）で「気づき／Buddy がしたこと」を選ぶ。自動実行の安全停止で止まっているときの帯は、どちらを選んでいても
// ページのいちばん上に出す（止まっていることを切り替えの奥に隠さない）。止まっていないとき（動いている・確かめられない）の
// 1 行は「Buddy がしたこと」の欄の中に出す（今までどおり）。
// 選んでいない方も描いたまま隠す（開いている根拠・再通知の選択・取り消しの確かめを、切り替えても失わない）。
// 行の操作の絞り込み（「開く」1 つ・根拠の小さな開閉・「…」のメニュー）は 2 段目で行う（ADR 0213 の残したこと）。
import { useState } from 'react';
import type { ReactNode } from 'react';
import { Tabs } from '@heroui/react';
import {
  AutoActionsPanel,
  SafetyBlock,
} from '../auto-actions/AutoActionsPanel.js';
import { CandidatesPanel } from './CandidatesPanel.js';
import { safetyShown } from '../../state/auto-action-state.js';
import type {
  AutoActionActions,
  AutoActionViewState,
} from '../../state/auto-action-state.js';
import type {
  CandidateActions,
  CandidateViewState,
} from '../../state/candidate-state.js';
import { headerOf } from '../../state/candidate-state.js';

export const INSIGHTS_LABELS = {
  page: '気づき',
  switcher: '気づきのページの表示',
  insights: '気づき',
  done: 'Buddy がしたこと',
  // 切り替えの名前と欄の見出しを重ねない。
  insightsSection: '届いている気づき',
  doneSection: '自動で行った操作',
} as const;

export type InsightsView = 'insights' | 'done';

export function InsightsPage({
  candidates,
  autoActions,
  now,
  settingsChip,
  initialView = 'insights',
}: {
  readonly candidates: {
    readonly state: CandidateViewState;
    readonly actions: CandidateActions;
  };
  readonly autoActions: {
    readonly state: AutoActionViewState;
    readonly actions: AutoActionActions;
  };
  readonly now: number;
  // 気づきの OS 通知の今の値の札と「設定で変える」。
  readonly settingsChip?: ReactNode;
  readonly initialView?: InsightsView;
}) {
  const [view, setView] = useState<InsightsView>(initialView);
  const stopped = safetyShown(autoActions.state.view, now).kind === 'stopped';
  const newCount = headerOf(candidates.state.view).newCount;
  return (
    <div className="flex flex-col gap-4" data-insights={view}>
      {stopped ? (
        <SafetyBlock
          state={autoActions.state}
          actions={autoActions.actions}
          now={now}
        />
      ) : null}
      <Tabs
        selectedKey={view}
        onSelectionChange={(key) =>
          setView(key === 'done' ? 'done' : 'insights')
        }
      >
        <Tabs.ListContainer className="self-start">
          <Tabs.List aria-label={INSIGHTS_LABELS.switcher}>
            <Tabs.Tab id="insights" className="whitespace-nowrap px-4">
              {newCount === null || newCount === 0
                ? INSIGHTS_LABELS.insights
                : `${INSIGHTS_LABELS.insights}（新着 ${newCount}\u00a0件）`}
              <Tabs.Indicator />
            </Tabs.Tab>
            <Tabs.Tab id="done" className="whitespace-nowrap px-4">
              {INSIGHTS_LABELS.done}
              <Tabs.Indicator />
            </Tabs.Tab>
          </Tabs.List>
        </Tabs.ListContainer>
        <Tabs.Panel
          id="insights"
          shouldForceMount
          className="m-0 flex flex-col gap-6 p-0 pt-4 data-[inert]:hidden"
        >
          <CandidatesPanel
            state={candidates.state}
            actions={candidates.actions}
            now={now}
            settingsChip={settingsChip}
            title={INSIGHTS_LABELS.insightsSection}
          />
        </Tabs.Panel>
        <Tabs.Panel
          id="done"
          shouldForceMount
          className="m-0 flex flex-col gap-6 p-0 pt-4 data-[inert]:hidden"
        >
          <AutoActionsPanel
            state={autoActions.state}
            actions={autoActions.actions}
            now={now}
            showSafety={!stopped}
            title={INSIGHTS_LABELS.doneSection}
          />
        </Tabs.Panel>
      </Tabs>
    </div>
  );
}
