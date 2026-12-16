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
  referencesMaterial,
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

test('referencesMaterial: 資料を見ないと解けない問題文を検出する', () => {
  const ng = [
    'スライドp4に書いてある式は何か',
    'スライド p.4 に示された式はどれか',
    '資料の3ページ目で説明されているアルゴリズムはどれか',
    '講義資料で紹介された例として正しいものはどれか',
    'スライドに書かれている定義はどれか',
    '上の図が表しているデータ構造はどれか',
    'この表から読み取れることとして正しいものはどれか',
    '図3に示された回路の出力はどれか',
    '上記のコードの実行結果はどれか',
    '本講義で扱った例はどれか',
    'P.12 の式の意味として正しいものはどれか',
    '【〇×】資料では、TCPは信頼性のある通信であると説明されている。',
    'pp.3-5 の内容として正しいものはどれか',
    'page 4 の式はどれか',
    'スライド4の式はどれか',
    'スライド番号4に示された式はどれか',
    '4P目の式はどれか',
    '4ｐの式はどれか',
    '第3回の講義で扱った式はどれか',
    '4番目のスライドに書かれた式はどれか',
    '四番目のスライドの内容はどれか',
    '2つ目の図が表すものはどれか',
    '3個目の例として正しいものはどれか',
    'スライド四で紹介された用語はどれか',
    '三ページ目の式はどれか',
    '最初のスライドで述べられた目的はどれか',
    '最後のページにある式はどれか',
  ];
  for (const prompt of ng) {
    assert.equal(referencesMaterial(prompt), true, prompt);
  }
});

test('referencesMaterial: 内容だけで解ける問題文は除外しない', () => {
  const ok = [
    '二分探索の平均計算量はどれか',
    'ER図で「実体」を表すものはどれか',
    'フローチャートで判断を表す記号の形はどれか',
    '【〇×】TCPはコネクション型のプロトコルである。',
    '相関係数 r の値の範囲として正しいものはどれか',
    '表計算ソフトで行と列が交わる1マスを何と呼ぶか',
    'ページング方式の説明として正しいものはどれか',
    '第3回十字軍の目的として正しいものはどれか',
    'HTTPのステータスコード404の意味はどれか',
    'IPv4アドレスのビット数はどれか',
    'MP3の圧縮方式として正しいものはどれか',
    'P2P方式の特徴として正しいものはどれか',
    'PHPで変数の先頭に付ける記号はどれか',
    '配列の2番目の要素を取り出す式はどれか',
    '第一正規形の条件として正しいものはどれか',
    '最初に実行される関数はどれか',
    '十進数の10を二進数で表したものはどれか',
  ];
  for (const prompt of ok) {
    assert.equal(referencesMaterial(prompt), false, prompt);
  }
});
