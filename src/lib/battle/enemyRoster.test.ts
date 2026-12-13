import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  REGISTERED_BOSS_STYLES,
  REGISTERED_MOBS,
  deriveLectureTitleFromFileNames,
  pickRaidRoster,
  resolveMobForFloor,
} from './enemyRoster.ts';

const registeredMobIds = new Set(REGISTERED_MOBS.map((m) => m.id));
const registeredBossSet = new Set(REGISTERED_BOSS_STYLES);

test('pickRaidRoster selects 1 registered boss and 2 distinct registered mobs', () => {
  const roster = pickRaidRoster({ seed: 'sample-room-1' });
  assert.equal(registeredBossSet.has(roster.bossStyle), true);
  assert.equal(roster.mobs.length, 2);
  assert.notEqual(roster.mobs[0].id, roster.mobs[1].id);
  assert.equal(registeredMobIds.has(roster.mobs[0].id), true);
  assert.equal(registeredMobIds.has(roster.mobs[1].id), true);
});

test('pickRaidRoster is deterministic for the same seed', () => {
  const first = pickRaidRoster({ seed: 'online-room-abc123' });
  const second = pickRaidRoster({ seed: 'online-room-abc123' });
  assert.deepEqual(first, second);
});

test('pickRaidRoster produces variety across different seeds', () => {
  const bosses = new Set<string>();
  const mobPairs = new Set<string>();
  for (let i = 0; i < 40; i++) {
    const roster = pickRaidRoster({ seed: `seed-room-${i}` });
    bosses.add(roster.bossStyle);
    mobPairs.add(roster.mobs.map((m) => m.id).join(','));
  }
  assert.equal(bosses.size >= 3, true);
  assert.equal(mobPairs.size >= 4, true);
});

test('pickRaidRoster respects overrideBossStyle', () => {
  const roster = pickRaidRoster({ seed: 'fixed-seed', overrideBossStyle: 'ghost' });
  assert.equal(roster.bossStyle, 'ghost');
  assert.equal(roster.mobs.length, 2);
});

test('resolveMobForFloor picks floor 1 / 2 mobs and falls back when empty', () => {
  const mobs = [REGISTERED_MOBS[1], REGISTERED_MOBS[3]];
  assert.equal(resolveMobForFloor(mobs, 1, REGISTERED_MOBS[0]).id, REGISTERED_MOBS[1].id);
  assert.equal(resolveMobForFloor(mobs, 2, REGISTERED_MOBS[0]).id, REGISTERED_MOBS[3].id);

  const fallback = resolveMobForFloor(undefined, 1, {
    name: '既定スライム',
    style: 'dragon',
    color: '#ef4444',
    accentColor: '#facc15',
  });
  assert.equal(fallback.id, 'mob-fallback');
  assert.equal(fallback.name, '既定スライム');
});

test('deriveLectureTitleFromFileNames cleans extensions and punctuation or returns fallback', () => {
  assert.equal(
    deriveLectureTitleFromFileNames(['database_lecture-05.pdf', 'other.pptx']),
    'database lecture 05'
  );
  assert.equal(deriveLectureTitleFromFileNames(['slide_note.PNG']), 'slide note');
  assert.equal(deriveLectureTitleFromFileNames(['.pdf', '   ']), '講義レイド');
  assert.equal(deriveLectureTitleFromFileNames([]), '講義レイド');
});
