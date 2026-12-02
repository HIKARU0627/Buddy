// 空の状態（ADR 0215・0216）。記号と短い題だけを出し、理由・案内の文は書かない（理由は状態帯・取得の状態の行が示す）。
// 記号は読み上げない（題で伝える）。
import type { ReactNode } from 'react';

export function EmptyState({
  icon,
  title,
  name,
}: {
  readonly icon: ReactNode;
  readonly title: string;
  // 試験・撮影で見分ける名前（data-empty）。
  readonly name: string;
}) {
  return (
    <p data-empty={name} className="flex items-center gap-2 text-sm text-muted">
      <span aria-hidden="true" className="inline-flex">
        {icon}
      </span>
      <span>{title}</span>
    </p>
  );
}
