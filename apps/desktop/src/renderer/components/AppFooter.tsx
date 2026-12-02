// 閉じる・終了（ADR 0024 の骨格の 5、ADR 0204・0213・0216）。ウィンドウを閉じる・Buddy を終了は、軽い操作（ghost・sm）として置く。
// ナビゲーションのある画面では、サイドバーの下に「ウィンドウを閉じる」だけを小さく置き（細い列では記号だけ）、「Buddy を
// 終了」は設定のページの最後のまとまり「アプリ」に置く（QuitButton。誤って押しにくくする。ADR 0216）。1 列の画面（登録の
// 画面・ロック中・不明）では下端に 2 つを横に並べる（ページが無いので、終了はここからだけ届く）。
// 記号と名前はいつも出し、「閉じてもトレイに残る」「終了しても本体は止まらない」の注記は、ポインターを載せたとき・
// フォーカスを置いたときのツールチップと読み上げの説明に出す（ADR 0213。いつも出す 2 行の注記をやめた）。
import { Button, Tooltip } from '@heroui/react';
import { useId } from 'react';
import type { ReactNode } from 'react';
import { HideIcon, QuitIcon } from './NavIcons.js';

export const FOOTER_LABELS = {
  hide: 'ウィンドウを閉じる',
  quit: 'Buddy を終了',
  hideNote: '閉じてもトレイ（macOS はメニューバー）に残ります。',
  quitNote: '終了しても本体（Buddy の中心のマシン）は止まりません。',
} as const;

const SIDE_CLASS =
  'h-7 w-full justify-start gap-2 px-3 text-xs text-muted max-md:justify-center max-md:px-0';

function FooterButton({
  icon,
  label,
  note,
  onPress,
  side,
}: {
  readonly icon: ReactNode;
  readonly label: string;
  readonly note: string;
  readonly onPress: () => void;
  readonly side: boolean;
}) {
  const noteId = useId();
  return (
    <>
      <Tooltip delay={400} closeDelay={0}>
        <Button
          variant="ghost"
          size="sm"
          onPress={onPress}
          aria-label={label}
          aria-describedby={noteId}
          {...(side ? { className: SIDE_CLASS } : {})}
        >
          {icon}
          <span className={side ? 'max-md:sr-only' : ''}>{label}</span>
        </Button>
        <Tooltip.Content placement={side ? 'right' : 'top'}>
          <span className="text-xs">{note}</span>
        </Tooltip.Content>
      </Tooltip>
      <span id={noteId} className="sr-only">
        {note}
      </span>
    </>
  );
}

export function AppFooter({
  onHide,
  onQuit,
  layout = 'bottom',
}: {
  readonly onHide: () => void;
  readonly onQuit: () => void;
  readonly layout?: 'side' | 'bottom';
}) {
  const side = layout === 'side';
  return (
    <footer
      className={
        side
          ? 'flex flex-col gap-0.5'
          : 'flex flex-wrap items-center justify-end gap-2 pt-2'
      }
    >
      <FooterButton
        icon={<HideIcon />}
        label={FOOTER_LABELS.hide}
        note={FOOTER_LABELS.hideNote}
        onPress={onHide}
        side={side}
      />
      {side ? null : (
        <FooterButton
          icon={<QuitIcon />}
          label={FOOTER_LABELS.quit}
          note={FOOTER_LABELS.quitNote}
          onPress={onQuit}
          side={false}
        />
      )}
    </footer>
  );
}

// 設定のページの「アプリ」のまとまりに置く終了のボタン（ADR 0216）。終了しても本体は止まらないことは、ツールチップと
// 読み上げの説明に出す（いつも出す文にしない）。
export function QuitButton({ onQuit }: { readonly onQuit: () => void }) {
  return (
    <div className="flex">
      <FooterButton
        icon={<QuitIcon />}
        label={FOOTER_LABELS.quit}
        note={FOOTER_LABELS.quitNote}
        onPress={onQuit}
        side={false}
      />
    </div>
  );
}
