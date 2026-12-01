// 中枢の画面の端末だけに出す本体（設計 02 端末登録と接続、ADR 0024・0026）。設定のページの「端末と接続」に、
// 「このマシンの接続」と、開け閉めする行の「端末の登録」「登録済みの端末」「連携アカウント」（B08-02 P3・B09-05、ADR 0142）
// 「自宅のネットワーク」（B03-08）を並べる（ADR 0213。横のタブをやめた）。承認・拒否・失効は重い操作として、
// main が OS の確認ダイアログで本人に確かめてから送る（本人の判断 2026-10-22、ADR 0026。画面の中の確認は使わない）。
// 状態と操作は引数で受け取り、限定 API を直接呼ばない。
// 画面に来るのは main の参照（ref）と表示用の値だけで、申請 ID・端末 ID・申請用の秘密・トークンはない。
// 申請が 1 件以上あるときは申請の一覧を先に置く（いちばん押すボタンを上に。UI レビュー 2 回目 R1-M1）。
// 操作の結果の文言は、押した行のすぐ下に出す（R1-M2）。
import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { Button, Disclosure } from '@heroui/react';
import type {
  DesktopClaimEntry,
  DesktopDeviceEntry,
  DesktopPairingSession,
} from '@buddy/contracts';
import { FingerprintGrid } from '../../components/FingerprintGrid.js';
import { InlineNotice } from '../../components/InlineNotice.js';
import { Section } from '../../components/Section.js';
import { StatusText } from '../../components/StatusText.js';
import { clockOf, remainingOf, splitInFour } from '../../format.js';
import { PLATFORM_LABELS } from '../../labels.js';
import type {
  HubActions,
  HubNotice,
  HubPane,
  HubViewState,
} from '../../state/hub-state.js';
import type { StatusLine } from '../../tones.js';

export const HUB_LABELS = {
  groupName: '本体の管理',
  thisMachine: 'このマシンの接続',
  homeTitle: '自宅のネットワーク',
  registerTab: '端末の登録',
  connectionsTab: '連携アカウント',
  claimsTitle: '承認待ちの申請',
  devicesTitle: '登録済みの端末',
  noClaims: '承認待ちの申請はありません。',
  loading: '読み込んでいます…',
  approve: '承認する',
  reject: '拒否する',
  revoke: '失効する',
  refresh: '一覧を更新',
  openTitle: '新しい端末を登録する',
  open: 'ペアリングを始める（コードを出す）',
  reopen: 'コードを出し直す',
  claimCheck: '確認コード',
  claimsNote:
    '申請した端末の画面の確認コードと、8\u00a0桁すべて同じ申請だけを承認してください。',
  pairingCode: 'ワンタイムコード',
  pairingCodeRole: '登録する端末に入力する 8\u00a0桁',
  fingerprintNote:
    '下線の最後の 4\u00a0桁を、登録する端末に入力してもらいます（端末の画面では伏せています）。',
  hubDevice: '本体（このマシン）',
  approveNote:
    '申請した端末の画面の確認コードと、8\u00a0桁すべて同じときだけ承認してください。承認すると、その端末はこの本体に接続できるようになります。',
  openIntro:
    '登録する端末でペアリングを始める前に、ここでワンタイムコードを出します（有効 5\u00a0分・入力は 5\u00a0回まで）。',
  used: 'このコードは申請に使われました（コードは 1\u00a0回だけ使えます）。別の端末を登録するときは、コードを出し直してください。',
  expired:
    'このコードは期限が切れました。登録するときは、コードを出し直してください。',
  clearedByLock:
    '画面をロックしたため、コードの表示を消しました。登録を続けるときは、コードを出し直してください。',
  endpoint: 'この本体の宛先',
  endpointRole: '登録する端末の「本体の宛先」「ポート」に入れる値',
} as const;

function platformOf(platform: string): string {
  return PLATFORM_LABELS[platform] ?? platform;
}

// 欄・行・ボタンの下に出す操作の結果（失敗は warning の色と ⚠ で role="alert"、適用できたときは success の色と
// ● で role="status"。R1-M1。記号は自宅のネットワークのタブと共通の InlineNotice。B03-08 の UI レビュー L8）。
function NoticeText({ notice }: { readonly notice: HubNotice }) {
  return <InlineNotice tone={notice.tone} text={notice.text} />;
}

const noticeAt = (
  notice: HubNotice | null,
  pane: HubPane,
  place: 'section' | 'open' | string,
): HubNotice | null => {
  if (notice === null || notice.pane !== pane) return null;
  if (place === 'section')
    return notice.place.kind === 'section' ? notice : null;
  if (place === 'open') return notice.place.kind === 'open' ? notice : null;
  return notice.place.kind === 'row' && notice.place.ref === place
    ? notice
    : null;
};

function RefreshButton({
  onPress,
  disabled,
}: {
  readonly onPress: () => void;
  readonly disabled: boolean;
}) {
  return (
    <Button size="sm" variant="outline" isDisabled={disabled} onPress={onPress}>
      {HUB_LABELS.refresh}
    </Button>
  );
}

export function PairingOpenPanel({
  session,
  sessionUsed,
  sessionCleared = null,
  busy,
  primary = true,
  now,
  notice,
  actions,
}: {
  readonly session: DesktopPairingSession | null;
  readonly sessionUsed: boolean;
  // コードの表示を画面のロックで消したとき（理由を出す）。
  readonly sessionCleared?: 'lock' | null;
  readonly busy: boolean;
  // 「ペアリングを始める」を主操作（primary）にするか。申請があるとき・停止中は primary にしない（1 画面に primary は 1 つ。R1-M4）。
  readonly primary?: boolean;
  readonly now: number;
  readonly notice: HubNotice | null;
  readonly actions: HubActions;
}) {
  const expired = session !== null && Date.parse(session.expires_at) <= now;
  // 期限が切れた・申請に使われたコードは表示に残さない（CR-L6）。
  const showCode = session !== null && !expired && !sessionUsed;
  return (
    <Section id="hub-open-heading" title={HUB_LABELS.openTitle}>
      {session === null ? (
        <p className="max-w-prose text-sm leading-6">
          {sessionCleared === 'lock'
            ? HUB_LABELS.clearedByLock
            : HUB_LABELS.openIntro}
        </p>
      ) : !showCode ? (
        <p className="max-w-prose text-sm leading-6">
          {sessionUsed ? HUB_LABELS.used : HUB_LABELS.expired}
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          <p className="max-w-prose text-sm leading-6">
            登録する端末に、下の宛先とこのコードを入力してもらいます。端末の画面の指紋が下の指紋と同じことを確かめてもらってください。
          </p>
          <dl className="flex flex-col gap-1">
            <dt className="text-sm font-medium">
              {HUB_LABELS.endpoint}
              <span className="ml-2 text-xs font-normal text-muted">
                {HUB_LABELS.endpointRole}
              </span>
            </dt>
            <dd className="flex flex-wrap gap-x-4 text-sm">
              <span>
                <span className="text-muted">宛先: </span>
                <span className="font-mono" id="hub-open-host">
                  {session.hub_endpoint.host}
                </span>
              </span>
              <span>
                <span className="text-muted">ポート: </span>
                <span className="font-mono tabular-nums" id="hub-open-port">
                  {session.hub_endpoint.port}
                </span>
              </span>
            </dd>
          </dl>
          <dl className="flex flex-col gap-1">
            <dt className="text-sm font-medium">
              {HUB_LABELS.pairingCode}
              <span className="ml-2 text-xs font-normal text-muted">
                {HUB_LABELS.pairingCodeRole}
              </span>
            </dt>
            <dd
              id="hub-open-code"
              className="font-mono text-xl tracking-widest tabular-nums"
            >
              {splitInFour(session.pairing_code)}
            </dd>
            <dd className="text-xs text-muted tabular-nums">
              {clockOf(session.expires_at, now, { seconds: false })} まで（
              {remainingOf(session.expires_at, now)}）
            </dd>
          </dl>
          <FingerprintGrid
            fingerprint={session.certificate_fingerprint}
            id="hub-open-fingerprint"
            note={HUB_LABELS.fingerprintNote}
          />
        </div>
      )}
      <div className="flex flex-col gap-1">
        <div>
          <Button
            variant={session === null && primary ? 'primary' : 'secondary'}
            isDisabled={busy}
            onPress={actions.openPairing}
          >
            {session === null ? HUB_LABELS.open : HUB_LABELS.reopen}
          </Button>
        </div>
        {notice === null ? null : <NoticeText notice={notice} />}
      </div>
    </Section>
  );
}

export function ClaimsPanel({
  claims,
  busy,
  refreshDisabled = false,
  now,
  notice,
  held = [],
  actions,
}: {
  readonly claims: readonly DesktopClaimEntry[] | null;
  readonly busy: boolean;
  readonly refreshDisabled?: boolean;
  readonly now: number;
  readonly notice: HubNotice | null;
  // 結果が分からなかった行（一覧を更新するまで操作させない）。
  readonly held?: readonly string[];
  readonly actions: HubActions;
}) {
  // 欄の先頭の知らせは、並べ替えで動かないようタブの本文の先頭に出す（HubTabs）。
  return (
    <Section
      id="hub-claims-heading"
      title={HUB_LABELS.claimsTitle}
      action={
        <RefreshButton
          disabled={refreshDisabled}
          onPress={() => actions.refresh('claims')}
        />
      }
    >
      {claims !== null && claims.length > 0 ? (
        <p className="max-w-prose text-sm leading-6">{HUB_LABELS.claimsNote}</p>
      ) : null}
      {claims === null ? (
        <p className="text-sm text-muted">{HUB_LABELS.loading}</p>
      ) : claims.length === 0 ? (
        <p className="text-sm text-muted">{HUB_LABELS.noClaims}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-separator">
          {claims.map((claim) => {
            const rowNotice = noticeAt(notice, 'claims', claim.ref);
            return (
              <li key={claim.ref} className="flex flex-col gap-2 py-3">
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="text-sm font-semibold break-words">
                      {claim.device_name}
                      <span className="ml-2 text-xs font-normal text-muted">
                        {platformOf(claim.platform)}
                      </span>
                    </p>
                    <p className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-sm">{HUB_LABELS.claimCheck}</span>
                      <span className="font-mono text-2xl font-semibold tracking-wider tabular-nums">
                        {splitInFour(claim.claim_check)}
                      </span>
                    </p>
                    <p className="text-xs text-muted tabular-nums">
                      申請 {clockOf(claim.claimed_at, now)}・
                      {clockOf(claim.expires_at, now, { seconds: false })}{' '}
                      まで（
                      {remainingOf(claim.expires_at, now)}）
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      isDisabled={busy || held.includes(claim.ref)}
                      aria-label={`「${claim.device_name}」の申請を承認する`}
                      onPress={() => actions.decide(claim, 'approve')}
                    >
                      {HUB_LABELS.approve}
                    </Button>
                    <Button
                      variant="tertiary"
                      size="sm"
                      className="text-danger-soft-foreground"
                      isDisabled={busy || held.includes(claim.ref)}
                      aria-label={`「${claim.device_name}」の申請を拒否する`}
                      onPress={() => actions.decide(claim, 'reject')}
                    >
                      {HUB_LABELS.reject}
                    </Button>
                  </div>
                </div>
                {rowNotice === null ? null : <NoticeText notice={rowNotice} />}
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

function deviceLine(device: DesktopDeviceEntry): StatusLine {
  // 失効は本人が終えた状態なので、警報（danger）にせず中立の ○ にする（UI レビュー 2 回目 R1-L1）。
  if (device.revoked_at !== null)
    return { tone: 'muted', mark: 'circle', text: '失効済み' };
  if (device.this_device)
    return { tone: 'success', mark: 'dot', text: HUB_LABELS.hubDevice };
  return { tone: 'success', mark: 'dot', text: '有効' };
}

export function DevicesPanel({
  devices,
  busy,
  refreshDisabled = false,
  now,
  notice,
  held = [],
  actions,
}: {
  readonly devices: readonly DesktopDeviceEntry[] | null;
  readonly busy: boolean;
  readonly refreshDisabled?: boolean;
  readonly now: number;
  readonly notice: HubNotice | null;
  // 結果が分からなかった行（一覧を更新するまで操作させない）。
  readonly held?: readonly string[];
  readonly actions: HubActions;
}) {
  const top = noticeAt(notice, 'devices', 'section');
  return (
    <Section
      id="hub-devices-heading"
      title={HUB_LABELS.devicesTitle}
      action={
        <RefreshButton
          disabled={refreshDisabled}
          onPress={() => actions.refresh('devices')}
        />
      }
    >
      {top === null ? null : <NoticeText notice={top} />}
      {devices === null ? (
        <p className="text-sm text-muted">{HUB_LABELS.loading}</p>
      ) : (
        <ul className="flex flex-col divide-y divide-separator">
          {devices.map((device, index) => {
            const revoked = device.revoked_at !== null;
            const ref = device.ref;
            const rowNotice =
              ref === null ? null : noticeAt(notice, 'devices', ref);
            return (
              <li
                key={ref ?? `fixed-${index}`}
                className="flex flex-col gap-2 py-3"
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 flex-col gap-1">
                    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
                      <span
                        className={`font-semibold break-words ${revoked ? 'text-muted' : ''}`}
                      >
                        {device.device_name}
                      </span>
                      <StatusText
                        line={deviceLine(device)}
                        className={`text-xs ${revoked ? 'text-muted' : ''}`}
                      />
                    </p>
                    <p className="text-xs text-muted tabular-nums">
                      {platformOf(device.platform)}
                      {device.hub_local ? '・本体と同じマシン' : ''}・登録{' '}
                      {clockOf(device.registered_at, now, { date: true })}・
                      {device.revoked_at !== null
                        ? `失効 ${clockOf(device.revoked_at, now, { date: true })}`
                        : device.last_seen_at !== null
                          ? `最終接続 ${clockOf(device.last_seen_at, now)}`
                          : '最終接続 なし'}
                    </p>
                  </div>
                  {ref !== null ? (
                    <div className="shrink-0">
                      <Button
                        variant="danger-soft"
                        size="sm"
                        isDisabled={busy || held.includes(ref)}
                        aria-label={`「${device.device_name}」を失効する`}
                        onPress={() =>
                          actions.revoke({ ref, name: device.device_name })
                        }
                      >
                        {HUB_LABELS.revoke}
                      </Button>
                    </div>
                  ) : null}
                </div>
                {rowNotice === null ? null : <NoticeText notice={rowNotice} />}
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

export type HubTab = 'device' | 'claims' | 'devices' | 'home' | 'connections';

// 開け閉めする行（ADR 0213）。行そのものは地より 1 段明るい面で、開いた中身（欄）は行の下に並べる（面を重ねない）。
const ROW_CLASS =
  'flex w-full items-center justify-between gap-3 rounded-box border border-separator bg-surface px-4 py-3 text-sm';

function HubRow({
  id,
  title,
  summary,
  expanded,
  onExpandedChange,
  children,
}: {
  readonly id: HubTab;
  readonly title: string;
  // 行の右に添える短い値（「申請 1 件」「3 台」など）。なければ出さない。
  readonly summary: string | null;
  readonly expanded: boolean;
  readonly onExpandedChange: (expanded: boolean) => void;
  readonly children: ReactNode;
}) {
  return (
    <Disclosure
      isExpanded={expanded}
      onExpandedChange={onExpandedChange}
      data-hub-row={id}
    >
      <Disclosure.Heading>
        <Disclosure.Trigger className={ROW_CLASS}>
          <span className="font-semibold">{title}</span>
          <span className="flex items-center gap-2">
            {summary === null ? null : (
              <span className="text-xs tabular-nums text-muted">{summary}</span>
            )}
            <Disclosure.Indicator />
          </span>
        </Disclosure.Trigger>
      </Disclosure.Heading>
      <Disclosure.Content>
        <Disclosure.Body className="flex flex-col gap-6 pt-4">
          {children}
        </Disclosure.Body>
      </Disclosure.Content>
    </Disclosure>
  );
}

// 中枢の画面の端末の「端末と接続」の中身（設定のページ。ADR 0213 の決定 2）。横のタブ 5 つ（ADR 0204 の 2 段のナビ）を
// やめ、「このマシンと中枢の接続」をいつも出し、その下に「端末の登録」「登録済みの端末」「連携アカウント」「自宅の
// ネットワーク」を開け閉めする行で並べる。申請があるときは「端末の登録」を開いた形で始め、行に件数を出す。
export function HubSettings({
  state,
  actions,
  now,
  thisDevice,
  home,
  connections,
  initialTab,
  paused = null,
  stopped = false,
}: {
  readonly state: HubViewState;
  readonly actions: HubActions;
  readonly now: number;
  // 前に中枢の画面と確かめたが、今は中枢との接続を待っている（最後の一覧を残し、操作を止める。R1-M5）。
  readonly paused?: {
    readonly linked: boolean;
    readonly lastConfirmedAt: string | null;
  } | null;
  // この端末の入出力が止まっている（停止の帯の再開を 1 画面の primary にする）。
  readonly stopped?: boolean;
  // 「このマシンの接続」の中身（中枢との接続の欄）。いつも出す。
  readonly thisDevice: ReactNode;
  // 「自宅のネットワーク」の中身（B03-08。HomeNetworkPanel）。渡さなければ行を出さない。
  readonly home?: ReactNode;
  // 「連携アカウント」の中身（B08-02 P3・B09-05。ConnectionsPanel）。渡さなければ行を出さない。
  readonly connections?: ReactNode;
  // 開いた形で始める行（渡さなければ、申請があるときだけ「端末の登録」を開く）。
  readonly initialTab?: HubTab;
}) {
  const claimCount = state.claims?.length ?? 0;
  const deviceCount = state.devices?.length ?? null;
  const busy = state.pending !== null || paused !== null;
  const claimsTop = noticeAt(state.notice, 'claims', 'section');
  // 開いている行。申請が届いたら（0 件から 1 件以上になったら）「端末の登録」を開く（読み込みの後に届いても開く）。
  const [expanded, setExpanded] = useState<ReadonlySet<HubTab>>(
    () =>
      new Set<HubTab>(
        initialTab !== undefined
          ? [initialTab]
          : claimCount > 0
            ? ['claims']
            : [],
      ),
  );
  const hadClaims = useRef(claimCount > 0);
  useEffect(() => {
    const has = claimCount > 0;
    if (has && !hadClaims.current)
      setExpanded((previous) => new Set([...previous, 'claims']));
    hadClaims.current = has;
  }, [claimCount]);
  const rowState = (tab: HubTab) => ({
    expanded: expanded.has(tab),
    onExpandedChange: (open: boolean) =>
      setExpanded((previous) => {
        const next = new Set(previous);
        if (open) next.add(tab);
        else next.delete(tab);
        return next;
      }),
  });
  const pausedText =
    paused === null
      ? null
      : `${paused.linked ? '本体の画面か確かめています。' : '本体との接続を待っています。'}接続が戻ると、申請の承認と端末の管理ができます。${paused.lastConfirmedAt === null ? '' : `下の一覧は ${clockOf(paused.lastConfirmedAt, now)} の時点のものです。`}`;
  const open = (
    <PairingOpenPanel
      key="open"
      session={state.session}
      sessionUsed={state.sessionUsed}
      sessionCleared={state.sessionCleared}
      busy={busy}
      primary={claimCount === 0 && !stopped}
      now={now}
      notice={noticeAt(state.notice, 'claims', 'open')}
      actions={actions}
    />
  );
  const claims = (
    <ClaimsPanel
      key="claims"
      claims={state.claims}
      busy={busy}
      refreshDisabled={paused !== null}
      now={now}
      notice={state.notice}
      held={state.held.claims.map((held) => held.ref)}
      actions={actions}
    />
  );
  return (
    <div
      role="group"
      aria-label={HUB_LABELS.groupName}
      className="flex flex-col gap-3"
    >
      {pausedText === null ? null : (
        <p
          role="status"
          className="flex items-start gap-2 text-sm leading-6 text-warning-soft-foreground"
        >
          <span aria-hidden="true">○</span>
          <span>{pausedText}</span>
        </p>
      )}
      {thisDevice}
      <HubRow
        id="claims"
        title={HUB_LABELS.registerTab}
        summary={claimCount > 0 ? `申請 ${claimCount}\u00a0件` : null}
        {...rowState('claims')}
      >
        {claimsTop === null ? null : <NoticeText notice={claimsTop} />}
        {claimCount > 0 ? [claims, open] : [open, claims]}
      </HubRow>
      <HubRow
        id="devices"
        title={HUB_LABELS.devicesTitle}
        summary={deviceCount === null ? null : `${deviceCount}\u00a0台`}
        {...rowState('devices')}
      >
        <DevicesPanel
          devices={state.devices}
          busy={busy}
          refreshDisabled={paused !== null}
          now={now}
          notice={state.notice}
          held={state.held.devices.map((held) => held.ref)}
          actions={actions}
        />
      </HubRow>
      {connections === undefined ? null : (
        <HubRow
          id="connections"
          title={HUB_LABELS.connectionsTab}
          summary={null}
          {...rowState('connections')}
        >
          {connections}
        </HubRow>
      )}
      {home === undefined ? null : (
        <HubRow
          id="home"
          title={HUB_LABELS.homeTitle}
          summary={null}
          {...rowState('home')}
        >
          {home}
        </HubRow>
      )}
    </div>
  );
}
