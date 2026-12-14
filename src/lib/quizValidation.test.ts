import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { QuizQuestion } from '../types/index.ts';
import {
  dedupeQuizQuestions,
  expectedChoiceCount,
  isValidAnswerFormat,
  isValidDifficulty,
  isValidQuizQuestionShape,
  isValidTimeLimitSec,
  normalizeQuizPrompt,
  validateQuizBatch,
} from './quizValidation.ts';

const makeQuestion = (overrides: Partial<QuizQuestion> = {}): QuizQuestion => ({
  id: 'q1',
  pageNumber: 1,
  prompt: 'テスト問題',
  choices: ['A', 'B', 'C', 'D'],
  correctIndex: 0,
  shortHint: 'ヒント',
  evidence: '解説',
  stage: 'mob',
  ...overrides,
});

test('難易度・形式・制限時間の型ガードと選択肢数', () => {
  assert.equal(isValidDifficulty('easy'), true);
  assert.equal(isValidDifficulty('normal'), true);
  assert.equal(isValidDifficulty('hard'), true);
  assert.equal(isValidDifficulty('extreme'), false);

  assert.equal(isValidAnswerFormat('4choice'), true);
  assert.equal(isValidAnswerFormat('ox'), true);
  assert.equal(isValidAnswerFormat('input'), false);

  assert.equal(isValidTimeLimitSec(10), true);
  assert.equal(isValidTimeLimitSec(15), true);
  assert.equal(isValidTimeLimitSec(20), true);
  assert.equal(isValidTimeLimitSec(30), false);
  assert.equal(isValidTimeLimitSec('15'), false);

  assert.equal(expectedChoiceCount('4choice'), 4);
  assert.equal(expectedChoiceCount('ox'), 2);
});

test('normalizeQuizPrompt は空白差と大小文字を吸収する', () => {
  assert.equal(normalizeQuizPrompt('  TCP と UDP の違い '), normalizeQuizPrompt('tcpとudpの違い'));
  assert.equal(normalizeQuizPrompt('A　B\nC'), 'abc');
});

test('isValidQuizQuestionShape は構造・選択肢数・正解範囲・段階を検証する', () => {
  assert.equal(isValidQuizQuestionShape(makeQuestion(), { stage: 'mob', choiceCount: 4 }), true);
  assert.equal(isValidQuizQuestionShape(makeQuestion({ prompt: '   ' })), false);
  assert.equal(isValidQuizQuestionShape(makeQuestion({ choices: ['A', 'B', 'C'] })), false);
  assert.equal(isValidQuizQuestionShape(makeQuestion({ choices: ['A', ''] }), { choiceCount: 2 }), false);
  assert.equal(isValidQuizQuestionShape(makeQuestion({ correctIndex: 4 })), false);
  assert.equal(isValidQuizQuestionShape(makeQuestion({ correctIndex: -1 })), false);
  assert.equal(isValidQuizQuestionShape(makeQuestion({ stage: 'boss' }), { stage: 'mob' }), false);
});

test('dedupeQuizQuestions は既存問題文とバッチ内重複を正規化キーで除去する', () => {
  const qs = [
    makeQuestion({ prompt: 'TCP とは？' }),
    makeQuestion({ prompt: 'tcpとは？' }),
    makeQuestion({ prompt: 'UDP とは？' }),
  ];
  const unique = dedupeQuizQuestions(qs, ['  UDPとは？ ']);
  assert.deepEqual(unique.map((q) => q.prompt), ['TCP とは？']);
});

test('validateQuizBatch は形式・重複・件数をまとめて検証する', () => {
  const q1 = makeQuestion({ prompt: '問1', stage: 'boss' });
  const q2 = makeQuestion({ prompt: '問2', stage: 'boss' });

  const ok = validateQuizBatch([q1, q2], { expectedCount: 2, stage: 'boss', format: '4choice' });
  assert.equal(ok.ok, true);
  assert.equal(ok.questions.length, 2);

  const wrongStage = validateQuizBatch([makeQuestion({ prompt: '問1', stage: 'mob' })], {
    expectedCount: 1,
    stage: 'boss',
  });
  assert.equal(wrongStage.ok, false);
  if (!wrongStage.ok) assert.equal(wrongStage.reason, 'format');

  const wrongFormat = validateQuizBatch([q1], {
    expectedCount: 1,
    stage: 'boss',
    format: 'ox',
  });
  assert.equal(wrongFormat.ok, false);
  if (!wrongFormat.ok) assert.equal(wrongFormat.reason, 'format');

  const shortAfterDedupe = validateQuizBatch(
    [q1, makeQuestion({ prompt: ' 問1 ', stage: 'boss' })],
    { expectedCount: 2, stage: 'boss', format: '4choice' },
  );
  assert.equal(shortAfterDedupe.ok, false);
  if (!shortAfterDedupe.ok) {
    assert.equal(shortAfterDedupe.reason, 'count');
    assert.equal(shortAfterDedupe.questions.length, 1);
  }
});
