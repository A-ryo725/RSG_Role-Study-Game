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
  enemyHalfWidthRatio3D,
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

// ---------- 左右のプレイヤー表示 ----------

const extentOf = (c: EnemyStageLayoutInput) =>
  c.showChibi
    ? ENEMY_EXTENTS_3D.chibi
    : c.kind === 'mob'
    ? ENEMY_EXTENTS_3D.mob
    : ENEMY_EXTENTS_3D.boss[c.bossStyle];

/** ステージがカードの入る高さ（minStageHeight）以上あるケース */
function tallEnough(): { c: EnemyStageLayoutInput; l: ReturnType<typeof computeEnemyStageLayout> }[] {
  return cases()
    .map((c) => ({ c, l: computeEnemyStageLayout(c) }))
    .filter(({ c, l }) => c.stageHeight >= l.minStageHeight);
}

test('side cards: two per side, below the HUD tags and inside the stage', () => {
  const list = tallEnough();
  assert.ok(list.length > 100);
  for (const { c, l } of list) {
    const k = l.cards;
    const tag = JSON.stringify(c);
    assert.ok(k.top >= c.hud.bottom, `below tags: ${tag}`);
    assert.ok(k.top + 2 * k.height + k.gap <= c.stageHeight, `inside bottom: ${tag}`);
    assert.ok(k.inset + k.width < c.stageWidth / 2, `left of centre: ${tag}`);
    assert.ok(k.height > 0 && k.width > 0 && k.gap >= 0, `positive: ${tag}`);
  }
});

test('minStageHeight leaves room for both cards under the tags', () => {
  const l = computeEnemyStageLayout({
    stageHeight: 400,
    stageWidth: 355,
    hud: { sideWidth: 112, bottom: 70 },
    nameEm: 12,
    isSm: false,
    mode: '3d',
    kind: 'mob',
    bossStyle: 'golem',
    showChibi: false,
  });
  // 70 + 4（タグとのすきま）+ 24 × 2 + 4（上下のすきま）+ 6（下端）
  assert.equal(l.minStageHeight, 132);
  const at = computeEnemyStageLayout({
    stageHeight: l.minStageHeight,
    stageWidth: 355,
    hud: { sideWidth: 112, bottom: 70 },
    nameEm: 12,
    isSm: false,
    mode: '3d',
    kind: 'mob',
    bossStyle: 'golem',
    showChibi: false,
  });
  assert.equal(at.cards.top + 2 * at.cards.height + at.cards.gap, l.minStageHeight - 6);
});

test('name, bar and slash stay between the left and right cards', () => {
  for (const { c, l } of tallEnough()) {
    const tag = JSON.stringify(c);
    const inner = l.cards.inset + l.cards.width;
    const gapW = c.stageWidth - 2 * inner;
    const stackBottom = l.cards.top + 2 * l.cards.height + l.cards.gap;
    const beside = (top: number, h: number) => top < stackBottom && top + h > l.cards.top;
    if (beside(l.name.top, l.name.height)) assert.ok(l.name.maxWidth <= gapW, `name: ${tag}`);
    if (beside(l.bar.top, l.bar.height)) assert.ok(l.bar.width <= gapW, `bar: ${tag}`);
    assert.ok(l.slash.size <= Math.max(72, gapW), `slash: ${tag}`);
  }
});

test('3D: cards are narrowed so they do not reach the enemy', () => {
  for (const { c, l } of tallEnough()) {
    if (c.mode !== '3d') continue;
    const half = enemyHalfWidthRatio3D(extentOf(c), BATTLE_CAMERA[c.kind]) * c.stageHeight;
    const inner = l.cards.inset + l.cards.width;
    const tag = JSON.stringify(c);
    // 最小幅まで細くしても足りないとき（縦長のスマホでドラゴンの翼が広いなど）以外は敵にかからない
    if (l.cards.width > (c.isSm ? 150 : 40)) assert.ok(inner <= c.stageWidth / 2 - half, tag);
    // 1366×768・375×667 で使う高さ（スマホは 260px まで）では、どの敵でもかからない
    if (c.isSm || c.stageHeight <= 260) assert.ok(inner <= c.stageWidth / 2 - half, `fits: ${tag}`);
  }
});

test('3D: horizontal extent grows with the stage height (vertical FOV is fixed)', () => {
  const r = enemyHalfWidthRatio3D(ENEMY_EXTENTS_3D.boss.dragon, BATTLE_CAMERA.boss);
  // 翼を広げたドラゴンがいちばん広く、ステージの高さの 0.3〜0.45 倍くらい
  assert.ok(r > 0.3 && r < 0.45, `dragon ${r}`);
  for (const style of STYLES) {
    const w = enemyHalfWidthRatio3D(ENEMY_EXTENTS_3D.boss[style], BATTLE_CAMERA.boss);
    assert.ok(w <= r + 1e-9, `${style} ${w}`);
  }
});

test('2D: the visible picture fits between the cards', () => {
  // 画像の絵の横幅（enemyStageLayout.ts の IMAGE_PADDING と同じ値）
  const widthRatio: Record<string, { boss: number; chibi: number }> = {
    dragon: { boss: 0.951, chibi: 0.549 },
    golem: { boss: 0.789, chibi: 0.591 },
    slime: { boss: 0.823, chibi: 0.629 },
    ghost: { boss: 0.83, chibi: 0.588 },
  };
  for (const { c, l } of tallEnough()) {
    if (c.mode !== 'ui' || !l.image) continue;
    const scale = c.showChibi ? 1.1 : 1;
    // 雑魚は雑魚の画像の横幅（enemyStageLayout.ts の MOB_IMAGE_PADDING と同じ値）
    const ratio = c.kind === 'mob' && !c.showChibi ? 0.668 : widthRatio[c.bossStyle][c.showChibi ? 'chibi' : 'boss'];
    const visibleW = l.image.height * ratio * scale;
    const inner = l.cards.inset + l.cards.width;
    assert.ok(visibleW <= c.stageWidth - 2 * inner + 1e-6, JSON.stringify(c));
  }
});

test('narrow cards drop the name and keep the avatar', () => {
  const wide = computeEnemyStageLayout({
    stageHeight: 244,
    stageWidth: 353,
    hud: { sideWidth: 112, bottom: 70 },
    nameEm: 12,
    isSm: false,
    mode: '3d',
    kind: 'mob',
    bossStyle: 'golem',
    showChibi: false,
  });
  assert.equal(wide.cards.showName, true);
  assert.equal(wide.cards.width, 95);
  const dragonTall = computeEnemyStageLayout({
    stageHeight: 330,
    stageWidth: 353,
    hud: { sideWidth: 112, bottom: 70 },
    nameEm: 12,
    isSm: false,
    mode: '3d',
    kind: 'boss',
    bossStyle: 'dragon',
    showChibi: false,
  });
  assert.equal(dragonTall.cards.showName, false);
  assert.ok(dragonTall.cards.width >= 40 && dragonTall.cards.width < 60);
});

test('sideCards: false では名前・バーの幅をカードに合わせて細くしない', () => {
  const base = {
    stageHeight: 400,
    stageWidth: 355,
    hud: { sideWidth: 112, bottom: 70 },
    nameEm: 12,
    isSm: false,
    mode: '3d' as const,
    kind: 'mob' as const,
    bossStyle: 'dragon' as const,
    showChibi: false,
  };
  const withCards = computeEnemyStageLayout(base);
  const noCards = computeEnemyStageLayout({ ...base, sideCards: false });
  assert.ok(noCards.name.maxWidth >= withCards.name.maxWidth);
  assert.ok(noCards.bar.width >= withCards.bar.width);
  assert.ok(noCards.slash.size >= withCards.slash.size);
  assert.equal(noCards.minStageHeight, 70 + 64);
});
