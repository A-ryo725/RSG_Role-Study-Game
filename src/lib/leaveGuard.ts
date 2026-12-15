// 左上の「ホーム」ボタン（Navbar）の出し方を、表示中の画面から切り替えるための小さな共有状態。
// - leaveWarning：押したときに確認ダイアログを出す警告文（1人モードのバトル中など）。null なら確認なし
// - navHidden：ボタン自体を隠す（オンラインのクイズ中など）
// - leaveDialogOpen：「途中でやめますか？」の確認画面を出している間（1人モードはタイマーを止める）
import { useSyncExternalStore } from 'react';

type NavGuardState = { leaveWarning: string | null; navHidden: boolean; leaveDialogOpen: boolean };

let state: NavGuardState = { leaveWarning: null, navHidden: false, leaveDialogOpen: false };
const listeners = new Set<() => void>();

function update(next: Partial<NavGuardState>): void {
  state = { ...state, ...next };
  listeners.forEach((l) => l());
}

export function setLeaveWarning(message: string | null): void {
  update({ leaveWarning: message });
}

export function getLeaveWarning(): string | null {
  return state.leaveWarning;
}

export function setNavHidden(hidden: boolean): void {
  update({ navHidden: hidden });
}

export function setLeaveDialogOpen(open: boolean): void {
  update({ leaveDialogOpen: open });
}

const SERVER_STATE: NavGuardState = { leaveWarning: null, navHidden: false, leaveDialogOpen: false };

export function useNavGuard(): NavGuardState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => SERVER_STATE
  );
}
