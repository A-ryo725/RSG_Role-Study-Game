// Web Audio API を用いた軽量効果音（外部ファイル不要）
import { getAudioVolumes } from './audioSettings';

let audioCtx: AudioContext | null = null;

function getCtx(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      audioCtx = new AudioCtx();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

function playTone(
  freq: number,
  duration: number,
  type: OscillatorType = 'triangle',
  gainValue = 0.12,
  delay = 0
) {
  // 設定画面の「効果音の大きさ」（0〜100）を掛ける
  const volume = getAudioVolumes().sfx / 100;
  if (volume <= 0) return;
  const ctx = getCtx();
  if (!ctx) return;

  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(gainValue * volume, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

export function playSfx(
  kind: 'hit' | 'correct' | 'wrong' | 'defeat' | 'stamp' | 'heal' | 'click',
  enabled = true
) {
  if (!enabled) return;
  try {
    switch (kind) {
      case 'click':
        playTone(520, 0.06, 'sine', 0.08);
        break;
      case 'stamp':
        playTone(660, 0.08, 'triangle', 0.09, 0);
        playTone(880, 0.1, 'triangle', 0.09, 0.06);
        break;
      case 'correct':
        playTone(523.25, 0.1, 'triangle', 0.12, 0);
        playTone(659.25, 0.1, 'triangle', 0.12, 0.08);
        playTone(783.99, 0.18, 'triangle', 0.13, 0.16);
        break;
      case 'hit':
        playTone(220, 0.08, 'sawtooth', 0.13, 0);
        playTone(140, 0.16, 'square', 0.1, 0.04);
        break;
      case 'wrong':
        playTone(185, 0.15, 'sawtooth', 0.1, 0);
        playTone(150, 0.24, 'sawtooth', 0.1, 0.14);
        break;
      case 'defeat':
        playTone(523.25, 0.12, 'triangle', 0.13, 0);
        playTone(659.25, 0.12, 'triangle', 0.13, 0.1);
        playTone(783.99, 0.12, 'triangle', 0.13, 0.2);
        playTone(1046.5, 0.38, 'triangle', 0.15, 0.3);
        break;
      case 'heal':
        playTone(587.33, 0.1, 'sine', 0.11, 0);
        playTone(739.99, 0.1, 'sine', 0.11, 0.09);
        playTone(880, 0.22, 'sine', 0.12, 0.18);
        break;
    }
  } catch {
    // ブラウザの自動再生制限時は黙殺
  }
}
