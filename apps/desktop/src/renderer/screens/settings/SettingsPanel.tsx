// 設定のページ（ADR 0213 の決定 2）。散らばっていた設定を 1 つのページに集める。まとまりは「記録と記憶」「通知」「家計簿」
// 「端末と接続」「診断」。ページの頭に、まとまりへ移る小さな目次を置く。
// - 設定の正本は中枢で、版は main が持つ（この画面は変えない）。中枢から読めていない間は選択を置かない（各部品の約束のまま）。
// - 外部へ送る設定（レシートの写真）を入にするときの確認のダイアログは main が出す（ADR 0177。この画面は変えない）。
// - 選ぶのをやめても保存済みの記憶は消えないこと（ADR 0191）は、保存してよい記憶の種類の欄が書く。
// 各データのページには、今の値の札と「設定で変える」だけを残し、押すとこのページの該当のまとまりへ移る（openSettingsGroup）。
import { Button } from '@heroui/react';
import type { ReactNode } from 'react';

export const SETTINGS_PAGE_ID = 'settings';

export type SettingsGroupId =
  'records' | 'notify' | 'household' | 'device' | 'diagnostics';

export const SETTINGS_LABELS = {
  page: '設定',
  index: '設定のまとまり',
  groups: {
    records: '記録と記憶',
    notify: '通知',
    household: '家計簿',
    device: '端末と接続',
    diagnostics: '診断',
  },
  // 会話ごとの保存モードの置き場所（ADR 0189・0213）。
  storageNote:
    '会話の保存モード（通常・継続相談・記録しない）は、会話のページで会話ごとに切り替えます。',
  notifyUnread:
    '通知の設定をまだ読めていません。本体に接続してから、気づきのページで読み直してください。',
  householdUnread:
    '家計簿の設定をまだ読めていません。本体に接続してから、家計簿のページで読み直してください。',
  diagnosticsLead: 'うまく動かないときに確かめる記録です。',
} as const;

export interface SettingsGroup {
  readonly id: SettingsGroupId;
  readonly content: ReactNode;
  // 見出しのすぐ下の 1 文（なければ出さない）。
  readonly lead?: string;
}

export function settingsHeadingId(id: SettingsGroupId): string {
  return `settings-${id}-heading`;
}

// 設定のページの、そのまとまりの見出しへ移る（フォーカスを移し、見える位置へ巻き取る）。
export function openSettingsGroup(id: SettingsGroupId): void {
  const heading = document.getElementById(settingsHeadingId(id));
  if (heading === null) return;
  heading.focus({ preventScroll: true });
  heading.scrollIntoView({ block: 'start' });
}

export function SettingsPanel({
  groups,
}: {
  readonly groups: readonly SettingsGroup[];
}) {
  return (
    <div className="flex flex-col gap-8" data-settings="">
      <nav aria-label={SETTINGS_LABELS.index} className="-mb-2">
        <ul className="flex flex-wrap gap-1.5">
          {groups.map((group) => (
            <li key={group.id}>
              <Button
                size="sm"
                variant="secondary"
                onPress={() => openSettingsGroup(group.id)}
              >
                {SETTINGS_LABELS.groups[group.id]}
              </Button>
            </li>
          ))}
        </ul>
      </nav>
      {groups.map((group) => (
        <section
          key={group.id}
          aria-labelledby={settingsHeadingId(group.id)}
          data-settings-group={group.id}
          className="flex scroll-mt-4 flex-col gap-3"
        >
          <div className="flex flex-col gap-0.5 px-1">
            <h2
              id={settingsHeadingId(group.id)}
              tabIndex={-1}
              className="rounded-part text-base font-semibold"
            >
              {SETTINGS_LABELS.groups[group.id]}
            </h2>
            {group.lead === undefined ? null : (
              <p className="text-xs text-muted">{group.lead}</p>
            )}
          </div>
          {group.content}
        </section>
      ))}
    </div>
  );
}

// 設定を並べる面（地より 1 段明るい面。中の設定は区切りの線で分ける）。
export function SettingsCard({ children }: { readonly children: ReactNode }) {
  return (
    <div className="flex flex-col divide-y divide-separator rounded-box border border-separator bg-surface px-4 sm:px-5 [&>*]:py-4">
      {children}
    </div>
  );
}
