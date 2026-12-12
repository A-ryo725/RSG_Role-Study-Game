// BGM のループ位置（サンプル数）を秒に直す（純粋関数）
export function loopPointsToSeconds(
  loopStartSample: number,
  loopLengthSample: number,
  sampleRate: number,
): { loopStart: number; loopEnd: number } {
  return {
    loopStart: loopStartSample / sampleRate,
    loopEnd: (loopStartSample + loopLengthSample) / sampleRate,
  };
}
