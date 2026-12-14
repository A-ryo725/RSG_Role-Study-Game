// Web Audio API を用いた軽量効果音（ほとんどは音を合成。敵への攻撃だけ音声ファイルを鳴らす）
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

// 敵に攻撃したときの「剣で斬る」音。Ogg を再生できない古い Safari 向けに AAC（m4a）も用意している
const SLASH_SOURCES = ['/audio/sfx-slash.ogg', '/audio/sfx-slash.m4a'];
// 効果音の大きさ 100 のときの音量（合成音とつり合う大きさ）
const SLASH_GAIN = 0.6;
let slashBuffer: AudioBuffer | null = null;
let slashLoading: Promise<AudioBuffer | null> | null = null;

function loadSlash(ctx: AudioContext): Promise<AudioBuffer | null> {
  if (slashBuffer) return Promise.resolve(slashBuffer);
  if (!slashLoading) {
    slashLoading = (async () => {
      for (const src of SLASH_SOURCES) {
        try {
          const res = await fetch(src);
          if (!res.ok) continue;
          slashBuffer = await ctx.decodeAudioData(await res.arrayBuffer());
          return slashBuffer;
        } catch {
          // この形式を再生できないブラウザなら次の形式を試す
        }
      }
      slashLoading = null;
      return null;
    })();
  }
  return slashLoading;
}

/** バトル画面を開いたときに斬る音を先に読み込んでおく（最初の攻撃で遅れないように） */
export function preloadBattleSfx() {
  const ctx = getCtx();
  if (ctx) loadSlash(ctx).catch(() => {});
}

function playSlash() {
  const volume = getAudioVolumes().sfx / 100;
  if (volume <= 0) return;
  const ctx = getCtx();
  if (!ctx) return;
  const start = (buffer: AudioBuffer) => {
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    gain.gain.value = SLASH_GAIN * volume;
    source.connect(gain);
    gain.connect(ctx.destination);
    source.start();
  };
  if (slashBuffer) {
    start(slashBuffer);
    return;
  }
  // まだ読み込めていなければ、読み込み次第鳴らす（読めなければ合成音で代わりに鳴らす）
  loadSlash(ctx).then((buffer) => {
    if (buffer) start(buffer);
    else {
      playTone(220, 0.08, 'sawtooth', 0.13, 0);
      playTone(140, 0.16, 'square', 0.1, 0.04);
    }
  });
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
        playSlash();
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
