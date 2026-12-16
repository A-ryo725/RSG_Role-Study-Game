import type { RanchMonster } from '../types/index.ts';

// 以前は最初から牧場にいた検証用ボス2体（せいきたん・わりこみん）。ソロ・オンラインとも表示しない
export const LEGACY_INITIAL_MONSTER_IDS: ReadonlySet<string> = new Set(['mon-dragon-1', 'mon-ghost-1']);

export function withoutLegacyInitialMonsters<T extends { id: string }>(monsters: readonly T[]): T[] {
  return monsters.filter((m) => !LEGACY_INITIAL_MONSTER_IDS.has(m.id));
}

export function mergeOnlineRanchMonsters(
  local: readonly RanchMonster[],
  online: readonly RanchMonster[],
  dismissedIds?: ReadonlySet<string>,
): RanchMonster[] {
  if (online.length === 0) return local as RanchMonster[];

  const localById = new Map<string, RanchMonster>();
  for (const m of local) {
    localById.set(m.id, m);
  }

  const added: RanchMonster[] = [];
  const updatedById = new Map<string, RanchMonster>();
  let changed = false;

  for (const om of online) {
    if (dismissedIds?.has(om.id) || LEGACY_INITIAL_MONSTER_IDS.has(om.id)) continue;
    const existing = localById.get(om.id);
    if (!existing) {
      added.push(om);
      changed = true;
    } else if (om.defeatCount > existing.defeatCount) {
      updatedById.set(om.id, {
        ...existing,
        defeatCount: om.defeatCount,
        name: om.name,
        title: om.title,
        style: om.style,
        color: om.color,
        accentColor: om.accentColor,
        state: 'happy',
        daysNeglected: 0,
        keyPoints: om.keyPoints.length > 0 ? om.keyPoints : existing.keyPoints,
        ranchWords:
          om.ranchWords && om.ranchWords.length > 0 ? om.ranchWords : existing.ranchWords,
        weakQuestions:
          om.weakQuestions.length > 0
            ? om.weakQuestions.map((w) => ({ ...w, monsterId: existing.id }))
            : existing.weakQuestions,
      });
      changed = true;
    }
  }

  if (!changed) return local as RanchMonster[];

  return [...added, ...local.map((m) => updatedById.get(m.id) ?? m)];
}

export function filterRanchMonsters(
  monsters: readonly RanchMonster[],
  options: { query?: string; favoritesOnly?: boolean } = {},
): RanchMonster[] {
  const normalizedQuery = (options.query ?? '').trim().toLowerCase();
  return monsters.filter((m) => {
    if (options.favoritesOnly && !m.favorite) return false;
    if (!normalizedQuery) return true;
    if (m.name.toLowerCase().includes(normalizedQuery)) return true;
    if (m.title.toLowerCase().includes(normalizedQuery)) return true;
    if (m.lectureTitle.toLowerCase().includes(normalizedQuery)) return true;
    if (m.keyPoints.some((kp) => kp.toLowerCase().includes(normalizedQuery))) return true;
    if (
      m.ranchWords?.some(
        (rw) =>
          rw.word.toLowerCase().includes(normalizedQuery) ||
          rw.line.toLowerCase().includes(normalizedQuery),
      )
    ) {
      return true;
    }
    return false;
  });
}

export function selectPastureMonsters(
  monsters: readonly RanchMonster[],
  options?: { selectedId?: string; favoritesOnly?: boolean; maxCount?: number },
): RanchMonster[] {
  const maxCount = Math.max(0, options?.maxCount ?? 5);
  if (maxCount === 0) return [];

  const pool = options?.favoritesOnly
    ? monsters.filter((m) => Boolean(m.favorite))
    : monsters;
  if (pool.length === 0) return [];

  const selected: RanchMonster[] = [];
  const seen = new Set<string>();
  const pushUnique = (m: RanchMonster | undefined) => {
    if (!m || seen.has(m.id) || selected.length >= maxCount) return;
    seen.add(m.id);
    selected.push(m);
  };

  if (options?.selectedId) {
    pushUnique(pool.find((m) => m.id === options.selectedId));
  }
  for (const m of pool) {
    if (m.favorite) pushUnique(m);
  }
  for (const m of pool) {
    pushUnique(m);
  }

  return selected;
}
