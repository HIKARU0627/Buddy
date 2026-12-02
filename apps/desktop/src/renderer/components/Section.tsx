// 欄（ADR 0024・0204）。見出し（h2）と、その下の面（地より 1 段明るい面。角は箱の丸み）で 1 つのまとまりにする。
// 区切り線を並べる代わりに、面の明るさの差でまとまりを示す（ADR 0024 の「見出しと区切り線」を ADR 0204 で改めた）。
// section は aria-labelledby で見出しと結ぶ。
import type { ReactNode } from 'react';

export function Section({
  id,
  title,
  action,
  focusable = false,
  level = 2,
  headingHidden = false,
  children,
}: {
  readonly id: string;
  readonly title: string;
  // 見出しの右に置く小さな操作（一覧を取り直す など）。
  readonly action?: ReactNode;
  // 画面の操作でフォーカスを移す見出し（確認を開いたとき・閉じたとき。Tab の順には入れない）。
  readonly focusable?: boolean;
  // 見出しの段（設定のページのまとまりの中に置くときは 3。ADR 0213）。見た目は同じ。
  readonly level?: 2 | 3;
  // 見出しを見えなくする（読み上げと見出しの移動には残す）。ページの名前と同じ見出しが、選んだサイドバーの項目と
  // 重なるとき（会話・家計簿・記憶。ADR 0216）。右の操作（action）は見えるまま残す。
  readonly headingHidden?: boolean;
  readonly children: ReactNode;
}) {
  const Heading = level === 3 ? 'h3' : 'h2';
  return (
    <section aria-labelledby={id} className="flex flex-col gap-2">
      <div
        className={
          headingHidden
            ? action === undefined
              ? 'contents'
              : 'flex min-h-8 flex-wrap items-center justify-end gap-2 px-1'
            : 'flex min-h-8 flex-wrap items-center justify-between gap-2 px-1'
        }
      >
        <Heading
          id={id}
          tabIndex={focusable ? -1 : undefined}
          className={
            headingHidden ? 'sr-only' : 'rounded-part text-sm font-semibold'
          }
        >
          {title}
        </Heading>
        {action}
      </div>
      <div className="flex flex-col gap-4 rounded-box border border-separator bg-surface p-4 sm:p-5">
        {children}
      </div>
    </section>
  );
}
