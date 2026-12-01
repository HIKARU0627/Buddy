// 保存モードの切り替えの欄と、記録しない間の島の印（UI-05 の段階 6、ADR 0189。設計 01 いつも見える状態、ADR 0014・0024・
// 0181）。何を出すかは純粋な関数（state/storage-mode-state.ts）が決め、ここは描くだけ。
//
// - 切り替えの欄（StorageModeControl）: 見出し「保存モード」と、今の値の記号と文言（中枢から受け取った値）、3 つの選択肢
//   （通常・継続相談・記録しない。錠剤型の Button）。今の値の選択肢は secondary（面を塗る）で aria-pressed、ほかは outline
//   （1 画面の primary は 1 つ。ADR 0024。今の値は上の行の記号と文言でも示す）。押しても画面の表示は変えず、
//   main の状態欄の通知で変わる（正本は中枢）。今の値をもう一度押しても送らない。拒否の文言は欄のすぐ下に出す。
//   従来の窓（会話の欄）と状態の層のパネルだけが置く（島・入力バー・キャンバスには置かない。役割の表）。
// - 記録しない間の印（PrivateModeMark）: 記録しないの記号（記録の丸に斜めの線）と文言「記録しない」の札。色だけに頼らない。
//   島の小さい形に、記録しない間はいつも出す（従来の窓とキャンバス表示の両方）。面と文字は accent-soft の組（パネルの
//   8 項目の記録しないの面と同じ。ADR 0024 の表に足して測る）。
// - 入力欄の横の小さなメニュー（StorageModeMenu）と、記録しない間の入力欄の札（PrivateInputMark）・枠の色
//   （PRIVATE_INPUT_FRAME_CLASS）: ADR 0213 の決定 4 の部品。2 段目で従来の窓の会話の入力欄の下の 1 行に置き、入力欄の上の
//   3 択（StorageModeControl）は従来の窓では使わない（キャンバス表示の状態の層のパネルは 3 択のまま）。切り替えは本人の
//   画面操作だけのまま（メニューを開いて選ぶ）。記録しないの印は、島の札と入力欄の札の 2 つにする。
import { Button, Dropdown, Label } from '@heroui/react';
import type { StorageMode } from '@buddy/contracts';
import { STORAGE_MODE_CONTROL_LABELS } from '../labels.js';
import type { StorageModeControlView } from '../state/storage-mode-state.js';
import { InlineNotice } from './InlineNotice.js';
import { PrivacyIcon } from './StatusIcons.js';
import { StatusText } from './StatusText.js';

export const STORAGE_MODE_HEADING_ID = 'storage-mode-heading';

export function PrivateModeMark() {
  return (
    <span
      data-private-mark="on"
      role="img"
      aria-label={STORAGE_MODE_CONTROL_LABELS.privateMarkName}
      className="inline-flex h-6 shrink-0 items-center gap-1 rounded-full border border-accent-soft-foreground bg-accent-soft px-2 text-xs font-semibold text-accent-soft-foreground"
    >
      <PrivacyIcon mark="private_mode" className="size-3.5" />
      <span aria-hidden="true">{STORAGE_MODE_CONTROL_LABELS.privateMark}</span>
    </span>
  );
}

export function StorageModeControl({
  view,
  message,
  onChange,
  headingId = STORAGE_MODE_HEADING_ID,
}: {
  readonly view: StorageModeControlView;
  // 切り替えの拒否の文言（なければ null）。
  readonly message: string | null;
  readonly onChange: (mode: StorageMode) => void;
  // 同じ画面に 2 つ置かないので既定の ID のままでよい（試験で変える）。
  readonly headingId?: string;
}) {
  if (view.kind === 'hidden') return null;
  return (
    <div
      role="group"
      aria-labelledby={headingId}
      data-storage-mode-control=""
      className="flex flex-col gap-2"
    >
      <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span id={headingId} className="text-xs text-muted">
          {STORAGE_MODE_CONTROL_LABELS.title}
        </span>
        <StatusText line={view.line} />
      </p>
      <div className="flex flex-wrap gap-2">
        {view.options.map((option) => (
          <Button
            key={option.mode}
            size="sm"
            variant={option.selected ? 'secondary' : 'outline'}
            aria-pressed={option.selected}
            data-storage-mode={option.mode}
            onPress={() => {
              if (!option.selected) onChange(option.mode);
            }}
          >
            {option.mode === 'private' ? (
              <PrivacyIcon mark="private_mode" className="size-3.5" />
            ) : null}
            {option.label}
          </Button>
        ))}
      </div>
      {message === null ? null : <InlineNotice tone="warning" text={message} />}
    </div>
  );
}

// 記録しない間の入力欄の枠（ADR 0213 の決定 4）。枠の色を accent-soft の文字の色にし、札（PrivateInputMark）と組で使う
// （色だけに頼らない）。
export const PRIVATE_INPUT_FRAME_CLASS =
  'border-accent-soft-foreground ring-1 ring-accent-soft-foreground';

// 記録しない間の入力欄の札（入力欄の上の端に置く）。島の札と同じ記号と文言。
export function PrivateInputMark() {
  return (
    <span data-private-input-mark="on" className="inline-flex">
      <PrivateModeMark />
    </span>
  );
}

export const STORAGE_MODE_MENU_LABELS = {
  // メニューを開くボタンの読み上げの名前（今の値を添える）。
  trigger: (current: string | null): string =>
    current === null ? '保存モードを選ぶ' : `保存モード: ${current}（変える）`,
  menu: '保存モード',
} as const;

// 入力欄の横の小さなメニュー（ADR 0213 の決定 4。2 段目で会話の入力欄の下に置いた）。押すと 3 つの保存モードを出し、選ぶと
// onChange（今の値を選んでも送らない）。表示は main の状態欄の通知で変わる（正本は中枢）。読めていない（hidden）間は出さない。
// ボタンは今の値（通常・継続相談）を文字で出す。記録しない間は、記録しないの印を島の札と入力欄の札（PrivateInputMark）の
// 2 つにするため、ボタンには「保存モード」とだけ出す（読み上げの名前には今の値を入れる）。
export function StorageModeMenu({
  view,
  onChange,
  isDisabled = false,
}: {
  readonly view: StorageModeControlView;
  readonly onChange: (mode: StorageMode) => void;
  readonly isDisabled?: boolean;
}) {
  if (view.kind === 'hidden') return null;
  const current = view.options.find((option) => option.selected) ?? null;
  const privateOn = current?.mode === 'private';
  return (
    <Dropdown>
      <Dropdown.Trigger
        aria-label={STORAGE_MODE_MENU_LABELS.trigger(current?.label ?? null)}
        isDisabled={isDisabled}
        data-storage-mode-menu={current?.mode ?? 'unknown'}
        className="inline-flex h-8 items-center gap-1 rounded-full border border-separator bg-surface px-3 text-xs text-foreground"
      >
        <span aria-hidden="true">
          {privateOn || current === null
            ? STORAGE_MODE_CONTROL_LABELS.title
            : current.label}
        </span>
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="size-3.5 shrink-0 text-muted"
        >
          <path d="M4 9.75 8 5.75 12 9.75" />
        </svg>
      </Dropdown.Trigger>
      <Dropdown.Popover placement="top start">
        <Dropdown.Menu
          aria-label={STORAGE_MODE_MENU_LABELS.menu}
          selectionMode="single"
          selectedKeys={current === null ? [] : [current.mode]}
          onAction={(key) => {
            const option = view.options.find((entry) => entry.mode === key);
            if (option !== undefined && !option.selected) onChange(option.mode);
          }}
        >
          {view.options.map((option) => (
            <Dropdown.Item
              key={option.mode}
              id={option.mode}
              textValue={option.label}
              data-storage-mode={option.mode}
            >
              <Dropdown.ItemIndicator />
              {option.mode === 'private' ? (
                <PrivacyIcon mark="private_mode" className="size-3.5" />
              ) : null}
              <Label>{option.label}</Label>
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}
