import {
  AnswerFormat,
  BossStyle,
  Difficulty,
  HelperItem,
  PlayerState,
  QuizQuestion,
  RaidRoom,
  UserProfile,
} from '@/types';
import { BOSS_THEMES } from '@/lib/bossAssets';
import { BATTLE_PLANS } from '@/lib/battle/progress';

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
    name: '2択カットの巻物',
    description: 'バトル中、誤答の選択肢を2つまで消去します（サブお助け機能）',
    cost: 120,
    icon: '✂️',
    owned: 0,
  },
  {
    id: 'item-hint',
    name: 'スライド索引ルーペ',
    description: '該当スライドのページ番号とワンポイントヒントを表示します',
    cost: 80,
    icon: '🔍',
    owned: 0,
  },
  {
    id: 'item-shield',
    name: '単位防衛バリア',
    description: '誤答や時間切れの被ダメージを1回だけ半減します',
    cost: 150,
    icon: '🛡️',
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
    desc: `全${plan.mobStageQuestions}問＋予備${plan.bossStageQuestions}（雑魚${plan.mobCount}体・ボス体力${plan.bossHp}）`,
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
}): RaidRoom {
  const inferred = inferBossTemplate(`${params.lectureTitle} ${params.pdfFileName}`);
  const finalStyle = params.overrideBossStyle || inferred.style;
  const theme = BOSS_THEMES[finalStyle];
  const bossName = params.overrideBossStyle ? theme.bossName : inferred.name;
  const bossTitle = params.overrideBossStyle ? theme.bossTitle : inferred.title;

  // stage は生成時に指定した段階（雑魚用／ボス用）をそのまま使う
  const selected: QuizQuestion[] = params.customQuestions.map((q, i) => ({
    ...q,
    id: `${params.roomId}-q${i + 1}`,
  }));

  const keyPoints =
    params.customKeyPoints && params.customKeyPoints.length > 0
      ? params.customKeyPoints
      : inferred.keyPoints;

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
      name: bossName,
      title: bossTitle,
      style: finalStyle,
      color: theme.primaryColor,
      accentColor: theme.accentColor,
      maxHp,
      keyPoints,
    },
    mobName: inferred.mobName,
    questions: selected,
    createdAt: new Date().toISOString(),
  };
}

export const INITIAL_PARTY_BOTS: Omit<PlayerState, 'isSelf'>[] = [
  {
    id: 'ally-1',
    name: 'ケンジ',
    avatarEmoji: '⚔️',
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
    avatarEmoji: '🪄',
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
    avatarEmoji: '🛡️',
    avatarColor: '#10b981',
    answeredIndex: null,
    answerTimeSec: null,
    lastStamp: null,
    score: 0,
    combo: 0,
  },
];
