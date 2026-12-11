import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { QuizQuestion } from '../../types/index.ts';
import { pickNextQuestion, updateMissedQueue } from './questionQueue.ts';

function q(id: string, stage: 'mob' | 'boss'): QuizQuestion {
  return {
    id,
    pageNumber: 1,
    prompt: id,
    choices: ['a', 'b', 'c', 'd'],
    correctIndex: 0,
    shortHint: '',
    evidence: '',
    stage,
  };
}

const pool = [q('q1', 'mob'), q('q2', 'mob'), q('q3', 'boss'), q('q4', 'boss'), q('q5', 'mob')];

test('unasked boss question when wantStage is boss', () => {
  const r = pickNextQuestion({ pool, askedIds: new Set(['q1', 'q3']), missedQueue: [], wantStage: 'boss', turn: 0 });
  assert.equal(r.question.id, 'q4');
  assert.equal(r.fromMissed, false);
});

test('falls back to unasked mob when no boss left', () => {
  const r = pickNextQuestion({ pool, askedIds: new Set(['q3', 'q4']), missedQueue: [], wantStage: 'boss', turn: 0 });
  assert.equal(r.question.id, 'q1');
  assert.equal(r.fromMissed, false);
});

test('all asked: re-ask first missed', () => {
  const r = pickNextQuestion({
    pool,
    askedIds: new Set(pool.map((p) => p.id)),
    missedQueue: ['q2', 'q5'],
    wantStage: 'mob',
    turn: 0,
  });
  assert.equal(r.question.id, 'q2');
  assert.equal(r.fromMissed, true);
});

test('all asked, missed empty → cycles pool', () => {
  const p = [q('a', 'mob'), q('b', 'mob'), q('c', 'boss')];
  const r = pickNextQuestion({ pool: p, askedIds: new Set(['a', 'b', 'c']), missedQueue: [], wantStage: 'mob', turn: 4 });
  assert.equal(r.question.id, 'b');
  assert.equal(r.fromMissed, false);
});

test('updateMissedQueue moves re-missed to the end', () => {
  assert.deepEqual(updateMissedQueue(['q2', 'q5'], 'q2', { missed: true, fromMissed: true }), ['q5', 'q2']);
});

test('updateMissedQueue removes when solved', () => {
  assert.deepEqual(updateMissedQueue(['q2'], 'q2', { missed: false, fromMissed: true }), []);
});

test('updateMissedQueue does not duplicate', () => {
  assert.deepEqual(updateMissedQueue(['q2'], 'q2', { missed: true, fromMissed: false }), ['q2']);
});

test('updateMissedQueue does not mutate input', () => {
  const input = ['q2'];
  updateMissedQueue(input, 'q3', { missed: true, fromMissed: false });
  assert.deepEqual(input, ['q2']);
});

test('updateMissedQueue removes by id when not at head (solved)', () => {
  assert.deepEqual(updateMissedQueue(['stale', 'q2'], 'q2', { missed: false, fromMissed: true }), ['stale']);
});

test('updateMissedQueue moves by id to end when not at head (missed again)', () => {
  assert.deepEqual(updateMissedQueue(['stale', 'q2'], 'q2', { missed: true, fromMissed: true }), ['stale', 'q2']);
});
