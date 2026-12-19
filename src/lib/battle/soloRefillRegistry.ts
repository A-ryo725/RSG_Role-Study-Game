// ソロモードの裏側クイズ補充タスクの進行状況を roomId ごとに管理する軽量レジストリ
interface SoloRefillEntry {
  done: Promise<void>;
  waiters: Set<() => void>;
}

const entries = new Map<string, SoloRefillEntry>();

/** ソロルームの裏生成タスクを登録する（完了時に自動解放） */
export function registerSoloRefill(roomId: string, background: Promise<void>): void {
  const entry: SoloRefillEntry = {
    done: background,
    waiters: new Set(),
  };
  entries.set(roomId, entry);
  background.finally(() => {
    const current = entries.get(roomId);
    if (current !== entry) return;
    entries.delete(roomId);
    entry.waiters.forEach((wake) => wake());
    entry.waiters.clear();
  });
}

/** 裏生成バッチが1件到着したことを通知し、待機中の次問選択を即座に起こす */
export function notifySoloRefillProgress(roomId: string): void {
  const entry = entries.get(roomId);
  if (!entry || entry.waiters.size === 0) return;
  const waiters = Array.from(entry.waiters);
  entry.waiters.clear();
  setTimeout(() => {
    waiters.forEach((wake) => wake());
  }, 0);
}

/** 指定ルームの裏生成がまだ進行中か */
export function isSoloRefillPending(roomId: string): boolean {
  return entries.has(roomId);
}

/**
 * 裏生成が進行中なら、次のバッチ到着または全完了まで待機する。
 * 進行中でなければ即座に解決する。
 */
export function waitForSoloRefillStep(roomId: string): Promise<void> {
  const entry = entries.get(roomId);
  if (!entry) return Promise.resolve();
  return new Promise<void>((resolve) => {
    entry.waiters.add(resolve);
  });
}
