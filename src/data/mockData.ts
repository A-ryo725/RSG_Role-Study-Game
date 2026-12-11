import {
  AnswerFormat,
  BossStyle,
  Difficulty,
  HelperItem,
  PlayerState,
  QuizQuestion,
  RaidRoom,
  RanchWordItem,
  UserProfile,
} from '@/types';
import { BOSS_THEMES } from '@/lib/bossAssets';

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

export const DIFFICULTY_META: Record<
  Difficulty,
  {
    label: string;
    questionCount: number;
    mobCount: number;
    bossCount: number;
    hpMultiplier: number;
    badge: string;
    desc: string;
  }
> = {
  easy: {
    label: 'やさしい',
    questionCount: 3,
    mobCount: 1,
    bossCount: 2,
    hpMultiplier: 0.8,
    badge: '入門・ウォームアップ',
    desc: '全3問（雑魚1・ボス2） / ボスHP 0.8倍・基礎概念の確認向け',
  },
  normal: {
    label: 'ふつう',
    questionCount: 6,
    mobCount: 2,
    bossCount: 4,
    hpMultiplier: 1.0,
    badge: '標準レイド',
    desc: '全6問（雑魚2・ボス4） / ボスHP 1.0倍・テスト前の標準演習向け',
  },
  hard: {
    label: '鬼',
    questionCount: 9,
    mobCount: 3,
    bossCount: 6,
    hpMultiplier: 1.35,
    badge: '高難度・単位防衛戦',
    desc: '全9問（雑魚3・ボス6） / ボスHP 1.35倍・引っ掛け問題＆重厚ボス',
  },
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
  customRanchWords?: RanchWordItem[];
}): RaidRoom {
  const meta = DIFFICULTY_META[params.difficulty];
  const inferred = inferBossTemplate(`${params.lectureTitle} ${params.pdfFileName}`);
  const finalStyle = params.overrideBossStyle || inferred.style;
  const theme = BOSS_THEMES[finalStyle];
  const bossName = params.overrideBossStyle ? theme.bossName : inferred.name;
  const bossTitle = params.overrideBossStyle ? theme.bossTitle : inferred.title;

  const mobCut = meta.mobCount;
  const selected: QuizQuestion[] = params.customQuestions.map((q, i) => ({
    ...q,
    id: `${params.roomId}-q${i + 1}`,
    stage: i < mobCut ? 'mob' : 'boss',
  }));

  const keyPoints =
    params.customKeyPoints && params.customKeyPoints.length > 0
      ? params.customKeyPoints
      : inferred.keyPoints;

  const ranchWords: RanchWordItem[] =
    params.customRanchWords && params.customRanchWords.length > 0
      ? params.customRanchWords
      : keyPoints.map((kp, idx) => ({
          word: `要点${idx + 1}`,
          line: kp.length > 44 ? `${kp.slice(0, 44)}…` : kp,
        }));

  const maxHp = Math.round(3200 * meta.hpMultiplier);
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
      ranchWords,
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
