// Edge 表示の窓（ADR 0212）。preload の限定 API（Edge の役割の表にあるチャネルだけ）を、従来の窓と同じ状態のフック
// （状態欄と接続・気づき・家計簿）につなぎ、EdgeScreen に渡す。新しい要求・新しい経路は作らない。
// 気づき・家計簿は、従来の窓と同じく、ロック解除済みで中枢に接続している間だけ内容を持つ（切断・ロックで捨てる）。
import { useCallback, useEffect, useMemo, useState } from 'react';
import type { BuddyDesktopApi } from '../../desktop-api.js';
import { messageFor } from '../../state/desktop-state.js';
import {
  edgeBoard,
  edgeCandidateTile,
  edgeClock,
  edgeHouseholdTile,
  edgeLayoutFor,
  edgeVoiceLine,
} from '../../state/edge-state.js';
import { storageModeControlView } from '../../state/storage-mode-state.js';
import { useCandidateState } from '../../state/use-candidate-state.js';
import { useDesktopState, useNow } from '../../state/use-desktop-state.js';
import { useHouseholdState } from '../../state/use-household-state.js';
import { EdgeScreen } from './EdgeScreen.js';
import type { EdgeActions } from './EdgeScreen.js';

// 窓の大きさ（CSS の px）。大きさが変わったら配置を選び直す（画面の拡大率・縦置きへの切り替え）。
function useViewport(): { readonly width: number; readonly height: number } {
  const read = () => ({ width: window.innerWidth, height: window.innerHeight });
  const [size, setSize] = useState(read);
  useEffect(() => {
    const update = () => setSize(read());
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);
  return size;
}

export function EdgeWindow({ api }: { readonly api: BuddyDesktopApi }) {
  const { state, actions } = useDesktopState(api);
  const now = useNow();
  const viewport = useViewport();
  const board = edgeBoard(state.status, state.connection, now);
  const live = board.kind === 'ready' && board.live;
  const candidates = useCandidateState(api, live);
  const household = useHouseholdState(api, live);
  const layout = edgeLayoutFor(viewport.width, viewport.height);
  const close = useCallback(() => window.close(), []);
  const showMain = api.showMainWindow;
  const edgeActions: EdgeActions = useMemo(
    () => ({
      open: candidates.actions.open,
      snooze: (ref) => candidates.actions.snooze(ref, 'tomorrow'),
      dismiss: candidates.actions.dismiss,
      reloadCandidates: candidates.actions.refresh,
      reloadHousehold: household.actions.refresh,
      changeStorageMode: actions.changeStorageMode,
      stop: actions.stop,
      showMain: showMain === undefined ? null : () => showMain(),
      close,
    }),
    [candidates.actions, household.actions, actions, showMain, close],
  );
  return (
    <EdgeScreen
      layout={layout}
      board={board}
      clock={edgeClock(new Date(now))}
      candidates={edgeCandidateTile(
        candidates.state,
        live,
        layout.candidateRows,
      )}
      household={edgeHouseholdTile(household.state, live)}
      storage={storageModeControlView(state.status)}
      storageMessage={messageFor(state, ['desktop.storage_mode_change'])}
      voice={edgeVoiceLine(state.status)}
      actions={edgeActions}
    />
  );
}
