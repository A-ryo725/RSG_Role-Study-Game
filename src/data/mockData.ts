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

// 検証用：初期確保済みのボス2体（1体はお散歩中、1体は暴走中）
export const INITIAL_RANCH_MONSTERS: RanchMonster[] = [
  {
    id: 'mon-dragon-1',
    name: 'せいきたん',
    title: '元・第三正規化ドラゴン',
    lectureTitle: 'データベース論 第5回：正規化とACID特性',
    style: 'dragon',
    color: '#dc2626',
    accentColor: '#facc15',
    state: 'walk',
    daysNeglected: 0,
    defeatCount: 3,
    leitnerBox: 3,
    keyPoints: [
      '1NFは繰り返し排除・原子値、2NFは部分関数従属、3NFは推移的関数従属を排除',
      'ACIDの「I（独立性）」は同時実行制御、「D（永続性）」は障害からの保護',
      '2PLだけでは循環待ちによるデッドロックは防げない点に注意',
    ],
    weakQuestions: [
      {
        questionId: 'db-q3',
        monsterId: 'mon-dragon-1',
        prompt: '第3正規形（3NF）への正規化で排除するべき従属関係はどれ？',
        choices: [
          '推移的関数従属（主キー→非キーA→非キーBの連鎖）',
          '主キー同士の自己結合（Self Join）',
          '外部キーによる参照整合性制約',
          '射影演算による列の絞り込み',
        ],
        correctIndex: 0,
        evidence:
          '3NFでは「非キー属性を経由した推移的関数従属」を別表に分離します（p.12）。',
        pageNumber: 12,
        leitnerBox: 2,
      },
      {
        questionId: 'db-q4',
        monsterId: 'mon-dragon-1',
        prompt:
          'トランザクションのACID特性のうち「I（Isolation：独立性）」の説明として正しくないものはどれ？',
        choices: [
          'システム障害が発生してもコミット済みデータだけが永続化される性質',
          '複数のトランザクションを同時実行しても互いの途中状態が見えない性質',
          '直列実行と同じ結果が得られるように同時実行を制御する性質',
          'ダーティリードやファントムリードを防ぐための隔離レベルに関わる性質',
        ],
        correctIndex: 0,
        evidence:
          '障害耐性・永続化は D（Durability）。Isolation（独立性）は同時実行制御を指します（p.18）。',
        pageNumber: 18,
        leitnerBox: 2,
      },
      {
        questionId: 'db-q5',
        monsterId: 'mon-dragon-1',
        prompt:
          '2相ロッキング（2PL）プロトコルとデッドロックの関係として正しいものはどれ？',
        choices: [
          'デッドロックはロック獲得順序が交差すると発生しうるため2PLだけでは防げない',
          '2PLでは共有ロックしか使わないため競合が一切起きない',
          'トランザクション開始時に全テーブルを自動削除するため競合しない',
          'ロックの解放後に再び新しいロックを獲得できる',
        ],
        correctIndex: 0,
        evidence:
          '2PLは直列可能性を保証しますが、相互待ちによるデッドロックは別途検出が必要です（p.24）。',
        pageNumber: 24,
        leitnerBox: 2,
      },
    ],
  },
  {
    id: 'mon-ghost-1',
    name: 'わりこみん',
    title: '元・虚無割り込み・ファントム',
    lectureTitle: '組込みシステム工学：割り込み処理とGPIO',
    style: 'ghost',
    color: '#7c3aed',
    accentColor: '#f472b6',
    state: 'rampage',
    daysNeglected: 3,
    defeatCount: 2,
    leitnerBox: 1,
    keyPoints: [
      'メモリマップドI/Oのレジスタ宣言には最適化抑止のため volatile が必須',
      '割り込みハンドラ（ISR）内では重い処理やdelayを行わずフラグ設定に留める',
      '暴走復帰にウォッチドッグタイマ（WDT）、接点振動にデバウンス処理を使う',
    ],
    weakQuestions: [
      {
        questionId: 'emb-q1',
        monsterId: 'mon-ghost-1',
        prompt:
          '組込みC言語でメモリマップドI/Oレジスタのポインタ宣言に必須となる修飾子はどれ？',
        choices: ['volatile', 'inline', 'register', 'static'],
        correctIndex: 0,
        evidence:
          'ハードウェア要因で値が変化するレジスタには volatile を付け最適化を抑止します（p.5）。',
        pageNumber: 5,
        leitnerBox: 1,
      },
      {
        questionId: 'emb-q2',
        monsterId: 'mon-ghost-1',
        prompt:
          'GPIO入力でスイッチの機械的接点が高速にON/OFFを繰り返す誤検知現象とその対策は？',
        choices: [
          'チャタリング（バウンス）── タイマ遅延や移動平均でデバウンス処理',
          'エイリアシング ── バッファサイズを0にする',
          'オーバーフロー ── クロック周波数を100倍にする',
          'スラッシング ── 仮想記憶を増設する',
        ],
        correctIndex: 0,
        evidence:
          '接点振動（チャタリング）は一定時間の連続一致判定等でデバウンスします（p.11）。',
        pageNumber: 11,
        leitnerBox: 1,
      },
      {
        questionId: 'emb-q3',
        monsterId: 'mon-ghost-1',
        prompt:
          '割り込みハンドラ（ISR）の設計原則として最も不適切なもの（避けるべき行動）はどれ？',
        choices: [
          'ISRの中で長時間ウェイト（delay）や重いprintf通信処理を直接行う',
          'フラグを立てるだけに留め、重い処理はメインループやタスクへ委譲する',
          '処理時間を短く保ち、他の割り込み応答性を悪化させない',
          '共有変数アクセス時の競合に注意する',
        ],
        correctIndex: 0,
        evidence:
          'ISR内でブロッキング待ちや重いI/Oを行うと他割り込み欠損やデッドロックの原因になります（p.16）。',
        pageNumber: 16,
        leitnerBox: 1,
      },
    ],
  },
];
