// BGM・効果音の音量設定（0〜100）。この端末の localStorage に保存する
import { useSyncExternalStore } from 'react';

const BGM_VOLUME_KEY = 'rsg_bgm_volume_v1';
const SFX_VOLUME_KEY = 'rsg_sfx_volume_v1';
export const DEFAULT_BGM_VOLUME = 50;
export const DEFAULT_SFX_VOLUME = 100;

export interface AudioVolumes {
  bgm: number;
  sfx: number;
}

// 0〜100 の整数にそろえる（壊れた値は既定値）
export function clampVolume(value: unknown, fallback: number): number {
  const n = typeof value === 'string' ? Number(value) : value;
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback;
  return Math.min(100, Math.max(0, Math.round(n)));
}

const DEFAULTS: AudioVolumes = { bgm: DEFAULT_BGM_VOLUME, sfx: DEFAULT_SFX_VOLUME };
let cache: AudioVolumes | null = null;
const listeners = new Set<() => void>();

function read(): AudioVolumes {
  if (cache) return cache;
  if (typeof window === 'undefined') return DEFAULTS;
  try {
    cache = {
      bgm: clampVolume(localStorage.getItem(BGM_VOLUME_KEY) ?? undefined, DEFAULT_BGM_VOLUME),
      sfx: clampVolume(localStorage.getItem(SFX_VOLUME_KEY) ?? undefined, DEFAULT_SFX_VOLUME),
    };
  } catch {
    cache = DEFAULTS;
  }
  return cache;
}

export function getAudioVolumes(): AudioVolumes {
  return read();
}

export function setAudioVolume(kind: keyof AudioVolumes, value: number) {
  const next = { ...read(), [kind]: clampVolume(value, DEFAULTS[kind]) };
  cache = next;
  try {
    localStorage.setItem(kind === 'bgm' ? BGM_VOLUME_KEY : SFX_VOLUME_KEY, String(next[kind]));
  } catch {
    // 保存できなくても今の画面では反映する
  }
  listeners.forEach((fn) => fn());
}

function subscribe(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function useAudioVolumes(): AudioVolumes {
  return useSyncExternalStore(subscribe, read, () => DEFAULTS);
}
