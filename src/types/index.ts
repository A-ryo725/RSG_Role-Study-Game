export type AuthMode = 'guest' | 'account';
export type Difficulty = 'easy' | 'normal' | 'hard';
export type AnswerFormat = '4choice' | 'ox';
export type BattleMotion = 'idle' | 'hit' | 'attack' | 'defeat';
export type RanchMotion = 'walk' | 'happy' | 'rampage' | 'gone';
export type BossStyle = 'dragon' | 'golem' | 'slime' | 'ghost';

export interface RanchWordItem {
  word: string;
  line: string;
}

export interface MobInfo {
  id: string;
  name: string;
  style: BossStyle;
  color: string;
  accentColor: string;
}

export interface BossInfo {
  name: string;
  title: string;
  style: BossStyle;
  color: string;
  accentColor: string;
  maxHp: number;
  keyPoints: string[];
  ranchWords?: RanchWordItem[];
}

export interface QuizQuestion {
  id: string;
  pageNumber: number;
  prompt: string;
  choices: string[];
  correctIndex: number;
  shortHint: string;
  evidence: string;
  stage: 'mob' | 'boss';
}

export interface PlayerState {
  id: string;
  name: string;
  avatarEmoji: string;
  avatarColor: string;
  avatarImage?: string;
  isSelf: boolean;
  answeredIndex: number | null;
  answerTimeSec: number | null;
  lastStamp: string | null;
  score: number;
  combo: number;
}

export interface RaidRoom {
  roomId: string;
  roomCode: string;
  lectureTitle: string;
  pdfFileName: string;
  difficulty: Difficulty;
  format: AnswerFormat;
  timeLimitSec: 10 | 15 | 20;
  boss: BossInfo;
  mobName: string;
  mobs?: MobInfo[];
  questions: QuizQuestion[];
  createdAt: string;
}

export interface UserProfile {
  uid: string;
  nickname: string;
  authMode?: AuthMode;
  streakDays: number;
  totalVictories: number;
  unitPoints: number;
  /** プレイヤーアイコンの絵文字（未設定なら既定） */
  avatarEmoji?: string;
  /** プレイヤーアイコンの背景色 id（未設定なら既定） */
  avatarColor?: string;
  /** ユーザーが設定したカスタムアイコン画像（Data URL） */
  avatarImage?: string;
}

export interface HelperItem {
  id: string;
  name: string;
  description: string;
  cost: number;
  icon: string;
  owned: number;
}

export interface ReviewItem {
  questionId: string;
  monsterId: string;
  prompt: string;
  choices: string[];
  correctIndex: number;
  evidence: string;
  pageNumber: number;
  leitnerBox: number;
}

export interface RanchMonster {
  id: string;
  name: string;
  title: string;
  lectureTitle: string;
  style: BossStyle;
  color: string;
  accentColor: string;
  state: RanchMotion;
  daysNeglected: number;
  defeatCount: number;
  keyPoints: string[];
  weakQuestions: ReviewItem[];
  leitnerBox: number;
  ranchWords?: RanchWordItem[];
  favorite?: boolean;
}
