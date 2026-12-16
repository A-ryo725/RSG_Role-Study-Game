import {
  AnswerFormat,
  BossStyle,
  Difficulty,
  HelperItem,
  PlayerState,
  QuizQuestion,
  RaidRoom,
  RanchMonster,
  RanchWordItem,
  UserProfile,
} from '@/types';
import { BOSS_THEMES } from '@/lib/bossAssets';
import { BATTLE_PLANS } from '@/lib/battle/progress';
import { pickRaidRoster } from '@/lib/battle/enemyRoster';
import { ONLINE_ITEMS } from '@/lib/onlineItems';

export const INITIAL_PROFILE: UserProfile = {
  uid: 'anon-2026-a8f3c',
  nickname: '単位守り隊1号',
  streakDays: 0,
  totalVictories: 0,
  unitPoints: 0,
};

export const INITIAL_HELPER_ITEMS: HelperItem[] = [
  {
    id: 'item-cut2',
    name: '2択カットの鋏',
    description: 'バトル中、誤答の選択肢を2つまで消去します',
    cost: ONLINE_ITEMS['item-cut2'].cost,
    icon: 'cut',
    owned: 0,
  },
  {
    id: 'item-hint',
    name: 'スライド索引ルーペ',
    description: '該当スライドのページ番号とワンポイントヒントを表示します',
    cost: ONLINE_ITEMS['item-hint'].cost,
    icon: 'hint',
    owned: 0,
  },
  {
    id: 'item-shield',
    name: '単位防衛バリア',
    description: '誤答や時間切れの被ダメージを1回だけ半減します',
    cost: ONLINE_ITEMS['item-shield'].cost,
    icon: 'shield',
    owned: 0,
  },
];

const DIFFICULTY_LABELS: Record<Difficulty, { label: string; badge: string }> = {
  easy: { label: 'やさしい', badge: '入門・ウォームアップ' },
  normal: { label: 'ふつう', badge: '標準レイド' },
  hard: { label: '鬼', badge: '高難度・単位防衛戦' },
};

function buildDifficultyMeta(key: Difficulty) {
  const plan = BATTLE_PLANS[key];
  return {
    ...DIFFICULTY_LABELS[key],
    questionCount: plan.mobStageQuestions,
    mobCount: plan.mobCount,
    bossHp: plan.bossHp,
    desc: `${plan.mobStageQuestions}問程度`,
  };
}

export const DIFFICULTY_META: Record<
  Difficulty,
  {
    label: string;
    questionCount: number;
    mobCount: number;
    bossHp: number;
    badge: string;
    desc: string;
  }
> = {
  easy: buildDifficultyMeta('easy'),
  normal: buildDifficultyMeta('normal'),
  hard: buildDifficultyMeta('hard'),
};

function createGenericKeyPoints(subjectLabel: string): string[] {
  return [
    `${subjectLabel}の重要用語と基本定義を自分の言葉で説明できるようにしよう`,
    '「正しくないもの」「含まれないもの」などの否定・例外条件を見直そう',
    '資料の該当ページを見返しながら3日以内に復習すると定着率が上がります',
  ];
}

export function inferBossTemplate(titleOrFile: string): {
  name: string;
  title: string;
  style: BossStyle;
  color: string;
  accentColor: string;
  mobName: string;
  keyPoints: string[];
} {
  const lower = titleOrFile.toLowerCase();

  // アルゴリズム → ゴーレム
  if (
    lower.includes('アルゴ') ||
    lower.includes('algo') ||
    lower.includes('計算量') ||
    lower.includes('ソート') ||
    lower.includes('探索') ||
    lower.includes('データ構造')
  ) {
    const theme = BOSS_THEMES.golem;
    return {
      name: theme.bossName,
      title: theme.bossTitle,
      style: 'golem',
      color: theme.primaryColor,
      accentColor: theme.accentColor,
      mobName: 'O(N²) ミニゴーレム',
      keyPoints: createGenericKeyPoints('アルゴリズム'),
    };
  }

  // 組込みシステム → ゴースト
  if (
    lower.includes('組込') ||
    lower.includes('組み込') ||
    lower.includes('embed') ||
    lower.includes('マイコン') ||
    lower.includes('割り込') ||
    lower.includes('gpio') ||
    lower.includes('pwm') ||
    lower.includes('rtos')
  ) {
    const theme = BOSS_THEMES.ghost;
    return {
      name: theme.bossName,
      title: theme.bossTitle,
      style: 'ghost',
      color: theme.primaryColor,
      accentColor: theme.accentColor,
      mobName: 'チャタリングおばけ',
      keyPoints: createGenericKeyPoints('組込みシステム'),
    };
  }

  // オペレーティングシステム → スライム
  if (
    lower.includes('os') ||
    lower.includes('オペレー') ||
    lower.includes('仮想記憶') ||
    lower.includes('プロセス') ||
    lower.includes('スレッド') ||
    lower.includes('カーネル')
  ) {
    const theme = BOSS_THEMES.slime;
    return {
      name: theme.bossName,
      title: theme.bossTitle,
      style: 'slime',
      color: theme.primaryColor,
      accentColor: theme.accentColor,
      mobName: 'ページフォールトスライム',
      keyPoints: createGenericKeyPoints('OS'),
    };
  }

  // データベース → ドラゴン
  if (
    lower.includes('データ') ||
    lower.includes('db') ||
    lower.includes('sql') ||
    lower.includes('正規')
  ) {
    const theme = BOSS_THEMES.dragon;
    return {
      name: theme.bossName,
      title: theme.bossTitle,
      style: 'dragon',
      color: theme.primaryColor,
      accentColor: theme.accentColor,
      mobName: '非正規スライム',
      keyPoints: createGenericKeyPoints('データベース'),
    };
  }

  // その他（自由入力科目）→ 基本ドラゴンに統一し科目名を冠する
  const theme = BOSS_THEMES.dragon;
  const cleaned = titleOrFile
    .replace(/\.(pdf|pptx|png)$/i, '')
    .replace(/\s+.*$/, '')
    .trim()
    .slice(0, 12);
  const customBossName = cleaned ? `${cleaned}・落単ドラゴン` : '未知講義・落単ドラゴン';

  return {
    name: customBossName,
    title: '単位防衛の試練',
    style: 'dragon',
    color: theme.primaryColor,
    accentColor: theme.accentColor,
    mobName: '課題未提出スライム',
    keyPoints: createGenericKeyPoints(cleaned || 'この講義'),
  };
}

export function buildRaidRosterFromSeed(
  seed?: string,
  overrideBossStyle?: BossStyle,
  subjectLabel = 'この講義'
) {
  const roster = pickRaidRoster({ seed, mobCount: 2, overrideBossStyle });
  const theme = BOSS_THEMES[roster.bossStyle];
  return {
    boss: {
      name: theme.bossName,
      title: theme.bossTitle,
      style: roster.bossStyle,
      color: theme.primaryColor,
      accentColor: theme.accentColor,
      keyPoints: createGenericKeyPoints(subjectLabel),
    },
    mobs: roster.mobs,
    mobName: roster.mobs[0]?.name ?? '非正規スライム',
  };
}

export function buildRoomFromSetup(params: {
  roomId: string;
  lectureTitle: string;
  pdfFileName: string;
  difficulty: Difficulty;
  format: AnswerFormat;
  timeLimitSec: 10 | 15 | 20;
  overrideBossStyle?: BossStyle;
  customQuestions: QuizQuestion[];
  customKeyPoints?: string[];
  customRanchWords?: RanchWordItem[];
}): RaidRoom {
  const roster = buildRaidRosterFromSeed(
    params.roomId,
    params.overrideBossStyle,
    params.lectureTitle || 'この講義'
  );

  // stage は生成時に指定した段階（雑魚用／ボス用）をそのまま使う
  const selected: QuizQuestion[] = params.customQuestions.map((q, i) => ({
    ...q,
    id: `${params.roomId}-q${i + 1}`,
  }));

  const keyPoints =
    params.customKeyPoints && params.customKeyPoints.length > 0
      ? params.customKeyPoints
      : roster.boss.keyPoints;

  const ranchWords: RanchWordItem[] =
    params.customRanchWords && params.customRanchWords.length > 0
      ? params.customRanchWords
      : keyPoints.map((kp, idx) => ({
          word: `要点${idx + 1}`,
          line: kp.length > 44 ? `${kp.slice(0, 44)}…` : kp,
        }));

  const maxHp = BATTLE_PLANS[params.difficulty].bossHp;
  const code = params.roomId.slice(-6).toUpperCase();

  return {
    roomId: params.roomId,
    roomCode: code,
    lectureTitle: params.lectureTitle || '講義レイド',
    pdfFileName: params.pdfFileName || 'uploaded_material',
    difficulty: params.difficulty,
    format: params.format,
    timeLimitSec: params.timeLimitSec,
    boss: {
      name: roster.boss.name,
      title: roster.boss.title,
      style: roster.boss.style,
      color: roster.boss.color,
      accentColor: roster.boss.accentColor,
      maxHp,
      keyPoints,
      ranchWords,
    },
    mobName: roster.mobName,
    mobs: roster.mobs,
    questions: selected,
    createdAt: new Date().toISOString(),
  };
}

export const INITIAL_PARTY_BOTS: Omit<PlayerState, 'isSelf'>[] = [
  {
    id: 'ally-1',
    name: 'ケンジ',
    avatarEmoji: 'sword',
    avatarColor: '#ef4444',
    answeredIndex: null,
    answerTimeSec: null,
    lastStamp: null,
    score: 0,
    combo: 0,
  },
  {
    id: 'ally-2',
    name: 'サクラ',
    avatarEmoji: 'magic',
    avatarColor: '#3b82f6',
    answeredIndex: null,
    answerTimeSec: null,
    lastStamp: null,
    score: 0,
    combo: 0,
  },
  {
    id: 'ally-3',
    name: 'タロウ',
    avatarEmoji: 'shield',
    avatarColor: '#10b981',
    answeredIndex: null,
    answerTimeSec: null,
    lastStamp: null,
    score: 0,
    combo: 0,
  },
];

// 牧場の初期モンスター：最初は空（ボスを倒して仲間にしていく）
export const INITIAL_RANCH_MONSTERS: RanchMonster[] = [];
