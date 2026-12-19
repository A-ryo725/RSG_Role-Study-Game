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

function playSweepTone(
  startFreq: number,
  endFreq: number,
  duration: number,
  type: OscillatorType = 'sine',
  gainValue = 0.12,
  delay = 0
) {
  const volume = getAudioVolumes().sfx / 100;
  if (volume <= 0) return;
  const ctx = getCtx();
  if (!ctx) return;

  const now = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(startFreq, now);
  osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(gainValue * volume, now + Math.min(0.015, duration * 0.2));
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + duration + 0.02);
}

// 音声ファイルで鳴らす効果音。Ogg を再生できない古い Safari 向けに AAC（m4a）も用意している
// gain は効果音の大きさ 100 のときの音量（合成音とつり合う大きさ）
const SAMPLES = {
  // 敵に攻撃したとき（剣で斬る）
  slash: { sources: ['/audio/sfx-slash.ogg', '/audio/sfx-slash.m4a'], gain: 0.6 },
  // 敵から攻撃を受けたとき（打撃）
  damage: { sources: ['/audio/sfx-damage.ogg', '/audio/sfx-damage.m4a'], gain: 0.7 },
  // クイズに正解・不正解したとき
  quizCorrect: { sources: ['/audio/sfx-quiz-correct.ogg', '/audio/sfx-quiz-correct.m4a'], gain: 0.6 },
  quizWrong: { sources: ['/audio/sfx-quiz-wrong.ogg', '/audio/sfx-quiz-wrong.m4a'], gain: 1 },
  // 制限時間の残りが少ないときにループで鳴らすタイマー音（1.6 秒で 8 回刻む）
  timer: { sources: ['/audio/sfx-timer-tick.ogg', '/audio/sfx-timer-tick.m4a'], gain: 0.35 },
  // ボス撃破後に崩壊するとき
  bossCrumble: { sources: ['/audio/sfx-boss-crumble.mp3'], gain: 0.8 },
  // ボス出現の WARNING 演出中に鳴らす警報サイレン（演出の長さに合わせてループする）
  bossWarning: { sources: ['/audio/sfx-boss-warning.mp3'], gain: 0.7 },
} as const;
// 警報サイレンを WARNING 演出の終わりから消すまでのフェード時間（秒）
const BOSS_WARNING_FADE_SEC = 0.35;
// タイマー音を繰り返す長さ（m4a の末尾に付く余白をループに入れない）
const TIMER_LOOP_SEC = 1.6;
type SampleId = keyof typeof SAMPLES;

const sampleBuffers: Partial<Record<SampleId, AudioBuffer>> = {};
const sampleLoading: Partial<Record<SampleId, Promise<AudioBuffer | null>>> = {};
let sfxOggSupported: boolean | null = null;

function orderedSources(sources: readonly string[]): readonly string[] {
  if (sources.length <= 1) return sources;
  if (sfxOggSupported === null) {
    try {
      sfxOggSupported =
        typeof document === 'undefined' ||
        document.createElement('audio').canPlayType('audio/ogg; codecs="vorbis"') !== '';
    } catch {
      sfxOggSupported = true;
    }
  }
  if (sfxOggSupported) return sources;
  return [...sources.filter((s) => !s.endsWith('.ogg')), ...sources.filter((s) => s.endsWith('.ogg'))];
}

function loadSample(ctx: AudioContext, id: SampleId): Promise<AudioBuffer | null> {
  const loaded = sampleBuffers[id];
  if (loaded) return Promise.resolve(loaded);
  if (!sampleLoading[id]) {
    sampleLoading[id] = (async () => {
      for (const src of orderedSources(SAMPLES[id].sources)) {
        try {
          const res = await fetch(src);
          if (!res.ok) continue;
          const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
          sampleBuffers[id] = buffer;
          return buffer;
        } catch {
          // この形式を再生できないブラウザなら次の形式を試す
        }
      }
      delete sampleLoading[id];
      return null;
    })();
  }
  return sampleLoading[id]!;
}

/** バトル画面を開いたときに効果音を先に読み込んでおく（最初の攻撃で遅れないように） */
export function preloadBattleSfx() {
  const ctx = getCtx();
  if (!ctx) return;
  (Object.keys(SAMPLES) as SampleId[]).forEach((id) => loadSample(ctx, id).catch(() => {}));
}

/** 音声ファイルの効果音を鳴らす。読み込めなければ fallback（合成音）を鳴らす */
function playSample(id: SampleId, fallback: () => void) {
  const volume = getAudioVolumes().sfx / 100;
  if (volume <= 0) return;
  const ctx = getCtx();
  if (!ctx) return;
  const start = (buffer: AudioBuffer) => {
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = buffer;
    gain.gain.value = SAMPLES[id].gain * volume;
    source.connect(gain);
    gain.connect(ctx.destination);
    source.start();
  };
  const loaded = sampleBuffers[id];
  if (loaded) {
    start(loaded);
    return;
  }
  // まだ読み込めていなければ、読み込み次第鳴らす
  loadSample(ctx, id).then((buffer) => (buffer ? start(buffer) : fallback()));
}

export function playSfx(
  kind:
    | 'hit'
    | 'damage'
    | 'correct'
    | 'wrong'
    | 'quizCorrect'
    | 'quizWrong'
    | 'defeat'
    | 'bossCrumble'
    | 'stamp'
    | 'heal'
    | 'click'
    | 'bossWarning'
    | 'ranchPop'
    | 'floorSlide',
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
        playSample('slash', () => {
          playTone(220, 0.08, 'sawtooth', 0.13, 0);
          playTone(140, 0.16, 'square', 0.1, 0.04);
        });
        break;
      case 'damage':
        playSample('damage', () => {
          playTone(110, 0.12, 'square', 0.12, 0);
          playTone(80, 0.2, 'sawtooth', 0.1, 0.05);
        });
        break;
      case 'quizCorrect':
        playSample('quizCorrect', () => playSfx('correct'));
        break;
      case 'quizWrong':
        playSample('quizWrong', () => playSfx('wrong'));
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
      case 'bossCrumble':
        playSample('bossCrumble', () => {});
        break;
      case 'heal':
        playTone(587.33, 0.1, 'sine', 0.11, 0);
        playTone(739.99, 0.1, 'sine', 0.11, 0.09);
        playTone(880, 0.22, 'sine', 0.12, 0.18);
        break;
      case 'bossWarning':
        // 音声ファイルを読み込めないときの代わりの合成サイレン（3連）。通常は playBossWarningSiren を使う
        for (let i = 0; i < 3; i++) {
          const offset = i * 0.42;
          playSweepTone(330, 620, 0.28, 'sawtooth', 0.085, offset);
          playSweepTone(220, 440, 0.28, 'triangle', 0.09, offset);
        }
        break;
      case 'ranchPop':
        // 牧場キャラをクリックしたときの可愛い3連バブル音（ポコポコポコ）
        playSweepTone(320, 520, 0.065, 'sine', 0.13, 0);
        playSweepTone(420, 660, 0.065, 'sine', 0.13, 0.075);
        playSweepTone(520, 840, 0.085, 'sine', 0.13, 0.15);
        break;
      case 'floorSlide':
        // 雑魚→雑魚の階層移動：軽快な2段スライド音
        playSweepTone(280, 620, 0.14, 'triangle', 0.1, 0);
        playSweepTone(480, 780, 0.12, 'sine', 0.08, 0.08);
        break;
    }
  } catch {
    // ブラウザの自動再生制限時は黙殺
  }
}

/**
 * ボス出現の WARNING 演出に合わせて警報サイレンをループで鳴らし、
 * durationMs（演出の長さ）が過ぎたらすぐにフェードで消す。戻り値の関数で途中で止める。
 * 読み込めなければ合成のサイレンを鳴らす。
 */
export function playBossWarningSiren(enabled: boolean, durationMs: number): () => void {
  const volume = getAudioVolumes().sfx / 100;
  if (!enabled || volume <= 0) return () => {};
  const ctx = getCtx();
  if (!ctx) return () => {};
  // 読み込みが遅れても演出の終わりに合わせて消えるよう、フェードを始める時刻を先に決める
  const fadeStartAt = ctx.currentTime + durationMs / 1000;
  let stopped = false;
  let source: AudioBufferSourceNode | null = null;
  loadSample(ctx, 'bossWarning')
    .then((buffer) => {
      if (stopped) return;
      if (!buffer) {
        playSfx('bossWarning', enabled);
        return;
      }
      const now = ctx.currentTime;
      if (now >= fadeStartAt) return;
      source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = buffer;
      source.loop = true;
      const level = SAMPLES.bossWarning.gain * volume;
      gain.gain.setValueAtTime(level, now);
      gain.gain.setValueAtTime(level, fadeStartAt);
      gain.gain.linearRampToValueAtTime(0, fadeStartAt + BOSS_WARNING_FADE_SEC);
      source.connect(gain);
      gain.connect(ctx.destination);
      source.start(now);
      source.stop(fadeStartAt + BOSS_WARNING_FADE_SEC + 0.02);
    })
    .catch(() => {});
  return () => {
    stopped = true;
    try {
      source?.stop();
    } catch {
      // すでに止まっていれば何もしない
    }
    source = null;
  };
}

/**
 * 制限時間のタイマー音をループで鳴らし始める。戻り値の関数で止める。
 * 音OFF・効果音の大きさ 0 のときは何もしない。
 */
export function startTimerTick(enabled = true): () => void {
  const volume = getAudioVolumes().sfx / 100;
  if (!enabled || volume <= 0) return () => {};
  const ctx = getCtx();
  if (!ctx) return () => {};
  let stopped = false;
  let source: AudioBufferSourceNode | null = null;
  loadSample(ctx, 'timer')
    .then((buffer) => {
      if (stopped || !buffer) return;
      source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = buffer;
      source.loop = true;
      source.loopStart = 0;
      source.loopEnd = Math.min(TIMER_LOOP_SEC, buffer.duration);
      gain.gain.value = SAMPLES.timer.gain * volume;
      source.connect(gain);
      gain.connect(ctx.destination);
      source.start();
    })
    .catch(() => {});
  return () => {
    stopped = true;
    try {
      source?.stop();
    } catch {
      // すでに止まっていれば何もしない
    }
    source = null;
  };
}
