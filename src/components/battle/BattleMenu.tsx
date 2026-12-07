'use client';

import React, { useEffect, useRef } from 'react';
import Link from 'next/link';
import { X } from 'lucide-react';

// バトル中の設定・退出をまとめたメニュー。戦闘中はヘッダーを隠すため、ここが唯一の出口になる
export function BattleMenu({
  open,
  onClose,
  renderMode,
  onChangeRenderMode,
  soundEnabled,
  onToggleSound,
}: {
  open: boolean;
  onClose: () => void;
  renderMode: 'ui' | '3d';
  onChangeRenderMode: (mode: 'ui' | '3d') => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  return (
    <dialog ref={dialogRef} onClose={onClose} className="battle-dialog">
      <div className="flex items-center justify-between border-b border-[var(--battle-line)] px-4 py-3">
        <h2 className="text-base font-bold">メニュー</h2>
        <button type="button" onClick={onClose} className="battle-btn p-1" aria-label="閉じる">
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="space-y-4 px-4 py-4 text-sm">
        <fieldset>
          <legend className="mb-1.5 text-xs opacity-75">表示</legend>
          <div className="grid grid-cols-2 gap-2">
            {(
              [
                ['ui', '2D（軽量）'],
                ['3d', '3D'],
              ] as const
            ).map(([mode, label]) => (
              <label
                key={mode}
                className={`battle-btn flex cursor-pointer items-center justify-center gap-2 px-3 py-2 ${
                  renderMode === mode ? '!border-[var(--battle-gold)] text-[var(--battle-gold)]' : ''
                }`}
              >
                <input
                  type="radio"
                  name="render-mode"
                  value={mode}
                  checked={renderMode === mode}
                  onChange={() => onChangeRenderMode(mode)}
                  className="accent-[var(--battle-gold)]"
                />
                {label}
              </label>
            ))}
          </div>
        </fieldset>

        <label className="flex cursor-pointer items-center justify-between">
          <span>効果音</span>
          <input
            type="checkbox"
            checked={soundEnabled}
            onChange={onToggleSound}
            className="h-4 w-4 accent-[var(--battle-gold)]"
          />
        </label>
      </div>

      <div className="border-t border-[var(--battle-line)] px-4 py-3">
        <Link href="/" className="battle-btn block px-3 py-2 text-center text-sm">
          バトルをやめてホームへ戻る
        </Link>
      </div>
    </dialog>
  );
}
