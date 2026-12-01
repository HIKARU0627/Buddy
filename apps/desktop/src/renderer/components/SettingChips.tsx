// 各データのページに残す「今の設定の値の札」と「設定で変える」（ADR 0213 の決定 2）。設定そのものは設定のページに集め、
// データのページには今の値を短い札で示し、変えたいときに設定のページの該当のまとまりへ移る入口だけを置く。
// 値を読めていない設定は札にしない（入・切を推測で見せない。呼び出し側が null を渡さない）。
import { Button } from '@heroui/react';
import { ForwardIcon } from './NavIcons.js';

export const SETTING_CHIP_LABELS = {
  open: '設定で変える',
} as const;

export interface SettingValue {
  readonly key: string;
  // 設定の短い名前（「OS の通知」など）。
  readonly label: string;
  // 今の値（「入」「切」など）。
  readonly value: string;
}

// 設定のページへ移るボタン（文字＋進む向きの記号。押せる形であることを記号でも示す）。
export function SettingsLink({
  onPress,
  label = SETTING_CHIP_LABELS.open,
}: {
  readonly onPress: () => void;
  readonly label?: string;
}) {
  return (
    <Button
      size="sm"
      variant="ghost"
      onPress={onPress}
      data-settings-link=""
      className="gap-1"
    >
      {label}
      <ForwardIcon />
    </Button>
  );
}

export function SettingChips({
  items,
  onOpenSettings,
  label,
}: {
  readonly items: readonly SettingValue[];
  readonly onOpenSettings: () => void;
  // まとまりの読み上げの名前（「気づきの設定」など）。
  readonly label: string;
}) {
  if (items.length === 0) return null;
  return (
    <div
      role="group"
      aria-label={label}
      data-setting-chips=""
      className="flex flex-wrap items-center gap-2"
    >
      {items.map((item) => (
        <span
          key={item.key}
          data-setting={item.key}
          className="inline-flex h-7 items-center gap-1.5 rounded-full border border-separator bg-background px-3 text-xs"
        >
          <span className="text-muted">{item.label}</span>
          <span className="font-semibold">{item.value}</span>
        </span>
      ))}
      <SettingsLink onPress={onOpenSettings} />
    </div>
  );
}
