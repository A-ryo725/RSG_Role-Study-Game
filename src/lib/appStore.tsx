'use client';

import React, {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  onAuthStateChanged,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import { mergeOnlineRanchMonsters, withoutLegacyInitialMonsters } from '@/lib/ranchMerge';
import { subscribeSharedOnlineRanch } from '@/lib/firebase/rooms';
import {
  getFirebaseClient,
  hasFirebaseConfiguration,
} from '@/lib/firebase/client';
import {
  getAuthErrorMessage,
  linkGuestEmail,
  registerEmail,
  resetEmailPassword,
  signInEmail,
  signInGoogle,
  signInGuest,
  validateNickname,
  type AuthResult,
} from '@/lib/firebase/auth';
import {
  INITIAL_HELPER_ITEMS,
  INITIAL_PROFILE,
  INITIAL_RANCH_MONSTERS,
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
  RanchWordItem,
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
  dismissedMonsterIds?: string[];
}

interface SessionRecord {
  authMode: AuthMode;
  accountKey: string;
}

export type LoginMethod = 'email' | 'google' | 'nickname';

interface AppContextValue {
  firebaseEnabled: boolean;
  authBusy: boolean;
  authError: string | null;
  loginWithEmail: (email: string, password: string) => Promise<AuthResult>;
  registerWithEmail: (
    email: string,
    password: string,
    nickname: string
  ) => Promise<AuthResult>;
  loginWithGoogle: () => Promise<AuthResult>;
  /** ゲスト中でも連携せず、既存のGoogleアカウントへ切り替えてログインする */
  loginWithGoogleAccount: () => Promise<AuthResult>;
  resetPassword: (email: string) => Promise<AuthResult>;
  hydrated: boolean;
  isLoggedIn: boolean;
  authMode: AuthMode;
  /** 現在のログイン方法（ゲスト・未ログインは null） */
  loginMethod: LoginMethod | null;
  profile: UserProfile;
  loginWithCredentials: (
    nickname: string,
    password: string
  ) => { ok: boolean; isNew?: boolean; error?: string };
  loginAsGuest: () => Promise<AuthResult>;
  upgradeGuestToAccount: (
    nickname: string,
    password: string,
    email?: string
  ) => Promise<AuthResult>;
  logout: () => Promise<AuthResult>;
  updateNickname: (nickname: string) => Promise<AuthResult>;
  /** プレイヤーアイコン（背景色 id・カスタム画像）を変更する */
  updateAvatar: (emoji: string, colorId: string, imageDataUrl?: string | null) => void;
  addUnitPoints: (delta: number) => void;
  spendUnitPoints: (cost: number) => boolean;
  helperItems: HelperItem[];
  buyHelperItem: (itemId: string) => boolean;
  consumeHelperItem: (itemId: string) => boolean;
  rooms: Record<string, RaidRoom>;
  createRoomFromRaidSetup: (params: {
    customQuestions: QuizQuestion[];
    customKeyPoints?: string[];
    customRanchWords?: RanchWordItem[];
    lectureTitle: string;
    pdfFileName: string;
    difficulty: Difficulty;
    format: AnswerFormat;
    timeLimitSec: 10 | 15 | 20;
    overrideBossStyle?: BossStyle;
  }) => RaidRoom;
  getRoomById: (roomId: string) => RaidRoom | null;
  appendRoomQuestions: (roomId: string, questions: QuizQuestion[]) => void;
  updateRoomExtras: (
    roomId: string,
    extras: { keyPoints?: string[]; ranchWords?: RanchWordItem[] }
  ) => void;
  monsters: RanchMonster[];
  updateMonsterState: (monsterId: string, state: RanchMotion) => void;
  toggleMonsterFavorite: (monsterId: string) => void;
  deleteMonster: (monsterId: string) => void;
  recordBattleOutcome: (params: {
    room: RaidRoom;
    victory: boolean;
    earnedPt: number;
    wrongQuestions: QuizQuestion[];
  }) => void;
  reviewMonsterSuccess: (monsterId: string, earnedPt?: number) => void;
  feedMonster: (
    monsterId: string,
    boostLevel?: number
  ) => { nextBox: number; reachedMax: boolean };
  soundEnabled: boolean;
  toggleSound: () => void;
}

const AppStoreContext = createContext<AppContextValue | null>(null);

const ACCOUNTS_INDEX_KEY = 'slide_raid_accounts_index_v3';
const ACCOUNT_DATA_PREFIX = 'slide_raid_account_v3_';
const SESSION_KEY = 'slide_raid_session_v3';
const GUEST_DATA_KEY = 'slide_raid_guest_data_v3';
const SOUND_KEY = 'slide_raid_sound_v2';
const FIREBASE_DATA_PREFIX = `slide_raid_firebase_v1_${process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID}_`;

// デモ専用。本番認証には使わず、Firebase Authに本人確認を任せる。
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

function cloneInitialMonsters(): RanchMonster[] {
  return INITIAL_RANCH_MONSTERS.map((m) => ({
    ...m,
    keyPoints: [...m.keyPoints],
    weakQuestions: m.weakQuestions.map((wq) => ({
      ...wq,
      choices: [...wq.choices],
    })),
  }));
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
    monsters: cloneInitialMonsters(),
    dismissedMonsterIds: [],
  };
}

export function AppProvider({ children }: { children: React.ReactNode }) {
  const firebaseEnabled = hasFirebaseConfiguration;
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const operationInProgress = useRef(false);
  const activeFirebaseUid = useRef<string | null>(null);
  const [hydrated, setHydrated] = useState<boolean>(false);
  const [isLoggedIn, setIsLoggedIn] = useState<boolean>(false);
  const [authMode, setAuthMode] = useState<AuthMode>('guest');
  const [accountKey, setAccountKey] = useState<string>('');
  const [firebaseLoginMethod, setFirebaseLoginMethod] =
    useState<LoginMethod | null>(null);

  const [profile, setProfile] = useState<UserProfile>(INITIAL_PROFILE);
  const [helperItems, setHelperItems] = useState<HelperItem[]>(INITIAL_HELPER_ITEMS);
  const [rooms, setRooms] = useState<Record<string, RaidRoom>>({});
  const [monsters, setMonsters] = useState<RanchMonster[]>(() =>
    cloneInitialMonsters()
  );
  const [dismissedMonsterIds, setDismissedMonsterIds] = useState<string[]>([]);
  const dismissedIdsRef = useRef<string[]>([]);
  dismissedIdsRef.current = dismissedMonsterIds;
  const [soundEnabled, setSoundEnabled] = useState<boolean>(true);

  const applyPayload = (payload: StoredAccountPayload) => {
    setProfile(payload.profile);
    setHelperItems(payload.helperItems);
    setRooms(payload.rooms || {});
    setMonsters(
      Array.isArray(payload.monsters)
        ? withoutLegacyInitialMonsters(payload.monsters)
        : cloneInitialMonsters()
    );
    setDismissedMonsterIds(
      Array.isArray(payload.dismissedMonsterIds)
        ? payload.dismissedMonsterIds
        : []
    );
  };

  const applyFirebaseUser = (user: User | null) => {
    if (!user) {
      activeFirebaseUid.current = null;
      setIsLoggedIn(false);
      setAccountKey('');
      setAuthMode('guest');
      setFirebaseLoginMethod(null);
      applyPayload(createInitialPayload('', 'ゲスト隊員', 'guest'));
    } else {
      const mode = user.isAnonymous ? 'guest' : 'account';
      const providers = user.providerData.map((p) => p.providerId);
      setFirebaseLoginMethod(
        user.isAnonymous
          ? null
          : providers.includes('google.com')
            ? 'google'
            : providers.includes('password')
              ? 'email'
              : null
      );
      // Googleの実名をそのままゲーム内の表示名にしない。
      const remoteNickname = user.providerData.some(
        (p) => p.providerId === 'password'
      )
        ? user.displayName?.trim().slice(0, 16)
        : undefined;
      if (activeFirebaseUid.current !== user.uid) {
        let payload = createInitialPayload(
          user.uid,
          remoteNickname || (user.isAnonymous ? 'ゲスト隊員' : '冒険者'),
          mode
        );
        try {
          const raw = localStorage.getItem(
            `${FIREBASE_DATA_PREFIX}${user.uid}`
          );
          if (raw) {
            const saved = JSON.parse(raw) as StoredAccountPayload;
            if (
              saved?.profile &&
              typeof saved.profile.nickname === 'string' &&
              Array.isArray(saved.helperItems) &&
              Array.isArray(saved.monsters) &&
              saved.rooms &&
              typeof saved.rooms === 'object'
            ) {
              payload = saved;
            }
          }
        } catch {
          // ローカル保存が壊れていてもFirebaseの認証状態は復元する。
        }
        applyPayload({
          ...payload,
          profile: {
            ...payload.profile,
            uid: user.uid,
            authMode: mode,
            nickname: remoteNickname || payload.profile.nickname,
          },
        });
      } else {
        // 匿名→正式アカウントは同じUIDなので、進行中のゲームデータを読み直さない。
        setProfile((prev) => ({
          ...prev,
          uid: user.uid,
          authMode: mode,
          nickname: remoteNickname || prev.nickname,
        }));
      }
      activeFirebaseUid.current = user.uid;
      setAccountKey(user.uid);
      setAuthMode(mode);
      setIsLoggedIn(true);
    }
    setHydrated(true);
  };

  const runAuth = async (action: () => Promise<void>): Promise<AuthResult> => {
    if (operationInProgress.current)
      return { ok: false, error: '認証処理中です。少しお待ちください。' };
    operationInProgress.current = true;
    setAuthBusy(true);
    setAuthError(null);
    try {
      await action();
      return { ok: true };
    } catch (error) {
      const message = getAuthErrorMessage(error);
      setAuthError(message);
      return { ok: false, error: message };
    } finally {
      operationInProgress.current = false;
      setAuthBusy(false);
    }
  };

  // 初回マウント時：保存済みセッションを復元（未ログイン時はログイン画面へ）
  useEffect(() => {
    if (firebaseEnabled) {
      try {
        const savedSound = localStorage.getItem(SOUND_KEY);
        if (savedSound !== null) setSoundEnabled(savedSound === 'true');
      } catch {
        /* ストレージが無効でも認証は続行する。 */
      }
      try {
        const { auth } = getFirebaseClient();
        return onAuthStateChanged(auth, applyFirebaseUser, (error) => {
          setAuthError(getAuthErrorMessage(error));
          setHydrated(true);
        });
      } catch (error) {
        setAuthError(getAuthErrorMessage(error));
        setHydrated(true);
      }
      return;
    }
    try {
      const savedSound = localStorage.getItem(SOUND_KEY);
      if (savedSound !== null) {
        setSoundEnabled(savedSound === 'true');
      }

      const rawSession =
        localStorage.getItem(SESSION_KEY) ||
        sessionStorage.getItem(SESSION_KEY);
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
  // 連続した状態更新でメインスレッドを止めないよう 300ms デバウンスしつつ、離脱時は即時保存する
  useEffect(() => {
    if (!hydrated || !isLoggedIn) return;
    const persist = () => {
      const payload: StoredAccountPayload = {
        profile,
        helperItems,
        rooms,
        monsters,
        dismissedMonsterIds,
      };
      try {
        if (firebaseEnabled && accountKey) {
          localStorage.setItem(
            `${FIREBASE_DATA_PREFIX}${accountKey}`,
            JSON.stringify(payload)
          );
        } else if (authMode === 'account' && accountKey) {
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
    };

    const timer = window.setTimeout(persist, 300);
    const flush = () => {
      window.clearTimeout(timer);
      persist();
    };
    window.addEventListener('pagehide', flush);
    window.addEventListener('beforeunload', flush);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('beforeunload', flush);
    };
  }, [
    hydrated,
    isLoggedIn,
    authMode,
    accountKey,
    profile,
    helperItems,
    rooms,
    monsters,
    dismissedMonsterIds,
    firebaseEnabled,
  ]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(SOUND_KEY, String(soundEnabled));
    } catch {
      // ignore
    }
  }, [hydrated, soundEnabled]);

  // オンラインレイド討伐で保存された仲間を、牧場（ソロ・オンライン統合）へ自動で合流させる
  useEffect(() => {
    if (!hydrated || !firebaseEnabled || !isLoggedIn || !profile.uid) return;
    let active = true;
    try {
      const stop = subscribeSharedOnlineRanch(profile.uid, (snap) => {
        if (!active || snap.loading || snap.error) return;
        if (snap.monsters.length > 0) {
          const dismissedSet = new Set(dismissedIdsRef.current);
          setMonsters((prev) =>
            mergeOnlineRanchMonsters(prev, snap.monsters, dismissedSet)
          );
        }
      });
      return () => {
        active = false;
        stop();
      };
    } catch {
      return;
    }
  }, [hydrated, firebaseEnabled, isLoggedIn, profile.uid]);

  const loginWithCredentials = (
    nickname: string,
    password: string
  ): { ok: boolean; isNew?: boolean; error?: string } => {
    if (firebaseEnabled)
      return {
        ok: false,
        error: 'Firebase設定時はメールまたはGoogleでログインしてください。',
      };
    const trimmedName = nickname.trim().slice(0, 16);
    const trimmedPass = password.trim();
    if (!trimmedName) {
      return { ok: false, error: 'ニックネームを入力してください。' };
    }
    if (trimmedPass.length < 4) {
      return {
        ok: false,
        error: 'パスワード（合言葉）は4文字以上で入力してください。',
      };
    }

    const normalizedKey = trimmedName.toLowerCase();
    const passwordHash = hashCredentials(normalizedKey, trimmedPass);
    const index = readAccountsIndex();
    const existing = index[normalizedKey];

    if (existing) {
      if (existing.passwordHash !== passwordHash) {
        return {
          ok: false,
          error:
            'このニックネームは既に登録されています。パスワードを確認してください。',
        };
      }
      let payload: StoredAccountPayload | null = null;
      try {
        const raw = localStorage.getItem(
          `${ACCOUNT_DATA_PREFIX}${existing.accountKey}`
        );
        if (raw) payload = JSON.parse(raw) as StoredAccountPayload;
      } catch {
        payload = null;
      }
      const restored =
        payload ||
        createInitialPayload(existing.accountKey, trimmedName, 'account');
      applyPayload(restored);
      setAuthMode('account');
      setAccountKey(existing.accountKey);
      setIsLoggedIn(true);
      sessionStorage.removeItem(SESSION_KEY);
      sessionStorage.removeItem(GUEST_DATA_KEY);
      localStorage.setItem(
        SESSION_KEY,
        JSON.stringify({
          authMode: 'account',
          accountKey: existing.accountKey,
        })
      );
      return { ok: true, isNew: false };
    }

    // 新規アカウント作成
    const newAccountKey = `acct-${Date.now().toString(36)}-${Math.random()
      .toString(36)
      .slice(2, 6)}`;
    const newPayload = createInitialPayload(
      newAccountKey,
      trimmedName,
      'account'
    );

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

  const demoLoginAsGuest = () => {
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

  const demoUpgradeGuestToAccount = (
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
        error:
          'そのニックネームは既に使われています。別の名前をお試しください。',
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
    localStorage.setItem(
      `${ACCOUNT_DATA_PREFIX}${newAccountKey}`,
      JSON.stringify(payload)
    );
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

  const demoLogout = () => {
    localStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(SESSION_KEY);
    sessionStorage.removeItem(GUEST_DATA_KEY);
    setIsLoggedIn(false);
    setAuthMode('guest');
    setAccountKey('');
  };

  const demoUpdateNickname = (nickname: string) => {
    const trimmed = nickname.trim().slice(0, 16);
    if (!trimmed) return;
    setProfile((prev) => ({ ...prev, nickname: trimmed }));
  };

  const loginWithEmail = (email: string, password: string) =>
    runAuth(async () => {
      if (!firebaseEnabled)
        throw new Error('メール認証にはFirebaseの設定が必要です。');
      applyFirebaseUser(
        await signInEmail(getFirebaseClient().auth, email, password)
      );
    });

  const registerWithEmail = (
    email: string,
    password: string,
    nickname: string
  ) =>
    runAuth(async () => {
      if (!firebaseEnabled)
        throw new Error('メール認証にはFirebaseの設定が必要です。');
      applyFirebaseUser(
        await registerEmail(getFirebaseClient().auth, email, password, nickname)
      );
    });

  const loginWithGoogle = () =>
    runAuth(async () => {
      if (!firebaseEnabled)
        throw new Error('GoogleログインにはFirebaseの設定が必要です。');
      const { auth } = getFirebaseClient();
      applyFirebaseUser(
        await signInGoogle(auth, Boolean(auth.currentUser?.isAnonymous))
      );
    });

  const loginWithGoogleAccount = () =>
    runAuth(async () => {
      if (!firebaseEnabled)
        throw new Error('GoogleログインにはFirebaseの設定が必要です。');
      applyFirebaseUser(await signInGoogle(getFirebaseClient().auth, false));
    });

  const loginAsGuest = () =>
    runAuth(async () => {
      if (firebaseEnabled)
        applyFirebaseUser(await signInGuest(getFirebaseClient().auth));
      else demoLoginAsGuest();
    });

  const upgradeGuestToAccount = (
    nickname: string,
    password: string,
    email?: string
  ) =>
    runAuth(async () => {
      if (firebaseEnabled) {
        applyFirebaseUser(
          await linkGuestEmail(
            getFirebaseClient().auth,
            email || '',
            password,
            nickname
          )
        );
      } else {
        const result = demoUpgradeGuestToAccount(nickname, password);
        if (!result.ok) throw new Error(result.error);
      }
    });

  const resetPassword = (email: string) =>
    runAuth(async () => {
      if (!firebaseEnabled)
        throw new Error('パスワード再設定にはFirebaseの設定が必要です。');
      await resetEmailPassword(getFirebaseClient().auth, email);
    });

  const logout = () =>
    runAuth(async () => {
      if (firebaseEnabled) {
        await signOut(getFirebaseClient().auth);
        applyFirebaseUser(null);
      } else demoLogout();
    });

  const updateNickname = (nickname: string) =>
    runAuth(async () => {
      const name = validateNickname(nickname);
      if (firebaseEnabled) {
        const user = getFirebaseClient().auth.currentUser;
        if (!user) throw new Error('ログインしてから変更してください。');
        await updateProfile(user, { displayName: name });
        setProfile((prev) => ({ ...prev, nickname: name }));
      } else demoUpdateNickname(name);
    });

  const updateAvatar = (
    emoji: string,
    colorId: string,
    imageDataUrl?: string | null
  ) => {
    setProfile((prev) => ({
      ...prev,
      avatarEmoji: emoji,
      avatarColor: colorId,
      ...(imageDataUrl !== undefined
        ? { avatarImage: imageDataUrl ?? undefined }
        : {}),
    }));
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
    setProfile((prev) => ({
      ...prev,
      unitPoints: prev.unitPoints - target.cost,
    }));
    setHelperItems((prev) =>
      prev.map((item) =>
        item.id === itemId ? { ...item, owned: item.owned + 1 } : item
      )
    );
    return true;
  };

  const consumeHelperItem = (itemId: string): boolean => {
    const target = helperItems.find((i) => i.id === itemId);
    if (!target || target.owned <= 0) return false;
    setHelperItems((prev) =>
      prev.map((item) =>
        item.id === itemId ? { ...item, owned: item.owned - 1 } : item
      )
    );
    return true;
  };

  const createRoomFromRaidSetup = (params: {
    lectureTitle: string;
    customQuestions: QuizQuestion[];
    customKeyPoints?: string[];
    customRanchWords?: RanchWordItem[];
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

  // 裏で生成した3行まとめ・牧場ワードをルームのボス情報へ反映する
  const updateRoomExtras = (
    roomId: string,
    extras: { keyPoints?: string[]; ranchWords?: RanchWordItem[] }
  ) => {
    const hasKeyPoints = Boolean(extras.keyPoints && extras.keyPoints.length > 0);
    const hasRanchWords = Boolean(extras.ranchWords && extras.ranchWords.length > 0);
    if (!hasKeyPoints && !hasRanchWords) return;
    setRooms((prev) => {
      const room = prev[roomId];
      if (!room) return prev;
      return {
        ...prev,
        [roomId]: {
          ...room,
          boss: {
            ...room.boss,
            ...(hasKeyPoints ? { keyPoints: extras.keyPoints! } : {}),
            ...(hasRanchWords ? { ranchWords: extras.ranchWords! } : {}),
          },
        },
      };
    });
  };

  const updateMonsterState = (monsterId: string, state: RanchMotion) => {
    setMonsters((prev) =>
      prev.map((m) =>
        m.id === monsterId
          ? {
              ...m,
              state,
              daysNeglected: state === 'rampage' ? 3 : state === 'gone' ? 7 : 0,
            }
          : m
      )
    );
  };

  const toggleMonsterFavorite = (monsterId: string) => {
    setMonsters((prev) =>
      prev.map((m) =>
        m.id === monsterId ? { ...m, favorite: !m.favorite } : m
      )
    );
  };

  const deleteMonster = (monsterId: string) => {
    setMonsters((prev) => prev.filter((m) => m.id !== monsterId));
    setDismissedMonsterIds((prev) =>
      prev.includes(monsterId) ? prev : [...prev, monsterId]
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
      // 同じ講義でもボスの種類が違えば別の仲間として足す（図鑑に新しい種類を記録するため）
      const existing = prev.find(
        (m) => m.lectureTitle === room.lectureTitle && m.style === room.boss.style
      );
      if (existing) {
        return prev.map((m) =>
          m.id === existing.id
            ? {
                ...m,
                defeatCount: m.defeatCount + 1,
                state: 'happy',
                daysNeglected: 0,
                keyPoints: room.boss.keyPoints,
                ranchWords:
                  room.boss.ranchWords && room.boss.ranchWords.length > 0
                    ? room.boss.ranchWords
                    : m.ranchWords,
                weakQuestions: newWeakItems.map((w) => ({
                  ...w,
                  monsterId: m.id,
                })),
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
        ranchWords: room.boss.ranchWords || [],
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

  const spendUnitPoints = (cost: number): boolean => {
    if (cost <= 0 || profile.unitPoints < cost) return false;
    setProfile((prev) => ({
      ...prev,
      unitPoints: Math.max(0, prev.unitPoints - cost),
    }));
    return true;
  };

  const feedMonster = (
    monsterId: string,
    boostLevel = 1
  ): { nextBox: number; reachedMax: boolean } => {
    const target = monsters.find((m) => m.id === monsterId);
    const prevBox = target?.leitnerBox ?? 1;
    const nextBox = Math.min(5, prevBox + Math.max(1, boostLevel));
    const reachedMax = prevBox < 5 && nextBox >= 5;

    setMonsters((prev) =>
      prev.map((m) =>
        m.id === monsterId
          ? {
              ...m,
              state: 'happy',
              daysNeglected: 0,
              leitnerBox: Math.min(5, m.leitnerBox + Math.max(1, boostLevel)),
            }
          : m
      )
    );

    return { nextBox, reachedMax };
  };

  const toggleSound = () => setSoundEnabled((prev) => !prev);

  const contextValue = useMemo<AppContextValue>(
    () => ({
      firebaseEnabled,
      authBusy,
      authError,
      loginWithEmail,
      registerWithEmail,
      loginWithGoogle,
      loginWithGoogleAccount,
      resetPassword,
      hydrated,
      isLoggedIn,
      authMode,
      loginMethod: firebaseEnabled
        ? firebaseLoginMethod
        : authMode === 'account'
          ? 'nickname'
          : null,
      profile,
      loginWithCredentials,
      loginAsGuest,
      upgradeGuestToAccount,
      logout,
      updateNickname,
      updateAvatar,
      addUnitPoints,
      spendUnitPoints,
      helperItems,
      buyHelperItem,
      consumeHelperItem,
      rooms,
      createRoomFromRaidSetup,
      getRoomById,
      appendRoomQuestions,
      updateRoomExtras,
      monsters,
      updateMonsterState,
      toggleMonsterFavorite,
      deleteMonster,
      recordBattleOutcome,
      reviewMonsterSuccess,
      feedMonster,
      soundEnabled,
      toggleSound,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      firebaseEnabled,
      authBusy,
      authError,
      hydrated,
      isLoggedIn,
      authMode,
      firebaseLoginMethod,
      accountKey,
      profile,
      helperItems,
      rooms,
      monsters,
      soundEnabled,
    ]
  );

  return (
    <AppStoreContext.Provider value={contextValue}>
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
