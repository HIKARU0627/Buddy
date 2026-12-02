// 行と見出しの「…」のメニュー（ADR 0213 の 2 段目。UI 監査の M2・P5・P2）。行の主な操作を 1 つだけ見せ、使う回数の少ない
// 操作（再通知・今回は扱わない・中身を直す・削除する・書き出す など）をここへ入れる。
// - 開くボタンは記号だけのアイコンボタン（HeroUI の Button。ghost・sm）。読み上げの名前は「ほかの操作（対象）」のように
//   対象を含める（同じ画面に同じボタンが並ぶため）。
// - メニューは HeroUI の Dropdown（React Aria の Menu）。キーボード（Enter・Space・矢印・Esc）で開け閉めと選択ができ、
//   項目は名前で読まれる。取り消せない操作（削除）の項目は danger の色にし、選んでも画面の中の確認（FRAME_DANGER）を
//   挟む（このメニューは確認の代わりにならない）。
// - 押せない項目は理由を項目の補足に出す（無効な項目だけを黙って並べない。ADR 0024 の約束 7 の考え方）。
import { createContext, useContext } from 'react';
import { Button, Description, Dropdown, Label } from '@heroui/react';
import { MoreIcon } from './NavIcons.js';

export const ROW_MENU_LABELS = {
  more: 'ほかの操作',
  // 開くボタンの見える短い名前（記号だけにしない。読み上げの名前「ほかの操作（…）」に含まれる語。ADR 0216）。
  visible: '操作',
  // 対象を添えた読み上げの名前。
  moreOf: (target: string): string => `ほかの操作（${target}）`,
} as const;

// 開くボタンに見える名前（「操作」）を添えるか（ADR 0216）。従来の窓は添える。キャンバス表示の窓（状態のパネル）は
// ADR 0215・0216 の範囲の外（キャンバス表示は変えない）なので、RoleWindow が false にして今までどおり記号だけにする。
export const RowMenuVisibleLabel = createContext(true);

export interface RowMenuItem {
  readonly id: string;
  readonly label: string;
  // 取り消せない操作（削除・消す）。色は danger。
  readonly danger?: boolean;
  readonly disabled?: boolean;
  // 項目の補足（押せない理由など）。
  readonly description?: string;
}

export function RowMenu({
  label,
  items,
  onAction,
  isDisabled = false,
  triggerId,
  placement = 'bottom end',
}: {
  // 開くボタンの読み上げの名前（「ほかの操作（牛乳を買う）」）。
  readonly label: string;
  readonly items: readonly RowMenuItem[];
  readonly onAction: (id: string) => void;
  readonly isDisabled?: boolean;
  // 閉じた後にフォーカスを戻す先として呼び出し側が探す ID。
  readonly triggerId?: string;
  readonly placement?: 'bottom end' | 'top start' | 'top end' | 'bottom start';
}) {
  const visibleLabel = useContext(RowMenuVisibleLabel);
  if (items.length === 0) return null;
  const disabledKeys = items
    .filter((item) => item.disabled === true)
    .map((item) => item.id);
  return (
    <Dropdown>
      <Button
        isIconOnly={!visibleLabel}
        size="sm"
        variant="ghost"
        aria-label={label}
        isDisabled={isDisabled}
        data-row-menu=""
        {...(visibleLabel ? { className: 'gap-1 px-2 text-xs' } : {})}
        {...(triggerId === undefined ? {} : { id: triggerId })}
      >
        <MoreIcon />
        {visibleLabel ? <span>{ROW_MENU_LABELS.visible}</span> : null}
      </Button>
      <Dropdown.Popover placement={placement}>
        <Dropdown.Menu
          aria-label={label}
          disabledKeys={disabledKeys}
          onAction={(key) => onAction(String(key))}
        >
          {items.map((item) => (
            <Dropdown.Item
              key={item.id}
              id={item.id}
              textValue={item.label}
              variant={item.danger === true ? 'danger' : 'default'}
              data-menu-item={item.id}
            >
              <div className="flex flex-col">
                <Label>{item.label}</Label>
                {item.description === undefined ? null : (
                  <Description className="max-w-64 text-xs leading-5">
                    {item.description}
                  </Description>
                )}
              </div>
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}
