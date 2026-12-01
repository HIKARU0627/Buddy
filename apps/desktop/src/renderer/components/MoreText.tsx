// 長い説明を「1 文」と「詳しく」に分ける部品（ADR 0213。UI 監査の H6）。いつも見えるのは要点の 1 文だけで、残りは
// 「詳しく」を開いたときに出す。開け閉めは HeroUI の Disclosure（キーボードで開け閉めでき、開いた状態を読み上げる）。
import { Disclosure } from '@heroui/react';

export const MORE_TEXT_LABELS = {
  more: '詳しく',
} as const;

export function MoreText({
  detail,
  label = MORE_TEXT_LABELS.more,
}: {
  // 「詳しく」を開いたときに出す説明。
  readonly detail: string;
  readonly label?: string;
}) {
  return (
    <Disclosure data-more-text="">
      <Disclosure.Heading>
        <Disclosure.Trigger className="flex items-center gap-1 rounded-part text-xs text-muted">
          {label}
          <Disclosure.Indicator />
        </Disclosure.Trigger>
      </Disclosure.Heading>
      <Disclosure.Content>
        <Disclosure.Body>
          <p className="max-w-prose pt-1 text-xs leading-5 text-muted">
            {detail}
          </p>
        </Disclosure.Body>
      </Disclosure.Content>
    </Disclosure>
  );
}
