'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { PrefetchKind } from 'next/dist/client/components/router-reducer/router-reducer-types';
import {
  AlertTriangle,
  CalendarDays,
  Clock,
  Flame,
  Plus,
  RotateCcw,
  Save,
  Settings,
  Sparkles,
  Swords,
  Trash2,
  Trophy,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAppStore } from '@/lib/appStore';
import { getBossAssetUrls } from '@/lib/bossAssets';
import { playSfx } from '@/lib/sound';
import { AuthForm } from '@/components/AuthForm';
import { OnlineShopSection } from '@/components/OnlineShopSection';
import { LevelBar } from '@/components/LevelBar';
import { useOnlineWallet } from '@/lib/firebase/useOnlineWallet';
import { useRanchOverview } from '@/lib/firebase/useOnlineRanch';
import {
  RpgCrestIcon,
  RpgCrystalShopIcon,
  RpgGrimoireIcon,
  RpgRanchIcon,
} from '@/components/RpgIcons';
import { setAudioVolume, useAudioVolumes } from '@/lib/audioSettings';
import {
  resizeAvatarImageFile,
  resolveAvatar,
  resolveAvatarImage,
} from '@/lib/avatar';
import { HELPER_ITEM_IMAGES, helperItemText } from '@/lib/itemImages';
import {
  preloadRanchAssets,
  preloadRanchSceneModule,
} from '@/components/three/ranchPreload';
import {
  EMPTY_FOOD_INVENTORY,
  RANCH_FOODS,
  RANCH_FOOD_STORAGE_KEY,
  RANCH_FOOD_UPDATED_EVENT,
  RanchFoodDef,
  RanchFoodInventory,
  addRanchFood,
  loadRanchFoodInventory,
} from '@/lib/ranchFood';
import { RanchMonster } from '@/types';

interface ExamSchedule {
  id: string;
  subject: string;
  date: string; // YYYY-MM-DD
}

// ホーム → レイド準備画面のフェードアウト時間（ミリ秒）。duration-300 と合わせる
const RAID_FADE_MS = 300;
// 牧場ボタンに触れたとき、ページデータの通信を先に出すため .glb の先読みを少しだけ後ろにずらす（ミリ秒）
const RANCH_GLB_PRELOAD_DELAY_MS = 50;
const EXAM_STORAGE_PREFIX = 'slide_raid_exams_v1_';
const WEEKDAY_JA = ['日', '月', '火', '水', '木', '金', '土'] as const;

function formatLocalDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addDays(base: Date, offset: number): Date {
  return new Date(base.getFullYear(), base.getMonth(), base.getDate() + offset);
}

function getDaysUntil(dateStr: string, today: Date): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return 0;
  const target = new Date(y, m - 1, d);
  const base = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((target.getTime() - base.getTime()) / (1000 * 60 * 60 * 24));
}

function formatDisplayDate(dateStr: string): string {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return dateStr;
  const dt = new Date(y, m - 1, d);
  return `${y}/${m}/${d}（${WEEKDAY_JA[dt.getDay()]}）`;
}

// 以前は初回表示時にデモ用の試験日程（id が exam-default- で始まる2件）を自動で入れていた。
// 自動投入はやめ、保存済みのデモ用データも読み込み時に取り除く。
const LEGACY_DEFAULT_EXAM_ID_PREFIX = 'exam-default-';

function removeLegacyDefaultExams(exams: ExamSchedule[]): ExamSchedule[] {
  return exams.filter(
    (exam) => !String(exam?.id ?? '').startsWith(LEGACY_DEFAULT_EXAM_ID_PREFIX)
  );
}

function normalizeSubjectCore(text: string): string {
  return text
    .toLowerCase()
    .replace(/(期末試験|中間試験|確認テスト|小テスト|実技試験|試験|テスト)/g, '')
    .replace(/[\s　:：・\-―_()（）【】]/g, '')
    .trim();
}

function findMatchingUpcomingExam(
  monster: RanchMonster,
  exams: ExamSchedule[],
  today: Date
): { exam: ExamSchedule; daysLeft: number } | null {
  const lectureNorm = normalizeSubjectCore(monster.lectureTitle || '');
  const nameNorm = normalizeSubjectCore(monster.name || '');

  const matched = exams
    .map((exam) => ({ exam, daysLeft: getDaysUntil(exam.date, today) }))
    .filter(({ exam, daysLeft }) => {
      if (daysLeft < 0) return false;
      const examNorm = normalizeSubjectCore(exam.subject);
      if (!examNorm) return false;
      const hitLecture =
        lectureNorm.length > 0 &&
        (lectureNorm.includes(examNorm) || examNorm.includes(lectureNorm));
      const hitName =
        nameNorm.length >= 2 &&
        (nameNorm.includes(examNorm) || examNorm.includes(nameNorm));
      return hitLecture || hitName;
    })
    .sort((a, b) => a.daysLeft - b.daysLeft);

  return matched[0] ?? null;
}

function calcRetention(monster: RanchMonster): {
  percent: number;
  stars: string;
  barClass: string;
} {
  const base = Math.max(1, Math.min(5, monster.leitnerBox)) * 20;
  const delta =
    monster.state === 'happy'
      ? 10
      : monster.state === 'rampage'
      ? -10
      : monster.state === 'gone'
      ? -15
      : 0;
  const percent = Math.max(5, Math.min(100, base + delta));
  const filled = Math.max(0, Math.min(5, Math.round(percent / 20)));
  const stars = `${'★'.repeat(filled)}${'☆'.repeat(5 - filled)}`;
  const barClass =
    monster.state === 'gone'
      ? 'from-slate-500 to-slate-400'
      : monster.state === 'rampage'
      ? 'from-rose-600 to-orange-500'
      : percent >= 80
      ? 'from-emerald-600 to-emerald-400'
      : 'from-amber-500 to-amber-300';
  return { percent, stars, barClass };
}

function HomePageContent() {
  const router = useRouter();
  const [isLeavingToRaid, setIsLeavingToRaid] = useState(false);
  const searchParams = useSearchParams();
  const modalParam = searchParams.get('modal');

  const {
    authMode,
    loginMethod,
    profile,
    firebaseEnabled,
    authBusy,
    updateNickname,
    updateAvatar,
    logout,
    helperItems,
    buyHelperItem,
    spendUnitPoints,
    monsters,
    soundEnabled,
    toggleSound,
  } = useAppStore();
  // レベルはオンライン対戦のEXP（Firestore）から計算する。読めない間（未ログイン等）は表示しない。
  const { wallet: onlineWallet } = useOnlineWallet();
  // オンライン対戦の討伐はソロの totalVictories に入らないため、オンライン牧場の討伐回数を足す
  const { online } = useRanchOverview();
  const victories = online.reduce((sum, m) => sum + m.defeatCount, profile.totalVictories);

  const today = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  const [activeModal, setActiveModal] = useState<'shop' | 'save' | 'exams' | 'settings' | null>(
    () => (modalParam === 'shop' ? 'shop' : null)
  );
  const [purchaseToast, setPurchaseToast] = useState<string | null>(null);
  const [foodInventory, setFoodInventory] = useState<RanchFoodInventory>(() => ({
    ...EMPTY_FOOD_INVENTORY,
  }));

  useEffect(() => {
    const syncFood = () => setFoodInventory(loadRanchFoodInventory());
    syncFood();
    const onStorage = (e: StorageEvent) => {
      if (!e.key || e.key === RANCH_FOOD_STORAGE_KEY) syncFood();
    };
    window.addEventListener(RANCH_FOOD_UPDATED_EVENT, syncFood);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener(RANCH_FOOD_UPDATED_EVENT, syncFood);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  // 試験日程（profile.uid ごとに localStorage 永続化）
  const [exams, setExams] = useState<ExamSchedule[]>([]);
  const [examsLoadedUid, setExamsLoadedUid] = useState<string>('');
  const [newExamSubject, setNewExamSubject] = useState('');
  const [newExamDate, setNewExamDate] = useState(() =>
    formatLocalDate(addDays(today, 7))
  );

  useEffect(() => {
    if (!profile.uid) return;
    try {
      const raw = localStorage.getItem(`${EXAM_STORAGE_PREFIX}${profile.uid}`);
      if (raw) {
        const parsed = JSON.parse(raw) as ExamSchedule[];
        if (Array.isArray(parsed)) {
          setExams(removeLegacyDefaultExams(parsed));
          setExamsLoadedUid(profile.uid);
          return;
        }
      }
      setExams([]);
      setExamsLoadedUid(profile.uid);
    } catch {
      setExams([]);
      setExamsLoadedUid(profile.uid);
    }
  }, [profile.uid]);

  useEffect(() => {
    if (!profile.uid || examsLoadedUid !== profile.uid) return;
    try {
      localStorage.setItem(
        `${EXAM_STORAGE_PREFIX}${profile.uid}`,
        JSON.stringify(exams)
      );
    } catch {
      // ignore quota error
    }
  }, [exams, profile.uid, examsLoadedUid]);

  const sortedExams = useMemo(() => {
    const upcoming = exams
      .filter((e) => getDaysUntil(e.date, today) >= 0)
      .sort((a, b) => a.date.localeCompare(b.date));
    const past = exams
      .filter((e) => getDaysUntil(e.date, today) < 0)
      .sort((a, b) => b.date.localeCompare(a.date));
    return [...upcoming, ...past];
  }, [exams, today]);

  const primaryExam = sortedExams[0] ?? null;
  const secondaryExams = sortedExams.slice(1);

  // 直近7日間の学習カレンダー（6日前 〜 今日）
  const weeklyDays = useMemo(() => {
    const activeCount = Math.max(1, Math.min(7, profile.streakDays));
    return Array.from({ length: 7 }, (_, idx) => {
      const offset = idx - 6; // -6 .. 0
      const d = addDays(today, offset);
      const daysAgo = -offset;
      const isToday = offset === 0;
      const achieved = daysAgo < activeCount;
      return {
        key: formatLocalDate(d),
        monthDay: `${d.getMonth() + 1}/${d.getDate()}`,
        weekday: WEEKDAY_JA[d.getDay()],
        isToday,
        achieved,
      };
    });
  }, [today, profile.streakDays]);

  useEffect(() => {
    if (modalParam === 'shop') {
      setActiveModal('shop');
    }
  }, [modalParam]);

  const closeModal = () => {
    setActiveModal(null);
    if (modalParam === 'shop') {
      router.replace('/', { scroll: false });
    }
  };

  const rampageMonsters = monsters.filter((m) => m.state === 'rampage');
  const goneMonsters = monsters.filter((m) => m.state === 'gone');
  const hasAlert = rampageMonsters.length > 0 || goneMonsters.length > 0;
  // 暴走・脱走バナーから開く牧場のURL（そのモンスターを選んだ状態で開く）
  const alertRanchHref = hasAlert
    ? `/ranch?monster=${(goneMonsters[0] || rampageMonsters[0]).id}`
    : '/ranch';

  // 設定画面：アイコン、名前変更（入力中の値）とログアウト
  const audioVolumes = useAudioVolumes();
  const avatar = resolveAvatar(profile.avatarEmoji, profile.avatarColor);
  const avatarImage = resolveAvatarImage(profile.avatarImage);
  const avatarFileInputRef = useRef<HTMLInputElement>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarMessage, setAvatarMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [settingsName, setSettingsName] = useState(profile.nickname);
  const [settingsNameMessage, setSettingsNameMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const openSettings = () => {
    playSfx('click', soundEnabled);
    setSettingsName(profile.nickname);
    setSettingsNameMessage(null);
    setAvatarMessage(null);
    setActiveModal('settings');
  };
  const handleAvatarFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setAvatarBusy(true);
    setAvatarMessage(null);
    try {
      const dataUrl = await resizeAvatarImageFile(file);
      updateAvatar(avatar.emoji, avatar.color.id, dataUrl);
      playSfx('correct', soundEnabled);
      setAvatarMessage({ ok: true, text: 'アイコン画像を変更しました。' });
    } catch (err) {
      playSfx('wrong', soundEnabled);
      setAvatarMessage({
        ok: false,
        text: err instanceof Error ? err.message : '画像を設定できませんでした。',
      });
    } finally {
      setAvatarBusy(false);
    }
  };
  const handleSettingsSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    const result = await updateNickname(settingsName);
    if (!result.ok) {
      setSettingsNameMessage({ ok: false, text: result.error || '名前を変更できませんでした。' });
      return;
    }
    setSettingsNameMessage({ ok: true, text: '名前を変更しました。' });
    playSfx('correct', soundEnabled);
  };
  const handleSettingsLogout = async () => {
    playSfx('click', soundEnabled);
    const result = await logout();
    if (result.ok) {
      setActiveModal(null);
      router.push('/');
    }
  };

  // 交換のメッセージは、次の交換か交換所を閉じるまで出しておく
  useEffect(() => {
    if (activeModal !== 'shop') setPurchaseToast(null);
  }, [activeModal]);

  const handleBuy = (itemId: string, itemName: string) => {
    const ok = buyHelperItem(itemId);
    if (ok) {
      playSfx('heal', soundEnabled);
      setPurchaseToast(`「${itemName}」を交換しました！`);
    } else {
      playSfx('wrong', soundEnabled);
      setPurchaseToast('単位Ptが足りません！レイドや復習で稼ごう！');
    }
  };

  const handleBuyFood = (food: RanchFoodDef) => {
    const ok = spendUnitPoints(food.cost);
    if (ok) {
      const next = addRanchFood(food.id, 1);
      setFoodInventory(next);
      playSfx('heal', soundEnabled);
      setPurchaseToast(
        `${food.emoji}「${food.name}」を購入しました！（所持 ${next[food.id]}個）牧場であげてみよう！`
      );
    } else {
      playSfx('wrong', soundEnabled);
      setPurchaseToast('単位Ptが足りません！レイドや復習で稼ごう！');
    }
  };

  const handleAddExam = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newExamSubject.trim().slice(0, 32);
    if (!trimmed || !newExamDate) {
      playSfx('wrong', soundEnabled);
      return;
    }
    const created: ExamSchedule = {
      id: `exam-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 5)}`,
      subject: trimmed,
      date: newExamDate,
    };
    setExams((prev) => [...prev, created]);
    setNewExamSubject('');
    setNewExamDate(formatLocalDate(addDays(today, 7)));
    playSfx('correct', soundEnabled);
  };

  // レイド出撃：画面をフェードアウトしてからレイド準備画面へ（背景と BGM はそのまま続く）
  const handleGoRaid = (e: React.MouseEvent<HTMLAnchorElement>) => {
    playSfx('click', soundEnabled);
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    if (isLeavingToRaid) return;
    setIsLeavingToRaid(true);
    window.setTimeout(() => router.push('/raid'), RAID_FADE_MS);
  };

  // ホーム描画後のアイドル時間に、牧場ページ（/ranch）のデータと3DシーンのJSチャンクを先読みしておく
  // /ranch を先に取っておくと、ボタンを押した直後に始まる .glb の大量ダウンロードに
  // 画面遷移の通信が待たされず、すぐ牧場が開く（.glb 自体はここでは読まず通信負荷を抑える）
  useEffect(() => {
    const preload = () => {
      router.prefetch('/ranch', { kind: PrefetchKind.FULL });
      preloadRanchSceneModule()?.catch(() => {});
    };
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(preload, { timeout: 2000 });
      return () => win.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(preload, 800);
    return () => window.clearTimeout(timer);
  }, [router]);

  // 牧場ボタンに触れた時点で、先にページのデータを取りに行ってから .glb を先読みする
  // （.glb を先に投げると、画面遷移の通信がその後ろに並んで開くのが遅くなるため）
  // ?monster= 付きのリンクは full 指定で URL ごとに先読みする（auto だと /ranch と取り違えて使われない）
  const handlePreloadRanch = (href: string) => {
    router.prefetch(href, { kind: PrefetchKind.FULL });
    const styles = monsters.map((m) => m.style);
    window.setTimeout(() => preloadRanchAssets(styles), RANCH_GLB_PRELOAD_DELAY_MS);
  };

  const handleDeleteExam = (examId: string) => {
    setExams((prev) => prev.filter((item) => item.id !== examId));
    playSfx('click', soundEnabled);
  };
  return (
    <div
      className={`animate-page-fade-in relative flex min-h-screen flex-col justify-between overflow-hidden transition-opacity duration-300 ease-out motion-reduce:transition-none lg:h-screen lg:overflow-hidden ${
        isLeavingToRaid ? 'pointer-events-none opacity-0' : 'opacity-100'
      }`}
    >
      {/* 流れる背景と BGM はレイアウトの HomeAmbience が出す（レイド準備画面へ移っても途切れない） */}
      {/* 自然背景の視認性を高める柔らかな上下シェード */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/35 via-transparent to-slate-950/55" />

      {/* ========================================= */}
      {/* 上段HUD：左上プレイヤープレート ＋ 右上イベント告知 */}
      {/* ========================================= */}
      <div className="relative z-10 mx-auto flex w-full max-w-7xl flex-col justify-between gap-2.5 px-4 pt-3 md:flex-row md:items-start">
        {/* 左上：木枠プレイヤー情報 ＋ えんじ垂れ幕戦績 */}
        <div className="space-y-1.5">
          <div
            className="rpg-wood-panel flex items-center gap-2.5 px-3.5 py-2 text-[#2d1807]"
            style={{ background: '#F6E6CC', boxShadow: 'none' }}
          >
            {avatarImage ? (
              <div
                className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 border-[#f0c96d]"
                aria-label="プレイヤーアイコン"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={avatarImage} alt="" className="h-full w-full object-cover" />
              </div>
            ) : (
              <div className="flex h-12 w-12 shrink-0 items-center justify-center" aria-label="プレイヤーアイコン">
                <RpgCrestIcon className="h-12 w-12" />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-[10px] font-bold text-amber-200/85">
                <span className="rounded border border-[#a88240] bg-[#2a170a] px-1.5 py-0.5">
                  ID: {profile.uid}
                </span>
                {authMode === 'guest' && (
                  <button
                    type="button"
                    onClick={() => {
                      playSfx('click', soundEnabled);
                      setActiveModal('save');
                    }}
                    className="rounded border border-amber-300 bg-rose-600 px-1.5 py-0.5 text-[10px] font-black text-white hover:bg-rose-500"
                  >
                    未保存(ゲスト)
                  </button>
                )}
              </div>

              <div className="mt-0.5 flex min-w-0 items-center gap-4">
                <h1 className="truncate text-base font-black text-[#2d1807]">
                  {profile.nickname}
                </h1>
                {/* 経験値バー（左にLv、右に%）。オンラインの経験値を読めたときだけ出す */}
                {onlineWallet && <LevelBar exp={onlineWallet.exp} className="min-w-[7rem] flex-1" />}
              </div>
            </div>
            {/* 設定（BGM・効果音の大きさ、名前変更、ログアウト） */}
            <button
              type="button"
              onClick={openSettings}
              className="ml-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#F6E6CC] text-[#4a2c14] transition-colors hover:bg-[#ecd6b0]"
              title="設定"
              aria-label="設定"
            >
              <Settings className="h-5 w-5" />
            </button>
          </div>

          {/* 垂れ幕風戦績ステータス ＋ 所持単位Pt */}
          <div className="flex flex-wrap items-center gap-2">
            <div
              className="rpg-ribbon-crimson rounded-b-xl rounded-t-sm px-3 py-1 text-[11px] font-black text-amber-50"
              style={{ boxShadow: 'none' }}
            >
              <Flame className="mr-1 inline h-3.5 w-3.5 text-amber-300" />
              連続レイド <span className="text-xs text-amber-300">{profile.streakDays}</span> 日
            </div>
            <div
              className="rpg-ribbon-crimson rounded-b-xl rounded-t-sm px-3 py-1 text-[11px] font-black text-amber-50"
              style={{ boxShadow: 'none' }}
            >
              <Trophy className="mr-1 inline h-3.5 w-3.5 text-amber-300" />
              討伐 <span className="text-xs text-amber-300">{victories}</span> 回
            </div>
            <button
              type="button"
              onClick={() => {
                playSfx('click', soundEnabled);
                setActiveModal('shop');
              }}
              title="単位Pt 交換所を開く（左：ソロ用Pt／右：オンライン用Pt）"
              style={{ background: 'linear-gradient(180deg, #f3c458 0%, #d4962a 65%, #b37517 100%)' }}
              className="inline-flex items-center gap-1 rounded-md border-2 border-[#3a210d] px-3 py-1 text-[11px] font-black text-[#2d1807] transition hover:brightness-105 active:brightness-95"
            >
              <span aria-hidden="true">💰</span>
              <span title="ソロ用Pt">{profile.unitPoints.toLocaleString()}Pt</span>
              <span aria-hidden="true" className="text-[#7c4d21]">│</span>
              <span title="オンライン用Pt">{onlineWallet ? `${onlineWallet.points.toLocaleString()}Pt` : '-'}</span>
            </button>
          </div>
        </div>

        {/* 右上：イベント風バナー（牧場モンスターの暴走・脱走があるときだけ） */}
        <div className="flex flex-col items-end gap-2">
          {hasAlert ? (
            <Link
              href={alertRanchHref}
              prefetch={false}
              onPointerEnter={() => handlePreloadRanch(alertRanchHref)}
              onFocus={() => handlePreloadRanch(alertRanchHref)}
              onTouchStart={() => handlePreloadRanch(alertRanchHref)}
              onClick={() => playSfx('click', soundEnabled)}
              className="rpg-emergency-bar flex max-w-md items-center gap-3 px-4 py-2 text-white"
            >
              <AlertTriangle className="h-5 w-5 shrink-0 animate-pulse text-amber-200 drop-shadow" />
              <div className="text-left">
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-black text-amber-200">
                  <span>🚨 緊急クエスト：牧場で異変発生！</span>
                  {rampageMonsters.length > 0 && (
                    <span className="rounded bg-amber-300 px-1.5 py-0 text-[10px] text-[#3b0807]">
                      🔥 暴走 {rampageMonsters.length}体
                    </span>
                  )}
                  {goneMonsters.length > 0 && (
                    <span className="rounded bg-white px-1.5 py-0 text-[10px] text-rose-800">
                      ✉️ 脱走 {goneMonsters.length}体
                    </span>
                  )}
                </div>
                <div className="mt-0.5 text-xs font-black text-[#fff9ec]">
                  {goneMonsters.length > 0 && rampageMonsters.length > 0
                    ? `『${goneMonsters[0].name}』脱走＆『${rampageMonsters[0].name}』暴走中 ── 牧場へ急行しよう →`
                    : goneMonsters.length > 0
                    ? `『${goneMonsters[0].name}』が脱走！置き手紙から奪還バトルへ →`
                    : `『${rampageMonsters[0].name}』が怒って暴走中！3問復習で鎮静化しよう →`}
                </div>
              </div>
            </Link>
          ) : null}
        </div>
      </div>

      {/* ========================================= */}
      {/* 中央エリア：ギルド学習作戦ボード（イラストUI素材統合） */}
      {/* ========================================= */}
      <div className="relative z-10 mx-auto my-auto flex w-full max-w-[1040px] flex-col items-center justify-center overflow-visible px-3 pb-1 pt-7">
        {/* PC（lg以上）は画面の高さに合わせてボードを縮め、下のボタンが見切れないようにする（上下HUD分の高さを差し引いた残りに収める） */}
        <div className="relative w-full overflow-visible drop-shadow-[0_12px_20px_rgba(12,18,32,0.58)] md:aspect-[996/415] lg:w-[min(100%,calc((100dvh_-_290px)*996/415))]">
          {/* PC背景：木枠＋赤いリボン＋左右パネル一体イラスト */}
          <Image
            src="/images/ui/guild-board-bg-v2.webp"
            alt=""
            fill
            priority
            sizes="(max-width: 1040px) 100vw, 1040px"
            className="pointer-events-none hidden select-none object-fill md:block"
            draggable={false}
          />

          {/* 最上部中央：開いた本エンブレム（book-crest.png） */}
          <div className="pointer-events-none absolute -top-9 left-1/2 z-30 hidden -translate-x-1/2 md:block">
            <Image
              src="/images/ui/book-crest.png"
              alt=""
              width={80}
              height={68}
              className="h-16 w-20 object-contain drop-shadow-[0_3px_5px_rgba(20,10,4,0.75)]"
              draggable={false}
            />
          </div>

          {/* 最上部赤いリボン中央タイトル（PC：イラストのリボン帯にピタリ配置） */}
          <div className="pointer-events-none absolute inset-x-[23%] top-[3.2%] z-20 hidden h-[11.5%] items-center justify-center md:flex">
            <h2 className="truncate text-center text-xs font-black tracking-wide text-[#fff8df] [text-shadow:0_2px_0_#4a0b0b,0_0_8px_rgba(0,0,0,0.6)] lg:text-sm">
              ギルド学習作戦ボード ── 試験カウントダウン＆学習カレンダー
            </h2>
          </div>

          {/* モバイル用ヘッダーリボン */}
          <div className="mb-2 flex flex-col items-center md:hidden">
            <Image
              src="/images/ui/book-crest.png"
              alt=""
              width={44}
              height={44}
              className="-mb-2 z-10 h-10 w-10 object-contain drop-shadow"
            />
            <div className="guild-ribbon-banner px-4 py-1 text-center text-xs font-black text-[#fff8df]">
              ギルド学習作戦ボード ── 試験カウントダウン＆学習カレンダー
            </div>
          </div>

          {/* ボード内部レイアウト（PC時はイラストの各パネル枠にぴったり重ねる） */}
          <div className="guild-quest-board relative z-10 grid grid-cols-1 gap-3 p-3.5 md:h-full md:grid-cols-12 md:gap-0 md:border-0 md:bg-none md:p-0 md:shadow-none">
            {/* ========================================================= */}
            {/* 左パネル（約 4.8%〜41.8%）：直近の試験カウントダウン       */}
            {/* ========================================================= */}
            <div className="guild-dark-inset flex flex-col justify-between gap-2 p-3 md:absolute md:bottom-[9.5%] md:left-[5.2%] md:top-[19.5%] md:w-[36.2%] md:gap-1.5 md:border-0 md:bg-none md:p-2 md:shadow-none">
              {/* 上部見出し：直近の試験カウントダウン ＋ 登録件数 */}
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="text-[11px] font-black tracking-wide text-amber-100 drop-shadow-[0_1px_1px_rgba(0,0,0,0.8)]">
                  直近の試験カウントダウン
                </span>
                <span className="rounded border border-[#d7a84c] bg-[#fbf0d6] px-2 py-0.5 text-[10px] font-black text-[#4a2c14] shadow-[0_1px_0_#1e0f05]">
                  登録 {exams.length} 件
                </span>
              </div>

              {/* 中段：メイン試験カード（PC時はイラストの左羊皮紙枠にフィット） */}
              <div className="rpg-hud-parchment flex flex-1 flex-col items-center justify-center px-3 py-2 text-center md:border-0 md:bg-none md:px-3 md:py-1.5 md:shadow-none">
                {primaryExam ? (
                  (() => {
                    const daysLeft = getDaysUntil(primaryExam.date, today);
                    return (
                      // PCでは未登録時と同じく背景イラストの羊皮紙枠の真ん中に置く（カード全体の中央だと下の暗い部分へずれるため）
                      <div className="-mt-3 flex items-center justify-center gap-3.5 md:absolute md:inset-x-0 md:top-[11.6%] md:mt-0 md:h-[42.7%]">
                        <Image
                          src="/images/ui/hourglass.png"
                          alt="砂時計"
                          width={96}
                          height={112}
                          className="animate-float-slow -mt-2 h-24 w-20 shrink-0 object-contain drop-shadow-[0_3px_5px_rgba(74,44,20,0.45)] md:mt-0 md:h-20 md:w-auto lg:h-[clamp(5rem,calc((100dvh_-_290px)*0.2),6.5rem)]"
                        />
                        <div className="min-w-0 text-center md:leading-tight">
                          <div className="truncate text-xs font-black text-[#3a200b] lg:text-[15px]">
                            {primaryExam.subject} まで
                          </div>
                          <div className="mt-0.5 flex items-baseline justify-center gap-1">
                            {daysLeft > 0 ? (
                              <>
                                <span className="text-sm font-black text-[#7c2d12]">
                                  あと
                                </span>
                                <span className="guild-countdown-num text-4xl font-black leading-none tracking-tight lg:text-[2.75rem]">
                                  {daysLeft}
                                </span>
                                <span className="text-base font-black text-[#991b1b]">
                                  日！
                                </span>
                              </>
                            ) : daysLeft === 0 ? (
                              <span className="inline-flex items-center gap-1 text-lg font-black text-rose-700">
                                <Flame className="h-5 w-5 text-rose-600" />
                                本日 試験当日！
                              </span>
                            ) : (
                              <span className="text-sm font-black text-slate-600">
                                {Math.abs(daysLeft)} 日前に終了
                              </span>
                            )}
                          </div>
                          <div className="mt-1 inline-flex items-center gap-1 rounded-full border border-[#b88b3d] bg-[#e6cf9c]/90 px-2.5 py-0.5 text-[9px] font-black text-[#3a200b] lg:text-[10px]">
                            <span className="text-[#8c5a1b]">◆</span>
                            <span>試験日：{formatDisplayDate(primaryExam.date)}</span>
                            <span className="text-[#8c5a1b]">◆</span>
                          </div>
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  // PCでは背景イラストの羊皮紙枠の真ん中に置く（カードは下の暗い部分まで伸びるため位置を指定）
                  <div className="text-xs font-bold text-[#694322] md:absolute md:inset-x-0 md:top-[11.6%] md:flex md:h-[42.7%] md:flex-col md:items-center md:justify-center">
                    試験日程がまだ登録されていません。
                    <br />
                    下のボタンから追加しよう！
                  </div>
                )}
              </div>

              {/* 下段：2件目以降の試験行 ＋ 試験日程登録・編集ボタン */}
              <div className="space-y-1.5 pt-1">
                {secondaryExams.length > 0 && (
                  <div className="space-y-1">
                    {secondaryExams.slice(0, 1).map((exam) => {
                      const dLeft = getDaysUntil(exam.date, today);
                      return (
                        <div
                          key={exam.id}
                          className="flex items-center justify-between gap-2 rounded-lg border-2 border-[#a88248] bg-gradient-to-b from-[#fffaf0] to-[#f1dfb5] px-2.5 py-1 text-[11px] shadow-[0_2px_0_#1e0f05]"
                        >
                          <span className="min-w-0 truncate font-black text-[#2d1807]">
                            {exam.subject}
                          </span>
                          <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#9a3412]/50 bg-gradient-to-b from-[#f59e0b] to-[#d97706] px-2 py-0.5 text-[10px] font-black text-white shadow-[0_1px_0_#7c2d12]">
                            <Clock className="h-3 w-3" />
                            {dLeft > 0
                              ? `あと ${dLeft} 日！`
                              : dLeft === 0
                              ? '本日！'
                              : `${Math.abs(dLeft)}日前`}
                          </span>
                        </div>
                      );
                    })}
                    {secondaryExams.length > 1 && (
                      <div className="text-right text-[9px] font-bold text-amber-200/85">
                        他 {secondaryExams.length - 1} 件の試験予定
                      </div>
                    )}
                  </div>
                )}

                <button
                  type="button"
                  onClick={() => {
                    playSfx('click', soundEnabled);
                    setActiveModal('exams');
                  }}
                  className="rpg-cmd-btn rpg-cmd-gold flex w-full items-center justify-center gap-1.5 py-1.5 text-xs font-black !shadow-none !transform-none"
                >
                  <span aria-hidden="true" className="text-[10px] text-[#7c4d21]">
                    ◆
                  </span>
                  <Settings className="h-3.5 w-3.5 text-[#5c3314]" />
                  <span>試験日程を登録・編集</span>
                  <span aria-hidden="true" className="text-[10px] text-[#7c4d21]">
                    ◆
                  </span>
                </button>
              </div>
            </div>

            {/* ========================================================= */}
            {/* 右上パネル（イラストの上段羊皮紙枠）：週間学習カレンダー   */}
            {/* ========================================================= */}
            <div className="rpg-hud-parchment flex flex-col justify-between px-3 py-2 md:absolute md:left-[43.6%] md:right-[5.2%] md:top-[20.8%] md:h-[29.2%] md:border-0 md:bg-none md:px-3.5 md:py-1.5 md:shadow-none">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-black text-[#3a200b] lg:text-xs">
                  週間学習カレンダー（直近7日間）
                </span>
                <span className="inline-flex items-center gap-1 rounded-full border border-[#b88b3d] bg-gradient-to-r from-amber-100 to-amber-200 px-2.5 py-0.5 text-[10px] font-black text-[#7c2d12] shadow-sm">
                  <Flame className="h-3 w-3 text-rose-600" />
                  連続レイド {profile.streakDays}日達成中！
                </span>
              </div>

              <div className="mt-1 grid flex-1 grid-cols-7 items-center gap-1 lg:gap-1.5">
                {weeklyDays.map((day) => {
                  const isSat = day.weekday === '土';
                  const isSun = day.weekday === '日';
                  return (
                    <div
                      key={day.key}
                      className={`relative mx-auto flex aspect-[420/512] h-[78px] flex-col items-center justify-center text-center lg:h-[clamp(56px,calc((100dvh_-_290px)*0.292_-_30px),86px)] ${
                        day.isToday
                          ? 'scale-[1.06] drop-shadow-[0_0_10px_rgba(250,204,21,0.75)]'
                          : 'drop-shadow-[0_2px_2px_rgba(74,44,20,0.35)]'
                      }`}
                    >
                      {/* 盾プレート背景画像（shield-today.png は王冠付き） */}
                      <Image
                        src={
                          day.isToday
                            ? '/images/ui/shield-today.png'
                            : '/images/ui/shield-normal.png'
                        }
                        alt=""
                        fill
                        sizes="72px"
                        className="pointer-events-none select-none object-contain"
                        draggable={false}
                      />

                      {/* 盾の中身：曜日・日付・黄金星スタンプ */}
                      <div
                        className={`relative z-10 flex flex-col items-center ${
                          day.isToday ? 'pt-2.5' : 'pt-0.5'
                        }`}
                      >
                        {day.isToday && (
                          <span className="text-[7px] font-black leading-none tracking-wider text-[#8f1d1d]">
                            TODAY
                          </span>
                        )}
                        <span
                          className={`text-[9px] font-black leading-tight ${
                            isSat
                              ? 'text-blue-700'
                              : isSun
                              ? 'text-rose-700'
                              : 'text-[#4a2c14]'
                          }`}
                        >
                          {day.weekday}
                        </span>
                        <span className="text-[9px] font-black leading-tight text-[#2d1807] lg:text-[10px]">
                          {day.monthDay}
                        </span>

                        {/* 完了日：ぷっくり黄金の星スタンプ（star-seal.png） */}
                        <div className="mt-0.5 flex h-6 w-6 items-center justify-center lg:h-7 lg:w-7">
                          {day.achieved ? (
                            <Image
                              src="/images/ui/star-seal.png"
                              alt="学習達成スタンプ"
                              width={28}
                              height={28}
                              className="h-6 w-6 object-contain drop-shadow-[0_1px_2px_rgba(74,44,20,0.45)] lg:h-7 lg:w-7"
                            />
                          ) : (
                            <span className="flex h-5 w-5 items-center justify-center rounded-full border border-dashed border-[#b49052] bg-[#fffaf0]/60 text-[9px] text-[#b49052]">
                              ・
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* ========================================================= */}
            {/* 右下パネル（イラストの下段羊皮紙枠）：科目別・記憶定着度   */}
            {/* ========================================================= */}
            <div className="rpg-hud-parchment flex flex-col overflow-hidden px-3 py-2 md:absolute md:bottom-[10.8%] md:left-[43.6%] md:right-[5.2%] md:top-[52.8%] md:border-0 md:bg-none md:px-3.5 md:py-2 md:shadow-none">
              <div className="mb-1.5 flex items-center justify-between gap-2 border-b border-[#c5a467]/80 pb-1">
                <span className="text-[11px] font-black text-[#3a200b] lg:text-xs">
                  科目別・記憶定着度
                </span>
                {monsters.length > 0 && (
                  <span className="text-[10px] font-black text-[#694322]">
                    クリックで牧場復習へ →
                  </span>
                )}
              </div>

              {monsters.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-1.5 text-center">
                  <p className="text-xs font-black text-[#3a210d]">
                    まだ討伐・浄化した科目モンスターがいません
                  </p>
                  <Link
                    href="/raid"
                    onClick={handleGoRaid}
                    className="rpg-btn-crimson inline-flex items-center gap-1.5 px-4 py-1 text-xs font-black"
                  >
                    <Swords className="h-3.5 w-3.5 text-amber-200" />
                    最初のレイドへ出撃する
                  </Link>
                </div>
              ) : (
                <div className="flex-1 space-y-1.5 overflow-y-auto pr-0.5">
                  {monsters.map((m) => {
                    const { percent, stars } = calcRetention(m);
                    const isRampage = m.state === 'rampage';
                    const isGone = m.state === 'gone';
                    const matchedExam = findMatchingUpcomingExam(m, exams, today);
                    const isExamUrgent =
                      matchedExam !== null &&
                      matchedExam.daysLeft <= 7 &&
                      percent < 80;
                    const isDangerBar = isRampage || isGone || isExamUrgent;
                    const meterGradient = isGone
                      ? 'from-slate-600 via-slate-400 to-slate-300'
                      : isDangerBar
                      ? 'from-rose-700 via-red-500 to-amber-400'
                      : 'from-emerald-700 via-emerald-500 to-lime-300';

                    return (
                      <Link
                        key={m.id}
                        href={`/ranch?monster=${m.id}`}
                        prefetch={false}
                        onPointerEnter={() => handlePreloadRanch(`/ranch?monster=${m.id}`)}
                        onFocus={() => handlePreloadRanch(`/ranch?monster=${m.id}`)}
                        onTouchStart={() => handlePreloadRanch(`/ranch?monster=${m.id}`)}
                        onClick={() => playSfx('click', soundEnabled)}
                        className={`group flex items-center gap-2 rounded-xl border-2 px-2.5 py-1 shadow-[0_2px_0_rgba(74,44,20,0.2)] transition-all hover:-translate-y-0.5 ${
                          isRampage
                            ? 'border-rose-500 bg-gradient-to-r from-rose-50/95 to-amber-50/95 hover:border-rose-700'
                            : isGone
                            ? 'border-dashed border-slate-500 bg-slate-100/95 hover:border-rose-600'
                            : isExamUrgent
                            ? 'border-orange-500 bg-gradient-to-r from-orange-50/95 to-amber-50/95 hover:border-rose-600'
                            : 'border-[#b89254] bg-gradient-to-b from-[#fffdf6] to-[#f4e4bf] hover:border-[#8f1d1d]'
                        }`}
                      >
                        {/* 左：ちびキャラ画像＋小さなキャラ名 */}
                        <div className="flex w-10 shrink-0 flex-col items-center">
                          {isGone ? (
                            <span
                              aria-label="置き手紙"
                              className="flex h-7 w-7 items-center justify-center rounded-lg border-2 border-rose-500 bg-amber-50 text-sm shadow-sm"
                            >
                              ✉️
                            </span>
                          ) : (
                            <Image
                              src={getBossAssetUrls(m.style).chibi}
                              alt={m.name}
                              width={30}
                              height={30}
                              className={`h-7 w-7 object-contain drop-shadow-[0_1px_1px_rgba(45,24,7,0.3)] ${
                                isRampage
                                  ? 'animate-ranch-rampage drop-shadow-[0_0_5px_rgba(225,29,72,0.85)]'
                                  : ''
                              }`}
                            />
                          )}
                          <span className="mt-0.5 w-full truncate text-center text-[8px] font-black leading-none text-[#5c3a21]">
                            {m.name}
                          </span>
                        </div>

                        {/* 中央：科目名・警告バッジ ＋ 光沢プログレスバー */}
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-1 text-[11px]">
                            <span className="truncate font-black text-[#2d1807]">
                              {m.lectureTitle || m.name}
                            </span>
                            {isRampage && (
                              <span className="shrink-0 animate-pulse rounded-full border border-amber-200 bg-rose-600 px-1.5 py-0 text-[9px] font-black text-white shadow-sm">
                                🔥 暴走中
                              </span>
                            )}
                            {isGone && (
                              <span className="shrink-0 rounded-full border border-rose-300 bg-slate-700 px-1.5 py-0 text-[9px] font-black text-amber-100 shadow-sm">
                                ✉️ 脱走中
                              </span>
                            )}
                            {isExamUrgent && matchedExam && (
                              <span className="shrink-0 rounded-full border border-amber-200 bg-gradient-to-r from-rose-600 to-orange-500 px-1.5 py-0 text-[9px] font-black text-white shadow-sm">
                                {matchedExam.daysLeft === 0
                                  ? '🚨 本日試験'
                                  : `⚠️ あと${matchedExam.daysLeft}日`}
                              </span>
                            )}
                          </div>

                          <div className="guild-meter-shell mt-1 w-full">
                            <div
                              className={`guild-meter-fill bg-gradient-to-r ${meterGradient}`}
                              style={{ width: `${percent}%` }}
                            />
                          </div>
                        </div>

                        {/* 右：定着率％＆★評価 ＋ 小さなアクションボタン */}
                        <div className="flex shrink-0 flex-col items-end gap-0.5">
                          <span className="font-mono text-[10px] font-black leading-none text-[#4a2c14]">
                            <span
                              className={
                                isDangerBar ? 'text-rose-700' : 'text-emerald-800'
                              }
                            >
                              {percent}%
                            </span>{' '}
                            <span className="tracking-tight text-amber-600">
                              [{stars}]
                            </span>
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 text-[9px] font-black lg:text-[10px] !shadow-none !transform-none ${
                              isRampage || isGone
                                ? 'guild-mini-btn-crimson'
                                : 'guild-mini-btn-bronze'
                            }`}
                          >
                            {isRampage
                              ? '鎮静化 🔥'
                              : isGone
                              ? '奪還へ ✉️'
                              : '牧場復習へ ⚔️'}
                          </span>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ========================================= */}
      {/* 下段HUD：左下メダリオンボタン ＋ 中央レイド出撃 ＋ 右下ボス牧場 */}
      {/* ========================================= */}
      {/* PC は3列（左・中央・右）でレイド出撃を画面の真ん中に、スマホは2列＋レイド出撃を下の段の中央に置く */}
      <div className="relative z-10 mx-auto grid w-full max-w-7xl grid-cols-2 items-end gap-3 px-4 pb-3.5 sm:grid-cols-[1fr_auto_1fr] sm:gap-4">
        {/* 左下：丸型メダリオンメニュー */}
        <div className="flex flex-wrap items-end gap-3">
          <button
            type="button"
            onClick={() => {
              playSfx('click', soundEnabled);
              setActiveModal('shop');
            }}
            className="flex flex-col items-center gap-1 group"
          >
            <div className="rpg-medallion flex h-12 w-12 items-center justify-center p-1 sm:h-14 sm:w-14 !shadow-none !transform-none">
              <RpgCrystalShopIcon className="h-9 w-9 sm:h-11 sm:w-11" />
            </div>
            <span className="rounded-md border border-[#d4a64a] bg-[#2a170a]/90 px-2 py-0.5 text-[11px] font-black text-amber-100">
              交換所
            </span>
          </button>

          <Link
            href="/dex"
            onClick={() => playSfx('click', soundEnabled)}
            className="flex flex-col items-center gap-1 group"
          >
            <div className="rpg-medallion flex h-12 w-12 items-center justify-center p-1 sm:h-14 sm:w-14 !shadow-none !transform-none">
              <RpgGrimoireIcon className="h-9 w-9 sm:h-11 sm:w-11" />
            </div>
            <span className="rounded-md border border-[#d4a64a] bg-[#2a170a]/90 px-2 py-0.5 text-[11px] font-black text-amber-100">
              ボス図鑑
            </span>
          </Link>

        </div>

        {/* 中央：レイド出撃（主役メインボタン：斜め光沢シマー＆発光演出） */}
        <Link
          href="/raid"
          onClick={handleGoRaid}
          aria-label="レイド出撃"
          className="rpg-raid-cta group relative order-last col-span-2 block w-[280px] justify-self-center hover:-translate-y-0.5 active:translate-y-0.5 sm:order-none sm:col-span-1 sm:w-[360px]"
        >
          {/* 門の絵の木枠（public/images/raid-gate-button.webp） */}
          <Image
            src="/images/raid-gate-button.webp"
            alt=""
            width={1518}
            height={398}
            priority
            className="h-auto w-full select-none"
            draggable={false}
          />
          {/* 定期的に斜めに走る光沢シマー層 */}
          <span aria-hidden="true" className="rpg-raid-cta-shimmer" />
          {/* 文字はボタンの横の真ん中にそろえる（枠の内側・縦 10%〜90%） */}
          <span className="absolute inset-x-0 inset-y-[10%] flex items-center justify-center text-2xl font-black tracking-wider text-[#ffe7a3] [text-shadow:0_2px_0_#2a1206,0_0_12px_rgba(251,191,36,0.45),0_0_10px_rgba(0,0,0,0.75)] sm:text-[1.75rem]">
            レイド出撃
          </span>
        </Link>

        {/* 右下：ボス牧場 */}
        {/* 木の看板（public/images/ranch-signboard.webp）。看板の板の部分にアイコンと文字をのせる */}
        <Link
          href="/ranch"
          onPointerEnter={() => handlePreloadRanch('/ranch')}
          onFocus={() => handlePreloadRanch('/ranch')}
          onTouchStart={() => handlePreloadRanch('/ranch')}
          onClick={() => playSfx('click', soundEnabled)}
          aria-label="ボス牧場"
          className="group relative block w-48 justify-self-end drop-shadow-[0_4px_6px_rgba(0,0,0,0.45)] transition-transform hover:-translate-y-0.5 sm:w-60"
        >
          <Image
            src="/images/ranch-signboard.webp"
            alt=""
            width={1000}
            height={493}
            className="h-auto w-full select-none"
            draggable={false}
          />
          {/* 板の位置：横 15%〜85%・縦 45%〜93%（画像に合わせた割合） */}
          <span className="absolute inset-x-[15%] bottom-[7%] top-[45%] flex items-center justify-center gap-1.5 text-base font-black text-[#3a1f0a] [text-shadow:0_1px_0_rgba(255,236,190,0.7)] sm:gap-2 sm:text-lg">
            <RpgRanchIcon className="h-8 w-8 shrink-0 transition-transform group-hover:scale-110 sm:h-10 sm:w-10" />
            <span>ボス牧場</span>
          </span>
        </Link>
      </div>

      {/* ========================================= */}
      {/* モーダル1：単位Pt 交換所（お助けアイテム） */}
      {/* ========================================= */}
      {activeModal === 'shop' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="rpg-wood-panel w-full max-w-2xl p-3">
            <div className="rpg-parchment max-h-[85dvh] overflow-y-auto p-5">
              <div className="flex items-center justify-between border-b-2 border-[#c5a467] pb-3">
                <div>
                  <h2 className="text-xl font-black text-[#2d1807]">
                    単位Pt交換所
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={closeModal}
                  className="rounded-lg border-2 border-[#4a2c14] bg-white p-1.5 text-[#2d1807]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {purchaseToast && (
                <div className="mt-3 rounded-xl border-2 border-[#4a2c14] bg-amber-200 px-3 py-2 text-xs font-black text-[#2d1807]">
                  {purchaseToast}
                </div>
              )}

              <p className="mt-3 text-lg font-black text-[#2d1807]">
                ソロ用Pt：{profile.unitPoints.toLocaleString()}Pt
              </p>
              <p className="mt-1 text-xs font-bold">ソロ用のPt・道具はこのブラウザに保存されます。</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                {helperItems.map((item) => {
                  const canAfford = profile.unitPoints >= item.cost;
                  return (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between rounded-xl border-2 border-[#7c4d21] bg-[#fffaf0] p-3.5"
                    >
                      <div>
                        <div className="flex items-center justify-between">
                          {HELPER_ITEM_IMAGES[item.id] ? (
                            <Image
                              src={HELPER_ITEM_IMAGES[item.id]}
                              alt=""
                              width={48}
                              height={48}
                              className="h-12 w-12 object-contain drop-shadow-[0_2px_2px_rgb(0_0_0/25%)]"
                            />
                          ) : (
                            <Sparkles className="h-8 w-8 text-amber-600" />
                          )}
                          <span className="rounded border border-[#7c4d21] bg-amber-100 px-2 py-0.5 text-[11px] font-black">
                            所持 {item.owned}
                          </span>
                        </div>
                        <h3 className="mt-2 text-sm font-black">{helperItemText(item).name}</h3>
                        <p className="mt-1 text-[11px] font-bold text-[#694322]">
                          {helperItemText(item).description}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={!canAfford}
                        onClick={() => handleBuy(item.id, helperItemText(item).name)}
                        className={`mt-3 w-full py-2 text-xs font-black !shadow-none !transform-none ${
                          canAfford
                            ? 'rpg-btn-gold'
                            : 'cursor-not-allowed rounded-xl border-2 border-slate-400 bg-slate-200 text-slate-500 opacity-75'
                        }`}
                      >
                        {canAfford
                          ? `${item.cost} Pt で交換`
                          : `${item.cost} Pt（不足）`}
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* 🍎 牧場のえさ（育成アイテム）セクション */}
              <div className="mt-5 border-t-2 border-[#c5a467] pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-black text-[#2d1807]">
                    🍎 牧場のえさ（育成アイテム）
                  </h3>
                  <span className="rounded-full border border-[#a88240] bg-amber-100 px-2.5 py-0.5 text-[10px] font-black text-[#5c3a21]">
                    牧場でモンスターにあげてなつき度UP！
                  </span>
                </div>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  {RANCH_FOODS.map((food) => {
                    const owned = foodInventory[food.id] ?? 0;
                    const canAfford = profile.unitPoints >= food.cost;
                    return (
                      <div
                        key={food.id}
                        className="flex flex-col justify-between rounded-xl border-2 border-[#7c4d21] bg-[#fffaf0] p-3.5"
                      >
                        <div>
                          <div className="flex items-center justify-between">
                            <Image
                              src={food.image}
                              alt={food.name}
                              width={56}
                              height={56}
                              className="h-14 w-14 object-contain drop-shadow-[0_2px_3px_rgb(0_0_0/25%)]"
                            />
                            <span className="rounded border border-[#7c4d21] bg-amber-100 px-2 py-0.5 text-[11px] font-black text-[#2d1807]">
                              所持 {owned}
                            </span>
                          </div>
                          <h4 className="mt-2 text-sm font-black text-[#2d1807]">
                            {food.name}
                          </h4>
                          <p className="mt-1 text-[11px] font-bold leading-snug text-[#694322]">
                            {food.description}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={!canAfford}
                          onClick={() => handleBuyFood(food)}
                          className={`mt-3 w-full py-2 text-xs font-black !shadow-none !transform-none ${
                            canAfford
                              ? 'rpg-btn-gold'
                              : 'cursor-not-allowed rounded-xl border-2 border-slate-400 bg-slate-200 text-slate-500 opacity-75'
                          }`}
                        >
                          {canAfford
                            ? `${food.cost} 単位Pt で購入`
                            : `${food.cost} Pt（不足）`}
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {firebaseEnabled && <OnlineShopSection />}
            </div>
          </div>
        </div>
      )}

      {/* ========================================= */}
      {/* モーダル2：ゲスト→アカウント保存昇格 */}
      {/* ========================================= */}
      {activeModal === 'save' && (
        <div role="dialog" aria-modal="true" aria-label="アカウント登録・ログイン" className="auth-flat fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="rpg-wood-panel w-full max-w-md p-3">
            <div className="rpg-parchment max-h-[85dvh] space-y-4 overflow-y-auto p-5">
              <div className="flex items-center justify-between border-b-2 border-[#c5a467] pb-2">
                <h2 className="flex items-center gap-1.5 text-lg font-black">
                  <Save className="h-5 w-5 text-emerald-700" />
                  アカウント登録・ログイン
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="rounded-lg border-2 border-[#4a2c14] bg-white p-1"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <p className="text-xs font-bold text-[#4a2c14]">
                {firebaseEnabled
                  ? 'メールで新規登録するか、未登録のGoogleアカウントと連携すると、ユーザーIDとこのブラウザの牧場・ポイントを引き継げます。既存アカウントとのデータ統合には対応していません。'
                  : 'ニックネームと合言葉を決めると、現在の牧場・ポイントをこのブラウザ内に保存できます。'}
              </p>
              <AuthForm upgrade onSuccess={() => setActiveModal(null)} />
            </div>
          </div>
        </div>
      )}

      {/* ========================================= */}
      {/* 設定：BGM・効果音の大きさ、名前変更、ログアウト */}
      {/* ========================================= */}
      {activeModal === 'settings' && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="設定"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          onClick={() => setActiveModal(null)}
        >
          <div className="rpg-wood-panel w-full max-w-md p-3" onClick={(e) => e.stopPropagation()}>
            <div className="rpg-parchment max-h-[85dvh] space-y-4 overflow-y-auto p-5 text-[#2d1807]">
              <div className="flex items-center justify-between border-b-2 border-[#c5a467] pb-2">
                <h2 className="text-lg font-black">設定</h2>
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="rounded-lg border-2 border-[#4a2c14] bg-white p-1"
                  aria-label="閉じる"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* 音量 */}
              <section className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-black text-[#8f1d1d]">音量</h3>
                  <button
                    type="button"
                    onClick={() => {
                      toggleSound();
                      playSfx('click', !soundEnabled);
                    }}
                    className={`inline-flex items-center gap-1.5 rounded-lg border-2 px-2.5 py-1 text-xs font-black transition-colors ${
                      soundEnabled
                        ? 'border-[#4a2c14] bg-sky-200 text-[#1e293b]'
                        : 'border-[#7c5c2d] bg-[#e6ce99] text-[#5c3a21]'
                    }`}
                  >
                    {soundEnabled ? (
                      <Volume2 className="h-3.5 w-3.5" />
                    ) : (
                      <VolumeX className="h-3.5 w-3.5" />
                    )}
                    <span>{soundEnabled ? 'サウンド ON' : 'サウンド OFF'}</span>
                  </button>
                </div>
                {([
                  { kind: 'bgm', label: 'BGM' },
                  { kind: 'sfx', label: '効果音' },
                ] as const).map(({ kind, label }) => (
                  <label key={kind} className="block">
                    <div className="flex items-center justify-between text-xs font-black">
                      <span>{label}</span>
                      <span className="tabular-nums">{audioVolumes[kind]}</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={5}
                      value={audioVolumes[kind]}
                      onChange={(e) => setAudioVolume(kind, Number(e.target.value))}
                      // 効果音はつまみを離したときに試し音を鳴らす
                      onPointerUp={() => kind === 'sfx' && playSfx('click', soundEnabled)}
                      onKeyUp={() => kind === 'sfx' && playSfx('click', soundEnabled)}
                      className="mt-1 w-full accent-[#b45309]"
                      aria-label={`${label}の大きさ`}
                    />
                  </label>
                ))}
              </section>

              {/* アイコン（カスタム画像設定＋初期 R 紋章） */}
              <section className="space-y-2.5 border-t-2 border-[#c5a467] pt-3">
                <div className="flex items-center gap-3">
                  <div>
                    <h3 className="text-sm font-black text-[#8f1d1d]">アイコン</h3>
                    <p className="text-[11px] font-bold text-[#694322]">
                      初期アイコンは「R」紋章です。好きな画像を設定できます。
                    </p>
                  </div>
                  {avatarImage ? (
                    <span
                      className="ml-auto flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 border-[#4a2c14] shadow-sm"
                      aria-hidden="true"
                    >
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={avatarImage} alt="" className="h-full w-full object-cover" />
                    </span>
                  ) : (
                    <span
                      className="ml-auto flex h-12 w-12 shrink-0 items-center justify-center"
                      aria-hidden="true"
                    >
                      <RpgCrestIcon className="h-12 w-12" />
                    </span>
                  )}
                </div>

                <input
                  ref={avatarFileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="hidden"
                  onChange={(e) => void handleAvatarFileChange(e)}
                />

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={avatarBusy}
                    onClick={() => {
                      playSfx('click', soundEnabled);
                      avatarFileInputRef.current?.click();
                    }}
                    className="rpg-btn-flat rpg-btn-gold inline-flex flex-1 items-center justify-center gap-1.5 px-3 py-2 text-xs font-black disabled:opacity-60"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    {avatarBusy ? '読み込み中...' : '自分の画像を選ぶ'}
                  </button>
                  {avatarImage && (
                    <button
                      type="button"
                      disabled={avatarBusy}
                      onClick={() => {
                        playSfx('click', soundEnabled);
                        updateAvatar(avatar.emoji, avatar.color.id, null);
                        setAvatarMessage({ ok: true, text: '初期アイコンに戻しました。' });
                      }}
                      className="inline-flex items-center justify-center gap-1 rounded-xl border-2 border-[#7c4d21] bg-white px-3 py-2 text-xs font-black text-[#4a2c14] hover:bg-amber-50"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      初期アイコンに戻す
                    </button>
                  )}
                </div>

                {avatarMessage && (
                  <p
                    role={avatarMessage.ok ? 'status' : 'alert'}
                    className={`text-xs font-bold ${avatarMessage.ok ? 'text-emerald-800' : 'text-rose-700'}`}
                  >
                    {avatarMessage.text}
                  </p>
                )}
              </section>

              {/* 名前変更 */}
              <section className="space-y-2 border-t-2 border-[#c5a467] pt-3">
                <h3 className="text-sm font-black text-[#8f1d1d]">名前変更</h3>
                <form onSubmit={handleSettingsSaveName} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={settingsName}
                    onChange={(e) => setSettingsName(e.target.value)}
                    maxLength={16}
                    className="min-w-0 flex-1 rounded-lg border-2 border-[#7c4d21] bg-white px-2 py-1.5 text-sm font-black outline-none focus:border-[#b45309]"
                    aria-label="新しい名前"
                  />
                  <button
                    type="submit"
                    disabled={authBusy || !settingsName.trim() || settingsName === profile.nickname}
                    className="rpg-btn-flat rpg-btn-gold shrink-0 px-3 py-1.5 text-xs font-black disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    変更
                  </button>
                </form>
                {settingsNameMessage && (
                  <p
                    role={settingsNameMessage.ok ? 'status' : 'alert'}
                    className={`text-xs font-bold ${settingsNameMessage.ok ? 'text-emerald-800' : 'text-rose-700'}`}
                  >
                    {settingsNameMessage.text}
                  </p>
                )}
              </section>

              {/* ゲストはログイン（保存画面を開く）、アカウントはログアウト */}
              <section className="space-y-2 border-t-2 border-[#c5a467] pt-3">
                {authMode === 'guest' ? (
                  <>
                    <h3 className="text-sm font-black text-[#8f1d1d]">ログイン</h3>
                    <p className="text-[11px] font-bold text-[#694322]">
                      新しく登録して今のデータを引き継ぐか、既存アカウントでログインできます。
                    </p>
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={() => {
                        playSfx('click', soundEnabled);
                        setActiveModal('save');
                      }}
                      className="rpg-btn-flat rpg-btn-gold w-full py-2 text-sm font-black disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      ログイン
                    </button>
                  </>
                ) : (
                  <>
                    <h3 className="text-sm font-black text-[#8f1d1d]">
                      ログアウト
                      {loginMethod && (
                        <span className="ml-1 text-xs text-[#694322]">
                          （
                          {loginMethod === 'google'
                            ? 'Googleでログイン'
                            : loginMethod === 'email'
                              ? 'メールアドレスでログイン'
                              : 'ニックネームでログイン'}
                          ）
                        </span>
                      )}
                    </h3>
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={() => void handleSettingsLogout()}
                      className="rpg-btn-flat rpg-btn-crimson w-full py-2 text-sm font-black disabled:cursor-not-allowed disabled:opacity-60"
                    >
                      ログアウト
                    </button>
                  </>
                )}
              </section>
            </div>
          </div>
        </div>
      )}

      {/* ========================================= */}
      {/* モーダル3：試験日程の登録・編集 */}
      {/* ========================================= */}
      {activeModal === 'exams' && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          onClick={() => setActiveModal(null)}
        >
          <div
            className="rpg-wood-panel w-full max-w-lg p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="rpg-parchment space-y-4 p-5">
              <div className="flex items-center justify-between border-b-2 border-[#c5a467] pb-2.5">
                <div>
                  <span className="text-[11px] font-black text-[#8f1d1d]">
                    ギルド学習作戦ボード設定
                  </span>
                  <h2 className="flex items-center gap-1.5 text-lg font-black text-[#2d1807]">
                    <CalendarDays className="h-5 w-5 text-[#8f1d1d]" />
                    試験日程を登録・編集
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="rounded-lg border-2 border-[#4a2c14] bg-white p-1.5 text-[#2d1807]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* 新規試験追加フォーム */}
              <form
                onSubmit={handleAddExam}
                className="space-y-2.5 rounded-xl border-2 border-[#7c4d21] bg-[#fffaf0] p-3.5"
              >
                <div className="text-xs font-black text-[#3a210d]">
                  新しい試験を追加
                </div>
                <div className="grid gap-2 sm:grid-cols-12">
                  <input
                    type="text"
                    value={newExamSubject}
                    onChange={(e) => setNewExamSubject(e.target.value)}
                    maxLength={32}
                    placeholder="科目名（例: 組込みシステム 期末試験）"
                    className="rounded-xl border-2 border-[#5c3a21] bg-white px-3 py-2 text-xs font-black text-[#2d1807] outline-none focus:border-[#b45309] sm:col-span-7"
                  />
                  <input
                    type="date"
                    value={newExamDate}
                    onChange={(e) => setNewExamDate(e.target.value)}
                    className="rounded-xl border-2 border-[#5c3a21] bg-white px-2.5 py-2 text-xs font-black text-[#2d1807] outline-none focus:border-[#b45309] sm:col-span-5"
                  />
                </div>
                <button
                  type="submit"
                  className="rpg-btn-crimson flex w-full items-center justify-center gap-1.5 py-2 text-xs font-black"
                >
                  <Plus className="h-4 w-4" />
                  この試験日程を追加する
                </button>
              </form>

              {/* 登録済み試験一覧 */}
              <div>
                <div className="mb-1.5 text-xs font-black text-[#3a210d]">
                  登録済みの試験（{sortedExams.length} 件）
                </div>
                {sortedExams.length === 0 ? (
                  <p className="rounded-xl border-2 border-dashed border-[#8c6b3f] bg-[#fffaf0]/70 p-4 text-center text-xs font-bold text-[#694322]">
                    現在登録されている試験はありません。
                  </p>
                ) : (
                  <ul className="max-h-52 space-y-2 overflow-y-auto pr-0.5">
                    {sortedExams.map((exam) => {
                      const dLeft = getDaysUntil(exam.date, today);
                      return (
                        <li
                          key={exam.id}
                          className="flex items-center justify-between gap-2 rounded-xl border-2 border-[#7c4d21] bg-[#fffaf0] px-3 py-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-black text-[#2d1807]">
                              {exam.subject}
                            </div>
                            <div className="mt-0.5 flex items-center gap-2 text-[11px] font-bold text-[#694322]">
                              <span className="inline-flex items-center gap-1">
                                <CalendarDays className="h-3 w-3 text-[#7c4d21]" />
                                {formatDisplayDate(exam.date)}
                              </span>
                              <span className="rounded bg-amber-200 px-1.5 py-0.5 text-[10px] font-black text-[#5c3a21]">
                                {dLeft > 0
                                  ? `あと ${dLeft} 日`
                                  : dLeft === 0
                                  ? '本日！'
                                  : `${Math.abs(dLeft)}日前`}
                              </span>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleDeleteExam(exam.id)}
                            className="shrink-0 rounded-lg border-2 border-rose-700 bg-rose-100 p-1.5 text-rose-700 transition-colors hover:bg-rose-600 hover:text-white"
                            title="この試験を削除"
                            aria-label={`${exam.subject}を削除`}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>

              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="rpg-btn-gold w-full py-2.5 text-xs font-black"
              >
                完了してボードへ戻る
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={null}>
      <HomePageContent />
    </Suspense>
  );
}
