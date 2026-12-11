'use client';

import React, { createContext, useContext, useEffect, useState } from 'react';
import {
  INITIAL_HELPER_ITEMS,
  INITIAL_PROFILE,
  buildRoomFromSetup,
} from '@/data/mockData';
import {
  AnswerFormat,
  AuthMode,
  BossStyle,
  Difficulty,
  HelperItem,
  QuizQuestion,
  RaidRoom,
  RanchMonster,
  RanchMotion,
  ReviewItem,
  UserProfile,
} from '@/types';

interface AccountIndexEntry {
  accountKey: string;
  passwordHash: string;
}

interface StoredAccountPayload {
  profile: UserProfile;
  helperItems: HelperItem[];
  rooms: Record<string, RaidRoom>;
  monsters: RanchMonster[];
}

interface SessionRecord {
  authMode: AuthMode;
  accountKey: string;
}

interface AppContextValue {
  hydrated: boolean;
  isLoggedIn: boolean;
  authMode: AuthMode;
  profile: UserProfile;
  loginWithCredentials: (
    nickname: string,
    password: string
  ) => { ok: boolean; isNew?: boolean; error?: string };
  loginAsGuest: () => void;
  upgradeGuestToAccount: (
    nickname: string,
    password: string
  ) => { ok: boolean; error?: string };
  logout: () => void;
  updateNickname: (nickname: string) => void;
  addUnitPoints: (delta: number) => void;
  helperItems: HelperItem[];
  buyHelperItem: (itemId: string) => boolean;
  consumeHelperItem: (itemId: string) => boolean;
  rooms: Record<string, RaidRoom>;
  createRoomFromRaidSetup: (params: {
    customQuestions: QuizQuestion[];
    customKeyPoints?: string[];
    lectureTitle: string;
    pdfFileName: string;
    difficulty: Difficulty;
    format: AnswerFormat;
    timeLimitSec: 10 | 15 | 20;
    overrideBossStyle?: BossStyle;
  }) => RaidRoom;
  getRoomById: (roomId: string) => RaidRoom | null;
  appendRoomQuestions: (roomId: string, questions: QuizQuestion[]) => void;
  monsters: RanchMonster[];
  updateMonsterState: (monsterId: string, state: RanchMotion) => void;
  recordBattleOutcome: (params: {
    room: RaidRoom;
    victory: boolean;
    earnedPt: number;
    wrongQuestions: QuizQuestion[];
  }) => void;
  reviewMonsterSuccess: (monsterId: string, earnedPt?: number) => void;
  soundEnabled: boolean;
  toggleSound: () => void;
}

const AppStoreContext = createContext<AppContextValue | null>(null);

const ACCOUNTS_INDEX_KEY = 'slide_raid_accounts_index_v3';
const ACCOUNT_DATA_PREFIX = 'slide_raid_account_v3_';
const SESSION_KEY = 'slide_raid_session_v3';
const GUEST_DATA_KEY = 'slide_raid_guest_data_v3';
const SOUND_KEY = 'slide_raid_sound_v2';

// 平文パスワードを保存しないための軽量ハッシュ（MVPクライアント認証用）
function hashCredentials(normalizedName: string, password: string): string {
  const input = `sr-salt::${normalizedName}::${password}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < input.length; i++) {
    const ch = input.charCodeAt(i);
    h1 ^= ch;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= ch + (i << 1);
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16)}-${(h2 >>> 0).toString(16)}`;
}

function readAccountsIndex(): Record<string, AccountIndexEntry> {
  try {
    const raw = localStorage.getItem(ACCOUNTS_INDEX_KEY);
    return raw ? (JSON.parse(raw) as Record<string, AccountIndexEntry>) : {};
  } catch {
    return {};
  }
}

function writeAccountsIndex(index: Record<string, AccountIndexEntry>) {
  try {
    localStorage.setItem(ACCOUNTS_INDEX_KEY, JSON.stringify(index));
  } catch {
    // ignore quota error
  }
}

function createInitialPayload(
  uid: string,
  nickname: string,
  authMode: AuthMode
): StoredAccountPayload {
  return {
    profile: {
      ...INITIAL_PROFILE,
      uid,
      nickname,
      authMode,
    },
    helperItems: INITIAL_HELPER_ITEMS.map((item) => ({ ...item })),
    rooms: {},
    monsters: [],
  };
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState<boolean>(false);
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false);
  const [authMode, setAuthMode] = useState<AuthMode>('guest');
  const [accountKey, setAccountKey] = useState<string>('');

  const [profile, setProfile] = useState<UserProfile>(INITIAL_PROFILE);
  const [helperItems, setHelperItems] = useState<HelperItem[]>(INITIAL_HELPER_ITEMS);
  const [rooms, setRooms] = useState<Record<string, RaidRoom>>({});
  const [monsters, setMonsters] = useState<RanchMonster[]>([]);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);

  const applyPayload = (payload: StoredAccountPayload) => {
    setProfile(payload.profile);
    setHelperItems(payload.helperItems);
    setRooms(payload.rooms || {});
    setMonsters(payload.monsters || []);
  };

  // 初回マウント時：保存済みセッションを復元（未ログイン時はログイン画面へ）
  useEffect(() => {
    try {
      const savedSound = localStorage.getItem(SOUND_KEY);
      if (savedSound !== null) {
        setSoundEnabled(savedSound === 'true');
      }

      const rawSession =
        localStorage.getItem(SESSION_KEY) || sessionStorage.getItem(SESSION_KEY);
      if (rawSession) {
        const session = JSON.parse(rawSession) as SessionRecord;
        if (session.authMode === 'account' && session.accountKey) {
          const rawAccount = localStorage.getItem(
            `${ACCOUNT_DATA_PREFIX}${session.accountKey}`
          );
          if (rawAccount) {
            const parsed = JSON.parse(rawAccount) as StoredAccountPayload;
            applyPayload(parsed);
            setAuthMode('account');
            setAccountKey(session.accountKey);
            setIsLoggedIn(true);
          }
        } else if (session.authMode === 'guest') {
          const rawGuest = sessionStorage.getItem(GUEST_DATA_KEY);
          if (rawGuest) {
            const parsed = JSON.parse(rawGuest) as StoredAccountPayload;
            applyPayload(parsed);
            setAuthMode('guest');
            setAccountKey(session.accountKey);
            setIsLoggedIn(true);
          }
        }
      }
    } catch {
      // セッション復元失敗時は未ログインとして開始
    } finally {
      setHydrated(true);
    }
  }, []);

  // ログイン中のデータ自動保存（アカウントは永続、ゲストはタブ内セッションのみ）
  useEffect(() => {
    if (!hydrated || !isLoggedIn) return;
    const payload: StoredAccountPayload = {
      profile,
      helperItems,
      rooms,
      monsters,
    };
    try {
      if (authMode === 'account' && accountKey) {
        localStorage.setItem(
          `${ACCOUNT_DATA_PREFIX}${accountKey}`,
          JSON.stringify(payload)
        );
      } else if (authMode === 'guest') {
        sessionStorage.setItem(GUEST_DATA_KEY, JSON.stringify(payload));
      }
    } catch {
      // ignore quota error
    }
  }, [hydrated, isLoggedIn, authMode, accountKey, profile, helperItems, rooms, monsters]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(SOUND_KEY, String(soundEnabled));
    } catch {
      // ignore
    }
  }, [hydrated, soundEnabled]);

  const loginWithCredentials = (
    nickname: string,
    password: string
  ): { ok: boolean; isNew?: boolean; error?: string } => {
    const trimmedName = nickname.trim().slice(0, 16);
    const trimmedPass = password.trim();
    if (!trimmedName) {
      return { ok: false, error: 'ニックネームを入力してください。' };
    }
    if (trimmedPass.length < 4) {
      return { ok: false, error: 'パスワード（合言葉）は4文字以上で入力してください。' };
    }

    const normalizedKey = trimmedName.toLowerCase();
    const passwordHash = hashCredentials(normalizedKey, trimmedPass);
    const index = readAccountsIndex();
    const existing = index[normalizedKey];

    if (existing) {
      if (existing.passwordHash !== passwordHash) {
        return {
          ok: false,
          error: 'このニックネームは既に登録されています。パスワードを確認してください。',
        };
      }
      let payload: StoredAccountPayload | null = null;
      try {
        const raw = localStorage.getItem(`${ACCOUNT_DATA_PREFIX}${existing.accountKey}`);
        if (raw) payload = JSON.parse(raw) as StoredAccountPayload;
      } catch {
        payload = null;
      }
      const restored =
        payload || createInitialPayload(existing.accountKey, trimmedName, 'account');
      applyPayload(restored);
      setAuthMode('account');
      setAccountKey(existing.accountKey);
      setIsLoggedIn(true);
      sessionStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(GUEST_DATA_KEY);
      localStorage.setItem(
        SESSION_KEY,
        JSON.stringify({ authMode: 'account', accountKey: existing.accountKey })
      );
      return { ok: true, isNew: false };
    }

    // 新規アカウント作成
    const newAccountKey = `acct-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 6)}`;
    const newPayload = createInitialPayload(newAccountKey, trimmedName, 'account');

    index[normalizedKey] = { accountKey: newAccountKey, passwordHash };
    writeAccountsIndex(index);
    localStorage.setItem(
      `${ACCOUNT_DATA_PREFIX}${newAccountKey}`,
      JSON.stringify(newPayload)
    );
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ authMode: 'account', accountKey: newAccountKey })
    );
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(GUEST_DATA_KEY);

    applyPayload(newPayload);
    setAuthMode('account');
    setAccountKey(newAccountKey);
    setIsLoggedIn(true);
    return { ok: true, isNew: true };
  };

  const loginAsGuest = () => {
    const guestId = `guest-${Math.random().toString(36).slice(2, 6)}`;
    const guestPayload = createInitialPayload(guestId, 'ゲスト隊員', 'guest');
    applyPayload(guestPayload);
    setAuthMode('guest');
    setAccountKey(guestId);
    setIsLoggedIn(true);
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ authMode: 'guest', accountKey: guestId })
    );
    sessionStorage.setItem(GUEST_DATA_KEY, JSON.stringify(guestPayload));
  };

  const upgradeGuestToAccount = (
    nickname: string,
    password: string
  ): { ok: boolean; error?: string } => {
    const trimmedName = nickname.trim().slice(0, 16);
    const trimmedPass = password.trim();
    if (!trimmedName) {
      return { ok: false, error: 'ニックネームを入力してください。' };
    }
    if (trimmedPass.length < 4) {
      return { ok: false, error: 'パスワードは4文字以上で入力してください。' };
    }

    const normalizedKey = trimmedName.toLowerCase();
    const index = readAccountsIndex();
    if (index[normalizedKey]) {
      return {
        ok: false,
        error: 'そのニックネームは既に使われています。別の名前をお試しください。',
      };
    }

    const newAccountKey = `acct-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 6)}`;
    const passwordHash = hashCredentials(normalizedKey, trimmedPass);
    const upgradedProfile: UserProfile = {
      ...profile,
      uid: newAccountKey,
      nickname: trimmedName,
      authMode: 'account',
    };
    const payload: StoredAccountPayload = {
      profile: upgradedProfile,
      helperItems,
      rooms,
      monsters,
    };

    index[normalizedKey] = { accountKey: newAccountKey, passwordHash };
    writeAccountsIndex(index);
    localStorage.setItem(`${ACCOUNT_DATA_PREFIX}${newAccountKey}`, JSON.stringify(payload));
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ authMode: 'account', accountKey: newAccountKey })
    );
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(GUEST_DATA_KEY);

    setProfile(upgradedProfile);
    setAuthMode('account');
    setAccountKey(newAccountKey);
    return { ok: true };
  };

  const logout = () => {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(GUEST_DATA_KEY);
    setIsLoggedIn(false);
    setAuthMode('guest');
    setAccountKey('');
  };

  const updateNickname = (nickname: string) => {
    const trimmed = nickname.trim().slice(0, 16);
    if (!trimmed) return;
    setProfile((prev) => ({ ...prev, nickname: trimmed }));
  };

  const addUnitPoints = (delta: number) => {
    setProfile((prev) => ({
      ...prev,
      unitPoints: Math.max(0, prev.unitPoints + delta),
    }));
  };

  const buyHelperItem = (itemId: string): boolean => {
    const target = helperItems.find((i) => i.id === itemId);
    if (!target || profile.unitPoints < target.cost) return false;
    setProfile((prev) => ({ ...prev, unitPoints: prev.unitPoints - target.cost }));
    setHelperItems((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, owned: item.owned + 1 } : item))
    );
    return true;
  };

  const consumeHelperItem = (itemId: string): boolean => {
    const target = helperItems.find((i) => i.id === itemId);
    if (!target || target.owned <= 0) return false;
    setHelperItems((prev) =>
      prev.map((item) => (item.id === itemId ? { ...item, owned: item.owned - 1 } : item))
    );
    return true;
  };

  const createRoomFromRaidSetup = (params: {
    lectureTitle: string;
    customQuestions: QuizQuestion[];
    customKeyPoints?: string[];
    pdfFileName: string;
    difficulty: Difficulty;
    format: AnswerFormat;
    timeLimitSec: 10 | 15 | 20;
    overrideBossStyle?: BossStyle;
  }): RaidRoom => {
    const rand = Math.random().toString(36).slice(2, 6);
    const roomId = `raid-${rand}-${Date.now().toString(36).slice(-2)}`;
    const newRoom = buildRoomFromSetup({
      roomId,
      ...params,
    });
    setRooms((prev) => ({ ...prev, [roomId]: newRoom }));
    return newRoom;
  };

  const getRoomById = (roomId: string): RaidRoom | null => {
    return rooms[roomId] || null;
  };

  // 裏で生成した問題をルームへ追加する（画面を離れた後でも使えるよう関数形式で更新）
  const appendRoomQuestions = (roomId: string, questions: QuizQuestion[]) => {
    setRooms((prev) => {
      const room = prev[roomId];
      if (!room) return prev;
      const seen = new Set(room.questions.map((q) => q.prompt.trim()));
      const added: QuizQuestion[] = [];
      for (const q of questions) {
        const key = q.prompt.trim();
        if (seen.has(key)) continue;
        seen.add(key);
        added.push({ ...q, id: `${roomId}-q${room.questions.length + added.length + 1}` });
      }
      if (added.length === 0) return prev;
      return { ...prev, [roomId]: { ...room, questions: [...room.questions, ...added] } };
    });
  };

  const updateMonsterState = (monsterId: string, state: RanchMotion) => {
    setMonsters((prev) =>
      prev.map((m) =>
        m.id === monsterId
          ? {
              ...m,
              state,
              daysNeglected:
                state === 'rampage' ? 3 : state === 'gone' ? 7 : 0,
            }
          : m
      )
    );
  };

  const recordBattleOutcome = (params: {
    room: RaidRoom;
    victory: boolean;
    earnedPt: number;
    wrongQuestions: QuizQuestion[];
  }) => {
    const { room, victory, earnedPt, wrongQuestions } = params;
    setProfile((prev) => ({
      ...prev,
      totalVictories: victory ? prev.totalVictories + 1 : prev.totalVictories,
      streakDays: victory ? Math.max(1, prev.streakDays + 1) : prev.streakDays,
      unitPoints: prev.unitPoints + earnedPt,
    }));

    if (!victory) return;

    const newWeakItems: ReviewItem[] = (
      wrongQuestions.length > 0 ? wrongQuestions : room.questions.slice(0, 3)
    )
      .slice(0, 3)
      .map((q) => ({
        questionId: q.id,
        monsterId: `mon-${room.boss.style}-${room.roomId}`,
        prompt: q.prompt,
        choices: q.choices,
        correctIndex: q.correctIndex,
        evidence: q.evidence,
        pageNumber: q.pageNumber,
        leitnerBox: 1,
      }));

    setMonsters((prev) => {
      const existing = prev.find((m) => m.lectureTitle === room.lectureTitle);
      if (existing) {
        return prev.map((m) =>
          m.id === existing.id
            ? {
                ...m,
                defeatCount: m.defeatCount + 1,
                state: 'happy',
                daysNeglected: 0,
                weakQuestions: newWeakItems.map((w) => ({ ...w, monsterId: m.id })),
              }
            : m
        );
      }

      const chibiNameMap: Record<string, string> = {
        dragon: 'せいきたん',
        golem: 'あるごくん',
        ghost: 'わりこみん',
        slime: 'かそうちゃん',
      };
      const baseName = chibiNameMap[room.boss.style] || 'ちびボス';
      const newMonster: RanchMonster = {
        id: `mon-${room.roomId}`,
        name:
          prev.some((m) => m.name === baseName) && room.lectureTitle
            ? `${baseName}（${room.lectureTitle.slice(0, 8)}）`
            : baseName,
        title: `元・${room.boss.name}`,
        lectureTitle: room.lectureTitle,
        style: room.boss.style,
        color: room.boss.color,
        accentColor: room.boss.accentColor,
        state: 'happy',
        daysNeglected: 0,
        defeatCount: 1,
        leitnerBox: 2,
        keyPoints: room.boss.keyPoints,
        weakQuestions: newWeakItems,
      };
      return [newMonster, ...prev];
    });
  };

  const reviewMonsterSuccess = (monsterId: string, earnedPt = 80) => {
    setProfile((prev) => ({
      ...prev,
      unitPoints: prev.unitPoints + earnedPt,
      streakDays: prev.streakDays + 1,
    }));
    setMonsters((prev) =>
      prev.map((m) =>
        m.id === monsterId
          ? {
              ...m,
              state: 'happy',
              daysNeglected: 0,
              leitnerBox: Math.min(5, m.leitnerBox + 1),
              weakQuestions: m.weakQuestions.map((wq) => ({
                ...wq,
                leitnerBox: Math.min(5, wq.leitnerBox + 1),
              })),
            }
          : m
      )
    );
  };

  const toggleSound = () => setSoundEnabled((prev) => !prev);

  return (
    <AppStoreContext.Provider
      value={{
        hydrated,
        isLoggedIn,
        authMode,
        profile,
        loginWithCredentials,
        loginAsGuest,
        upgradeGuestToAccount,
        logout,
        updateNickname,
        addUnitPoints,
        helperItems,
        buyHelperItem,
        consumeHelperItem,
        rooms,
        createRoomFromRaidSetup,
        getRoomById,
        appendRoomQuestions,
        monsters,
        updateMonsterState,
        recordBattleOutcome,
        reviewMonsterSuccess,
        soundEnabled,
        toggleSound,
      }}
    >
      {children}
    </AppStoreContext.Provider>
  );
}

export function useAppStore(): AppContextValue {
  const ctx = useContext(AppStoreContext);
  if (!ctx) {
    throw new Error('useAppStore must be used within AppProvider');
  }
  return ctx;
}
