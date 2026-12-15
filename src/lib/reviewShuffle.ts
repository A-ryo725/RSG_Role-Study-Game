import type { ReviewItem } from '../types/index.ts';

export function createSeededShuffleRng(seed: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  let state = h >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function shuffleReviewItem(
  item: ReviewItem,
  rng: () => number = Math.random,
): ReviewItem {
  const n = item.choices.length;
  if (n <= 1) {
    return {
      ...item,
      choices: [...item.choices],
    };
  }

  const indices = Array.from({ length: n }, (_, i) => i);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [indices[i], indices[j]] = [indices[j], indices[i]];
  }

  const nextChoices = indices.map((origIdx) => item.choices[origIdx]);
  const nextCorrectIndex =
    item.correctIndex >= 0 && item.correctIndex < n
      ? indices.indexOf(item.correctIndex)
      : item.correctIndex;

  return {
    ...item,
    choices: nextChoices,
    correctIndex: nextCorrectIndex,
  };
}

export function shuffleReviewItems(
  items: readonly ReviewItem[],
  seed?: string,
): ReviewItem[] {
  return items.map((item, index) => {
    const rng =
      seed !== undefined
        ? createSeededShuffleRng(`${seed}:${item.questionId}:${index}`)
        : Math.random;
    return shuffleReviewItem(item, rng);
  });
}
