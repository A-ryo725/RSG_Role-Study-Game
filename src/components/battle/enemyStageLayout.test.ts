import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  computeEnemyStageLayout,
  estimateTextEm,
  type EnemyStageLayoutInput,
} from './enemyStageLayout.ts';
import {
  BATTLE_CAMERA,
  ENEMY_EXTENTS_3D,
  enemyStageFrame3D,
} from '../three/battleCamera.ts';

const STYLES = ['dragon', 'golem', 'slime', 'ghost'] as const;
const HEIGHTS = [64, 90, 120, 180, 232, 297, 420];

function cases(): EnemyStageLayoutInput[] {
  const out: EnemyStageLayoutInput[] = [];
  for (const stageHeight of HEIGHTS)
    for (const isSm of [false, true])
      for (const mode of ['3d', 'ui'] as const)
        for (const bossStyle of STYLES)
          for (const [kind, showChibi] of [
            ['mob', false],
            ['boss', false],
            ['boss', true],
          ] as const)
            out.push({
              stageHeight,
              stageWidth: isSm ? 1146 : 355,
              hud: isSm ? { sideWidth: 210, bottom: 40 } : { sideWidth: 112, bottom: 70 },
              nameEm: 12,
              isSm,
              mode,
              kind,
              bossStyle,
              showChibi,
            });
  return out;
}

test('3D: mob and every boss are framed around the vertical middle of the stage', () => {
  const mob = enemyStageFrame3D(ENEMY_EXTENTS_3D.mob, BATTLE_CAMERA.mob);
  assert.ok(Math.abs(mob.center - 0.5) < 0.06, `mob center ${mob.center}`);
  for (const style of STYLES) {
    const f = enemyStageFrame3D(ENEMY_EXTENTS_3D.boss[style], BATTLE_CAMERA.boss);
    assert.ok(Math.abs(f.center - 0.5) < 0.07, `${style} center ${f.center}`);
    assert.ok(f.top > 0.12 && f.bottom < 0.88, `${style} fits ${f.top}..${f.bottom}`);
  }
  const chibi = enemyStageFrame3D(ENEMY_EXTENTS_3D.chibi, BATTLE_CAMERA.boss);
  assert.ok(chibi.top > 0.12 && chibi.bottom < 0.88, `chibi fits ${chibi.top}..${chibi.bottom}`);
});

test('name sits just above the enemy and the bar just below, inside the stage', () => {
  for (const c of cases()) {
    const l = computeEnemyStageLayout(c);
    const tag = JSON.stringify(c);
    // ステージの中に収まる
    assert.ok(l.name.top >= 0, `name inside: ${tag}`);
    assert.ok(l.bar.top + l.bar.height <= c.stageHeight, `bar inside: ${tag}`);
    // 名前とバーは重ならない
    assert.ok(l.name.top + l.name.height <= l.bar.top, `name above bar: ${tag}`);
    // 敵がまともに映る高さなら、名前は敵の上端より上・バーは下端より下で、離れすぎない
    if (c.stageHeight >= 120) {
      assert.ok(l.name.top + l.name.height <= l.enemyTop + 0.5, `name not on enemy: ${tag}`);
      assert.ok(l.bar.top >= l.enemyBottom - 0.5, `bar not on enemy: ${tag}`);
      assert.ok(l.enemyTop - (l.name.top + l.name.height) <= 8, `name close: ${tag}`);
      assert.ok(l.bar.top - l.enemyBottom <= 8, `bar close: ${tag}`);
    }
  }
});

test('slash is centred on the enemy', () => {
  for (const c of cases()) {
    const l = computeEnemyStageLayout(c);
    assert.ok(Math.abs(l.slash.centerY - (l.enemyTop + l.enemyBottom) / 2) < 1e-9);
  }
});

test('small stages switch to compact labels', () => {
  const small = computeEnemyStageLayout({
    stageHeight: 64,
    stageWidth: 355,
    hud: { sideWidth: 112, bottom: 70 },
    nameEm: 12,
    isSm: false,
    mode: '3d',
    kind: 'boss',
    bossStyle: 'dragon',
    showChibi: false,
  });
  assert.equal(small.compact, true);
  const big = computeEnemyStageLayout({
    stageHeight: 297,
    stageWidth: 1146,
    hud: { sideWidth: 210, bottom: 40 },
    nameEm: 12,
    isSm: true,
    mode: '3d',
    kind: 'boss',
    bossStyle: 'dragon',
    showChibi: false,
  });
  assert.equal(big.compact, false);
});

test('name beside the HUD tags is narrowed to the gap between them, and shrinks to fit', () => {
  const nameEm = estimateTextEm('暴走計算量・鉄壁ゴーレム');
  assert.equal(nameEm, 12);
  const base = {
    stageHeight: 177,
    stageWidth: 355,
    nameEm,
    isSm: false,
    mode: '3d',
    kind: 'boss',
    bossStyle: 'golem',
    showChibi: false,
  } as const;
  const l = computeEnemyStageLayout({ ...base, hud: { sideWidth: 112, bottom: 70 } });
  // 名前はタグの行にあり、タグの間（355 - 2 × (112 + 6) = 119px）に収める。12文字なので 9px
  assert.ok(l.name.top < 70);
  assert.equal(l.name.maxWidth, 119);
  assert.equal(l.name.fontSize, 9);
  // タグより下なら広く使え、文字も元の大きさ
  const low = computeEnemyStageLayout({ ...base, hud: { sideWidth: 112, bottom: 20 } });
  assert.ok(low.name.maxWidth > 200);
  assert.equal(low.name.fontSize, 11);
  // 長い名前でも下限（8px）より小さくしない
  const long = computeEnemyStageLayout({ ...base, nameEm: 40, hud: { sideWidth: 112, bottom: 70 } });
  assert.equal(long.name.fontSize, 8);
});

test('estimateTextEm counts half-width characters as 0.6em', () => {
  // 半角10文字（B1F O(N²) と空白）＋全角6文字
  assert.ok(Math.abs(estimateTextEm('B1F O(N²) ミニゴーレム') - (10 * 0.6 + 6)) < 1e-9);
});

test('bar raised to the HUD tag rows is narrowed to the gap between the tags', () => {
  const l = computeEnemyStageLayout({
    stageHeight: 89,
    stageWidth: 355,
    hud: { sideWidth: 112, bottom: 72 },
    nameEm: 12,
    isSm: false,
    mode: '3d',
    kind: 'mob',
    bossStyle: 'golem',
    showChibi: false,
  });
  assert.ok(l.bar.top < 72);
  assert.equal(l.bar.width, 119);
});
