import 'server-only';
import { createHash } from 'node:crypto';
import type { RanchMonster, QuizQuestion } from '@/types';
import { buildRaidRosterFromSeed } from '@/data/mockData';
import { BOSS_THEMES } from '../bossAssets';

// 同じ講義・同じ種類のボスの再討伐は同じ仲間へ集約。種類が違えば別の仲間にして図鑑に残す。
// タイトルを文書パスへ直接入れない。
export function onlineMonsterId(lectureTitle: string, roomId: string) {
  const { boss } = buildRaidRosterFromSeed(roomId, undefined, lectureTitle);
  return createHash('sha256').update(`${lectureTitle}\n${boss.style}`).digest('hex');
}

export function buildOnlineMonster(lectureTitle: string, questions: QuizQuestion[], reviewIds: string[], previous?: RanchMonster, roomId?: string): RanchMonster {
  const { boss } = buildRaidRosterFromSeed(roomId || lectureTitle, undefined, lectureTitle);
  const id = `online-${onlineMonsterId(lectureTitle, roomId || lectureTitle)}`;
  // 個人の誤答を優先し、出題済みだけを呼び出し側から渡す。未出題の正解は配信しない。
  const reviews = [...new Set(reviewIds)].map(qid => questions.find(q => q.id === qid)).filter((q): q is QuizQuestion => !!q).slice(0, 3);
  return { id, name: BOSS_THEMES[boss.style].chibiName, title: `元・${boss.name}`, lectureTitle,
    style: boss.style, color: boss.color, accentColor: boss.accentColor,
    state: 'happy', daysNeglected: 0, defeatCount: (previous?.defeatCount ?? 0) + 1,
    leitnerBox: previous?.leitnerBox ?? 2, keyPoints: boss.keyPoints,
    ranchWords: reviews.map(q => ({ word: `p.${q.pageNumber}`, line: q.shortHint })),
    weakQuestions: reviews.map(q => ({ questionId: q.id, monsterId: id, prompt: q.prompt,
      choices: q.choices, correctIndex: q.correctIndex, evidence: q.evidence, pageNumber: q.pageNumber, leitnerBox: 1 })),
  };
}
