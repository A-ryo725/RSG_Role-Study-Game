'use client';

import { useEffect, useRef } from 'react';
import { loopPointsToSeconds } from '@/lib/bgmLoop';
import { useAudioVolumes } from '@/lib/audioSettings';

// 曲：「道なりに」 制作：音楽の卵（http://ontama-m.com/）
// Ogg を再生できない古い Safari 向けに AAC（m4a）も用意している
const BGM_SOURCES = ['/audio/bgm-home-michinarini.ogg', '/audio/bgm-home-michinarini.m4a'];
// 曲に付いていたループ位置（単位はサンプル数・44100Hz）。前奏のあと、この区間を途切れずに繰り返す
const LOOP_START_SAMPLE = 1253805;
const LOOP_LENGTH_SAMPLE = 3072599;
const LOOP_SAMPLE_RATE = 44100;
// 設定の「BGMの大きさ」100 のときの音量（0〜1）。既定の 50 で 0.35 になる
export const HOME_BGM_MAX_GAIN = 0.7;
// 鳴らし始め・止めるときのフェード時間
const BGM_FADE_SEC = 0.6;

async function loadBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
  for (const src of BGM_SOURCES) {
    try {
      const res = await fetch(src);
      if (!res.ok) continue;
      return await ctx.decodeAudioData(await res.arrayBuffer());
    } catch {
      // この形式を再生できないブラウザなら次の形式を試す
    }
  }
  return null;
}

/**
 * ホーム画面の BGM。画面にいる間だけループ再生する。
 * ブラウザは操作前の自動再生を止めることがあるので、そのときは最初のクリック・キー操作で鳴らし始める。
 * 音OFF（soundEnabled=false）のときは鳴らさない。
 */
export function HomeBgm({ enabled }: { enabled: boolean }) {
  const ctxRef = useRef<AudioContext | null>(null);
  const gainRef = useRef<GainNode | null>(null);
  const enabledRef = useRef(enabled);
  enabledRef.current = enabled;
  const { bgm } = useAudioVolumes();
  const targetGain = HOME_BGM_MAX_GAIN * (bgm / 100);
  const targetGainRef = useRef(targetGain);
  targetGainRef.current = targetGain;

  // 読み込み・再生・後片付け（画面を離れたら止める）
  useEffect(() => {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    let disposed = false;
    const ctx = new AudioCtx();
    const gain = ctx.createGain();
    gain.gain.value = 0;
    gain.connect(ctx.destination);
    ctxRef.current = ctx;
    gainRef.current = gain;
    let source: AudioBufferSourceNode | null = null;

    const fadeTo = (value: number) => {
      const now = ctx.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(value, now + BGM_FADE_SEC);
    };

    const unlock = () => {
      if (disposed || !enabledRef.current) return;
      ctx.resume().catch(() => {});
    };
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);

    loadBuffer(ctx).then((buffer) => {
      if (disposed || !buffer) return;
      const { loopStart, loopEnd } = loopPointsToSeconds(LOOP_START_SAMPLE, LOOP_LENGTH_SAMPLE, LOOP_SAMPLE_RATE);
      source = ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;
      source.loopStart = loopStart;
      source.loopEnd = Math.min(loopEnd, buffer.duration);
      source.connect(gain);
      source.start();
      if (enabledRef.current) {
        fadeTo(targetGainRef.current);
        ctx.resume().catch(() => {});
      } else {
        ctx.suspend().catch(() => {});
      }
    });

    return () => {
      disposed = true;
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
      try {
        source?.stop();
      } catch {
        // まだ再生前なら何もしない
      }
      ctx.close().catch(() => {});
      ctxRef.current = null;
      gainRef.current = null;
    };
  }, []);

  // 音ON/OFF の切り替え・BGM の大きさの変更
  useEffect(() => {
    const ctx = ctxRef.current;
    const gain = gainRef.current;
    if (!ctx || !gain || ctx.state === 'closed') return;
    const now = ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(gain.gain.value, now);
    if (enabled) {
      ctx.resume().catch(() => {});
      gain.gain.linearRampToValueAtTime(targetGain, now + BGM_FADE_SEC);
    } else {
      gain.gain.linearRampToValueAtTime(0, now + BGM_FADE_SEC);
      window.setTimeout(() => {
        if (!enabledRef.current && ctx.state === 'running') ctx.suspend().catch(() => {});
      }, BGM_FADE_SEC * 1000);
    }
  }, [enabled, targetGain]);

  return null;
}
