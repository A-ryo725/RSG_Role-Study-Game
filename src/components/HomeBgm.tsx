'use client';

import { useEffect, useRef } from 'react';
import { loopPointsToSeconds } from '@/lib/bgmLoop';
import { useAudioVolumes } from '@/lib/audioSettings';

// Ogg を再生できない古い Safari 向けに、どの曲も AAC（m4a）も用意している

/** ループ再生する BGM の曲 */
interface BgmTrack {
  sources: string[];
  /** 曲に付いていたループ位置（単位はサンプル数）。ないときは曲全体を繰り返す */
  loop?: { startSample: number; lengthSample: number; sampleRate: number };
}

// 曲：「道なりに」 制作：音楽の卵（http://ontama-m.com/）
// 前奏のあと、ループ位置の区間を途切れずに繰り返す
const HOME_TRACK: BgmTrack = {
  sources: ['/audio/bgm-home-michinarini.ogg', '/audio/bgm-home-michinarini.m4a'],
  loop: { startSample: 1253805, lengthSample: 3072599, sampleRate: 44100 },
};

// 曲：「農場開拓するよ♪」（ボス牧場）。末尾の無音は切ってあるので曲全体をそのまま繰り返す
const RANCH_TRACK: BgmTrack = {
  sources: ['/audio/bgm-ranch-noujou.ogg', '/audio/bgm-ranch-noujou.m4a'],
};
// 曲：H/MIX GALLERY（HRTa / Hirokazu Akiyama）より（クイズバトル中）。末尾の無音は切ってあるので曲全体をそのまま繰り返す
const BATTLE_TRACK: BgmTrack = {
  sources: ['/audio/bgm-battle-quiz.ogg', '/audio/bgm-battle-quiz.m4a'],
};
// リザルト（結果発表）画面の BGM
const RESULT_TRACK: BgmTrack = {
  sources: ['/audio/bgm-result.mp3'],
};
// 設定の「BGMの大きさ」100 のときの音量（0〜1）。既定の 50 で 0.25 になる
export const HOME_BGM_MAX_GAIN = 0.5;
// 鳴らし始め・止めるときのフェード時間
const BGM_FADE_SEC = 0.6;

let sharedBgmCtx: AudioContext | null = null;
const decodedBgmCache = new Map<string, AudioBuffer>();
const loadingBgmCache = new Map<string, Promise<AudioBuffer | null>>();
let oggSupportCache: boolean | null = null;

function supportsOggVorbis(): boolean {
  if (oggSupportCache !== null) return oggSupportCache;
  if (typeof document === 'undefined') return true;
  try {
    const audio = document.createElement('audio');
    oggSupportCache = audio.canPlayType('audio/ogg; codecs="vorbis"') !== '';
  } catch {
    oggSupportCache = true;
  }
  return oggSupportCache;
}

/** ブラウザが再生できる形式を優先順に並べる（非対応の .ogg を無駄にDLしない） */
function prioritizeAudioSources(sources: string[]): string[] {
  if (sources.length <= 1 || supportsOggVorbis()) return sources;
  const nonOgg = sources.filter((s) => !s.endsWith('.ogg'));
  const ogg = sources.filter((s) => s.endsWith('.ogg'));
  return [...nonOgg, ...ogg];
}

function getSharedBgmContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!sharedBgmCtx || sharedBgmCtx.state === 'closed') {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    sharedBgmCtx = new AudioCtx();
  }
  return sharedBgmCtx;
}

async function loadBuffer(ctx: AudioContext, sources: string[]): Promise<AudioBuffer | null> {
  const key = sources.join('|');
  const cached = decodedBgmCache.get(key);
  if (cached) return cached;
  const inflight = loadingBgmCache.get(key);
  if (inflight) return inflight;

  const task = (async () => {
    for (const src of prioritizeAudioSources(sources)) {
      try {
        const res = await fetch(src);
        if (!res.ok) continue;
        const buffer = await ctx.decodeAudioData(await res.arrayBuffer());
        decodedBgmCache.set(key, buffer);
        return buffer;
      } catch {
        // この形式を再生できないブラウザなら次の形式を試す
      }
    }
    return null;
  })();

  loadingBgmCache.set(key, task);
  try {
    return await task;
  } finally {
    loadingBgmCache.delete(key);
  }
}

/** ホーム画面（とレイド出撃準備画面）の BGM */
export function HomeBgm({ enabled }: { enabled: boolean }) {
  return <LoopBgm track={HOME_TRACK} enabled={enabled} />;
}

/** ボス牧場の BGM */
export function RanchBgm({ enabled }: { enabled: boolean }) {
  return <LoopBgm track={RANCH_TRACK} enabled={enabled} />;
}

// 解説を表示している間は、文章を読みやすいように BGM をこの割合まで小さくする
export const BATTLE_BGM_REVEAL_SCALE = 0.35;

/** クイズバトル中の BGM（リザルト画面では止める）。解説表示中（quiet）は音量を下げる */
export function BattleBgm({ enabled, quiet = false }: { enabled: boolean; quiet?: boolean }) {
  return (
    <LoopBgm
      track={BATTLE_TRACK}
      enabled={enabled}
      volumeScale={quiet ? BATTLE_BGM_REVEAL_SCALE : 1}
    />
  );
}

/** リザルト（結果発表）画面の BGM */
export function ResultBgm({ enabled }: { enabled: boolean }) {
  return <LoopBgm track={RESULT_TRACK} enabled={enabled} />;
}

function calcLoopPosition(
  elapsedSec: number,
  duration: number,
  loop?: BgmTrack['loop']
): number {
  if (duration <= 0) return 0;
  if (!loop) return elapsedSec % duration;
  const { loopStart, loopEnd } = loopPointsToSeconds(
    loop.startSample,
    loop.lengthSample,
    loop.sampleRate
  );
  const clampedEnd = Math.min(loopEnd, duration);
  if (elapsedSec < clampedEnd || clampedEnd <= loopStart) {
    return elapsedSec % duration;
  }
  return loopStart + ((elapsedSec - loopStart) % (clampedEnd - loopStart));
}

/**
 * BGM をループ再生する。置かれている間だけ鳴らす。
 * ブラウザは操作前の自動再生を止めることがあるので、そのときは最初のクリック・キー操作で鳴らし始める。
 * 音OFF（enabled=false）のときは鳴らさない。
 */
function LoopBgm({
  track,
  enabled,
  volumeScale = 1,
}: {
  track: BgmTrack;
  enabled: boolean;
  /** 設定の音量に掛ける割合（場面に合わせて一時的に小さくする） */
  volumeScale?: number;
}) {
  const gainRef = useRef<GainNode | null>(null);
  const bufferRef = useRef<AudioBuffer | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const startedAtCtxTimeRef = useRef<number>(0);
  const pausedOffsetRef = useRef<number>(0);
  const stopTimerRef = useRef<number | null>(null);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  // 1度でも enabled=true になったトラックだけ読み込む（音OFF時や非対象画面での無駄なDLを防ぐ）
  const shouldLoadRef = useRef(enabled);
  if (enabled) shouldLoadRef.current = true;
  const shouldLoad = shouldLoadRef.current;

  const { bgm } = useAudioVolumes();
  const targetGain = HOME_BGM_MAX_GAIN * (bgm / 100) * volumeScale;
  const targetGainRef = useRef(targetGain);
  targetGainRef.current = targetGain;

  const startSource = (ctx: AudioContext, gain: GainNode, buffer: AudioBuffer) => {
    if (sourceRef.current) return;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    if (track.loop) {
      const { loopStart, loopEnd } = loopPointsToSeconds(
        track.loop.startSample,
        track.loop.lengthSample,
        track.loop.sampleRate
      );
      source.loopStart = loopStart;
      source.loopEnd = Math.min(loopEnd, buffer.duration);
    }
    source.connect(gain);
    const offset = calcLoopPosition(pausedOffsetRef.current, buffer.duration, track.loop);
    source.start(0, offset);
    startedAtCtxTimeRef.current = ctx.currentTime - offset;
    sourceRef.current = source;
  };

  const stopSource = (ctx: AudioContext) => {
    const source = sourceRef.current;
    if (!source) return;
    const buffer = bufferRef.current;
    if (buffer) {
      const elapsed = Math.max(0, ctx.currentTime - startedAtCtxTimeRef.current);
      pausedOffsetRef.current = calcLoopPosition(elapsed, buffer.duration, track.loop);
    }
    try {
      source.stop();
    } catch {
      // まだ再生前なら何もしない
    }
    source.disconnect();
    sourceRef.current = null;
  };

  // 読み込み・再生・後片付け（画面を離れたら止める）
  useEffect(() => {
    if (!shouldLoad) return;
    const ctx = getSharedBgmContext();
    if (!ctx) return;

    let disposed = false;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(ctx.destination);
    gainRef.current = gain;

    const unlock = () => {
      if (disposed || !enabledRef.current) return;
      ctx.resume().catch(() => {});
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);

    loadBuffer(ctx, track.sources).then((buffer) => {
      if (disposed || !buffer) return;
      bufferRef.current = buffer;
      if (enabledRef.current) {
        startSource(ctx, gain, buffer);
        const now = ctx.currentTime;
        gain.gain.cancelScheduledValues(now);
        gain.gain.setValueAtTime(gain.gain.value, now);
        gain.gain.linearRampToValueAtTime(targetGainRef.current, now + BGM_FADE_SEC);
        ctx.resume().catch(() => {});
      }
    });

    return () => {
      disposed = true;
      if (stopTimerRef.current !== null) {
        window.clearTimeout(stopTimerRef.current);
        stopTimerRef.current = null;
      }
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      stopSource(ctx);
      gain.disconnect();
      gainRef.current = null;
      bufferRef.current = null;
      pausedOffsetRef.current = 0;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [track, shouldLoad]);

  // 音ON/OFF の切り替え・BGM の大きさの変更
  useEffect(() => {
    const ctx = sharedBgmCtx;
    const gain = gainRef.current;
    if (!ctx || !gain || ctx.state === 'closed') return;
    if (stopTimerRef.current !== null) {
      window.clearTimeout(stopTimerRef.current);
      stopTimerRef.current = null;
    }
    const now = ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    if (enabled) {
      if (bufferRef.current && !sourceRef.current) {
        startSource(ctx, gain, bufferRef.current);
      }
      ctx.resume().catch(() => {});
      gain.gain.linearRampToValueAtTime(targetGain, now + BGM_FADE_SEC);
    } else {
      gain.gain.linearRampToValueAtTime(0, now + BGM_FADE_SEC);
      stopTimerRef.current = window.setTimeout(() => {
        stopTimerRef.current = null;
        if (!enabledRef.current && sharedBgmCtx && sharedBgmCtx.state !== 'closed') {
          stopSource(sharedBgmCtx);
        }
      }, BGM_FADE_SEC * 1000);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, targetGain]);

  return null;
}
