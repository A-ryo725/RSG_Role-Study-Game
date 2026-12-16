import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { RanchMonster } from '../types/index.ts';
import {
  filterRanchMonsters,
  mergeOnlineRanchMonsters,
  selectPastureMonsters,
  withoutLegacyInitialMonsters,
} from './ranchMerge.ts';

function makeMonster(overrides: Partial<RanchMonster> = {}): RanchMonster {
  return {
    id: 'mon-1',
    name: 'せいきたん',
    title: '元・第三正規化ドラゴン',
    lectureTitle: 'データベース論',
    style: 'dragon',
    color: '#dc2626',
    accentColor: '#facc15',
    state: 'walk',
    daysNeglected: 0,
    defeatCount: 1,
    keyPoints: ['要点1'],
    weakQuestions: [
      {
        questionId: 'q1',
        monsterId: 'mon-1',
        prompt: '問題1',
        choices: ['A', 'B', 'C', 'D'],
        correctIndex: 0,
        evidence: '根拠1',
        pageNumber: 1,
        leitnerBox: 1,
      },
    ],
    leitnerBox: 2,
    ranchWords: [{ word: '3NF', line: '推移的関数従属を排除' }],
    ...overrides,
  };
}

test('新規のオンライン仲間は先頭に追加され、既存のソロ仲間も維持される', () => {
  const local = [makeMonster({ id: 'solo-1', name: 'ソロ仲間' })];
  const online = [makeMonster({ id: 'online-abc', name: 'あるごくん', style: 'golem' })];

  const merged = mergeOnlineRanchMonsters(local, online);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].id, 'online-abc');
  assert.equal(merged[1].id, 'solo-1');
});

test('同じid・同じdefeatCountの再同期ではローカルの育成状態を上書きせず同じ参照を返す', () => {
  const local = [
    makeMonster({
      id: 'online-abc',
      state: 'rampage',
      daysNeglected: 3,
      leitnerBox: 4,
      defeatCount: 2,
    }),
  ];
  const online = [
    makeMonster({
      id: 'online-abc',
      state: 'happy',
      daysNeglected: 0,
      leitnerBox: 2,
      defeatCount: 2,
    }),
  ];

  const merged = mergeOnlineRanchMonsters(local, online);
  assert.equal(merged, local);
  assert.equal(merged[0].state, 'rampage');
  assert.equal(merged[0].daysNeglected, 3);
  assert.equal(merged[0].leitnerBox, 4);
});

test('online.defeatCountが増えたときは討伐数・状態・復習カードを更新しつつleitnerBoxとfavoriteを維持する', () => {
  const local = [
    makeMonster({
      id: 'online-abc',
      state: 'walk',
      daysNeglected: 2,
      leitnerBox: 5,
      defeatCount: 1,
      favorite: true,
    }),
  ];
  const online = [
    makeMonster({
      id: 'online-abc',
      defeatCount: 3,
      weakQuestions: [
        {
          questionId: 'q-new',
          monsterId: 'online-abc',
          prompt: '新しい問題',
          choices: ['X', 'Y'],
          correctIndex: 0,
          evidence: '新しい根拠',
          pageNumber: 9,
          leitnerBox: 1,
        },
      ],
    }),
  ];

  const merged = mergeOnlineRanchMonsters(local, online);
  assert.notEqual(merged, local);
  assert.equal(merged[0].defeatCount, 3);
  assert.equal(merged[0].state, 'happy');
  assert.equal(merged[0].daysNeglected, 0);
  assert.equal(merged[0].leitnerBox, 5);
  assert.equal(merged[0].favorite, true);
  assert.equal(merged[0].weakQuestions[0].questionId, 'q-new');
});

test('dismissedIdsに含まれるオンライン仲間は再同期で復活しない', () => {
  const local = [makeMonster({ id: 'solo-1' })];
  const online = [
    makeMonster({ id: 'online-dismissed', name: '手放した仲間' }),
    makeMonster({ id: 'online-keep', name: '残す仲間' }),
  ];

  const merged = mergeOnlineRanchMonsters(local, online, new Set(['online-dismissed']));
  assert.deepEqual(
    merged.map((m) => m.id),
    ['online-keep', 'solo-1'],
  );
});

test('filterRanchMonsters はキーワード検索とお気に入りのみ絞込みに対応する', () => {
  const list = [
    makeMonster({
      id: 'm1',
      name: 'せいきたん',
      lectureTitle: 'データベース基礎',
      favorite: true,
    }),
    makeMonster({
      id: 'm2',
      name: 'あるごくん',
      lectureTitle: 'アルゴリズムと計算量',
      ranchWords: [{ word: 'クイックソート', line: '平均O(N log N)' }],
      favorite: false,
    }),
    makeMonster({
      id: 'm3',
      name: 'わりこみん',
      lectureTitle: '組込みシステム',
      keyPoints: ['volatile修飾子が必須'],
      favorite: true,
    }),
  ];

  assert.deepEqual(
    filterRanchMonsters(list, { query: 'クイック' }).map((m) => m.id),
    ['m2'],
  );
  assert.deepEqual(
    filterRanchMonsters(list, { query: 'volatile' }).map((m) => m.id),
    ['m3'],
  );
  assert.deepEqual(
    filterRanchMonsters(list, { favoritesOnly: true }).map((m) => m.id),
    ['m1', 'm3'],
  );
  assert.deepEqual(
    filterRanchMonsters(list, { query: 'データベース', favoritesOnly: true }).map((m) => m.id),
    ['m1'],
  );
});

test('selectPastureMonsters は6体以上いても選択中＋お気に入り優先で最大5体を選ぶ', () => {
  const list = [
    makeMonster({ id: 'm1', favorite: false }),
    makeMonster({ id: 'm2', favorite: false }),
    makeMonster({ id: 'm3', favorite: true }),
    makeMonster({ id: 'm4', favorite: false }),
    makeMonster({ id: 'm5', favorite: false }),
    makeMonster({ id: 'm6', favorite: true }),
    makeMonster({ id: 'm7', favorite: false }),
  ];

  const picked = selectPastureMonsters(list, { selectedId: 'm7', maxCount: 5 });
  assert.equal(picked.length, 5);
  assert.deepEqual(
    picked.map((m) => m.id),
    ['m7', 'm3', 'm6', 'm1', 'm2'],
  );

  const favOnly = selectPastureMonsters(list, {
    selectedId: 'm7',
    favoritesOnly: true,
    maxCount: 5,
  });
  assert.deepEqual(
    favOnly.map((m) => m.id),
    ['m3', 'm6'],
  );
});

test('旧初期ボス2体（mon-dragon-1 / mon-ghost-1）はオンライン同期でも保存データでも除外される', () => {
  const online = [
    makeMonster({ id: 'mon-dragon-1' }),
    makeMonster({ id: 'mon-ghost-1' }),
    makeMonster({ id: 'online-new' }),
  ];
  assert.deepEqual(mergeOnlineRanchMonsters([], online).map((m) => m.id), ['online-new']);
  assert.deepEqual(withoutLegacyInitialMonsters(online).map((m) => m.id), ['online-new']);
});
