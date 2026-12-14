'use client';

import React, { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  CalendarDays,
  Check,
  Flame,
  Plus,
  RotateCcw,
  Save,
  Settings,
  Sparkles,
  Star,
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
import { RanchMonster } from '@/types';

interface ExamSchedule {
  id: string;
  subject: string;
  date: string; // YYYY-MM-DD
}

// ホーム → レイド準備画面のフェードアウト時間（ミリ秒）。duration-300 と合わせる
const RAID_FADE_MS = 300;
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

function createDefaultExams(today: Date): ExamSchedule[] {
  return [
    {
      id: 'exam-default-1',
      subject: 'データベース論 期末試験',
      date: formatLocalDate(addDays(today, 5)),
    },
    {
      id: 'exam-default-2',
      subject: 'アルゴリズムとデータ構造 試験',
      date: formatLocalDate(addDays(today, 12)),
    },
  ];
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
    monsters,
    soundEnabled,
    toggleSound,
  } = useAppStore();

  const today = useMemo(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), now.getDate());
  }, []);

  const [activeModal, setActiveModal] = useState<'shop' | 'save' | 'exams' | 'settings' | null>(
    () => (modalParam === 'shop' ? 'shop' : null)
  );
  const [purchaseToast, setPurchaseToast] = useState<string | null>(null);

  // 試験日程（profile.uid ごとに localStorage 永続化）
  const [exams, setExams] = useState<ExamSchedule[]>(() => createDefaultExams(today));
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
          setExams(parsed);
          setExamsLoadedUid(profile.uid);
          return;
        }
      }
      const defaults = createDefaultExams(today);
      setExams(defaults);
      localStorage.setItem(
        `${EXAM_STORAGE_PREFIX}${profile.uid}`,
        JSON.stringify(defaults)
      );
      setExamsLoadedUid(profile.uid);
    } catch {
      setExams(createDefaultExams(today));
      setExamsLoadedUid(profile.uid);
    }
  }, [profile.uid, today]);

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

  // ホーム描画後のアイドル時間に牧場3DシーンのJSチャンクだけ先読みしておく（UI・通信負荷を抑えつつ起動を高速化）
  useEffect(() => {
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === 'function') {
      const id = win.requestIdleCallback(() => {
        preloadRanchSceneModule()?.catch(() => {});
      }, { timeout: 2000 });
      return () => win.cancelIdleCallback?.(id);
    }
    const timer = window.setTimeout(() => {
      preloadRanchSceneModule()?.catch(() => {});
    }, 800);
    return () => window.clearTimeout(timer);
  }, []);

  const handlePreloadRanch = () => {
    preloadRanchAssets(monsters.map((m) => m.style));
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
          <div className="rpg-wood-panel flex items-center gap-2.5 px-3.5 py-2 text-amber-50">
            {avatarImage ? (
              <div
                className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-xl border-2 border-[#f0c96d] shadow-[0_2px_0_#1c0f05]"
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
            <div className="min-w-0">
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

              <h1 className="mt-0.5 truncate text-base font-black text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
                {profile.nickname}
              </h1>
            </div>
            {/* 設定（BGM・効果音の大きさ、名前変更、ログアウト） */}
            <button
              type="button"
              onClick={openSettings}
              className="ml-auto flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 border-[#f0c96d] bg-[#4a2c14] text-amber-200 shadow-[0_2px_0_#1c0f05] transition-transform hover:-translate-y-0.5 hover:bg-[#613b1c]"
              title="設定"
              aria-label="設定"
            >
              <Settings className="h-5 w-5" />
            </button>
          </div>

          {/* 垂れ幕風戦績ステータス */}
          <div className="flex flex-wrap gap-2">
            <div className="rpg-ribbon-crimson rounded-b-xl rounded-t-sm px-3 py-1 text-[11px] font-black text-amber-50">
              <Flame className="mr-1 inline h-3.5 w-3.5 text-amber-300" />
              連続防衛 <span className="text-xs text-amber-300">{profile.streakDays}</span> 日
            </div>
            <div className="rpg-ribbon-crimson rounded-b-xl rounded-t-sm px-3 py-1 text-[11px] font-black text-amber-50">
              <Trophy className="mr-1 inline h-3.5 w-3.5 text-amber-300" />
              討伐ボス <span className="text-xs text-amber-300">{profile.totalVictories}</span> 体
            </div>
          </div>
        </div>

        {/* 右上：イベント風バナー（牧場モンスターの暴走・脱走があるときだけ） */}
        <div className="flex flex-col items-end gap-2">
          {hasAlert ? (
            <Link
              href={`/ranch?monster=${(rampageMonsters[0] || goneMonsters[0]).id}`}
              onPointerEnter={handlePreloadRanch}
              onFocus={handlePreloadRanch}
              onTouchStart={handlePreloadRanch}
              onClick={() => playSfx('click', soundEnabled)}
              className="rpg-ribbon-crimson flex max-w-md items-center gap-3 rounded-xl px-4 py-2 text-white transition-transform hover:-translate-y-0.5"
            >
              <AlertTriangle className="h-5 w-5 shrink-0 animate-pulse text-amber-300" />
              <div className="text-left">
                <div className="text-[11px] font-black text-amber-300">
                  緊急クエスト：牧場モンスター異変！
                </div>
                <div className="text-xs font-black">
                  {rampageMonsters.length > 0 && `暴走 ${rampageMonsters.length}体 `}
                  {goneMonsters.length > 0 && `脱走 ${goneMonsters.length}体 `}
                  ── 3問復習で鎮静化しよう →
                </div>
              </div>
            </Link>
          ) : null}
        </div>
      </div>

      {/* ========================================= */}
      {/* 中央エリア：ギルド学習作戦ボード（試験カウントダウン＆学習カレンダー） */}
      {/* ========================================= */}
      <div className="relative z-10 mx-auto my-auto flex w-full max-w-5xl flex-col items-center justify-center px-4 py-2">
        <div className="guild-board-frame relative w-full p-3.5 pt-6 sm:p-[18px] sm:pt-7">
          {/* 上部中央リボン見出し */}
          <div className="absolute -top-4 left-1/2 z-20 w-max max-w-[94%] -translate-x-1/2">
            <div className="rpg-ribbon-crimson rounded-full px-3.5 py-1 text-center text-[11px] font-black tracking-wide text-amber-100 sm:px-5 sm:text-sm">
              ギルド学習作戦ボード ── 試験カウントダウン＆学習カレンダー
            </div>
          </div>

          {/* 羊皮紙パネル：左右2カラム構成 */}
          <div className="rpg-parchment grid grid-cols-1 gap-3 p-3.5 md:grid-cols-12 sm:p-4">
            {/* 左カラム（md:col-span-5）：直近の期末試験カウントダウン＆日程登録 */}
            <div className="flex flex-col justify-between gap-2.5 md:col-span-5 md:border-r-2 md:border-[#c5a467] md:pr-3.5">
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-black text-[#8f1d1d]">
                    直近の試験カウントダウン
                  </span>
                  <span className="rounded-md border border-[#7c4d21] bg-amber-100 px-2 py-0.5 text-[10px] font-black text-[#5c3a21]">
                    登録 {exams.length} 件
                  </span>
                </div>

                {/* 最直近のメイン試験カード */}
                {primaryExam ? (
                  (() => {
                    const daysLeft = getDaysUntil(primaryExam.date, today);
                    const isUrgent = daysLeft >= 0 && daysLeft <= 7;
                    return (
                      <div
                        className={`rounded-xl border-2 p-3 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.65)] ${
                          isUrgent
                            ? 'border-rose-700 bg-gradient-to-b from-rose-50 to-amber-50'
                            : 'border-[#7c4d21] bg-[#fffaf0]'
                        }`}
                      >
                        <div className="truncate text-xs font-black text-[#4a2c14]">
                          {primaryExam.subject} まで
                        </div>
                        <div className="mt-1 flex items-baseline justify-center gap-1">
                          {daysLeft > 0 ? (
                            <>
                              <span className="text-xs font-black text-[#694322]">あと</span>
                              <span
                                className={`text-3xl font-black tracking-tight sm:text-4xl ${
                                  isUrgent ? 'text-rose-700' : 'text-[#8f1d1d]'
                                }`}
                              >
                                {daysLeft}
                              </span>
                              <span className="text-sm font-black text-[#8f1d1d]">日！</span>
                            </>
                          ) : daysLeft === 0 ? (
                            <span className="inline-flex items-center gap-1.5 text-2xl font-black text-rose-700">
                              <Flame className="h-6 w-6 text-rose-600" />
                              本日 試験当日！
                            </span>
                          ) : (
                            <span className="text-lg font-black text-slate-600">
                              {Math.abs(daysLeft)} 日前に終了
                            </span>
                          )}
                        </div>
                        <div className="mt-1 inline-block rounded-full border border-[#c5a467] bg-white/90 px-2.5 py-0.5 text-[10px] font-black text-[#5c3a21]">
                          試験日：{formatDisplayDate(primaryExam.date)}
                        </div>
                      </div>
                    );
                  })()
                ) : (
                  <div className="rounded-xl border-2 border-dashed border-[#8c6b3f] bg-[#fffaf0]/80 p-4 text-center text-xs font-bold text-[#694322]">
                    試験日程がまだ登録されていません。
                    <br />
                    下のボタンから追加しよう！
                  </div>
                )}

                {/* 2番目以降の試験リスト */}
                {secondaryExams.length > 0 && (
                  <div className="space-y-1.5">
                    {secondaryExams.slice(0, 2).map((exam) => {
                      const dLeft = getDaysUntil(exam.date, today);
                      return (
                        <div
                          key={exam.id}
                          className="flex items-center justify-between gap-2 rounded-lg border border-[#8c6b3f] bg-[#fffaf0]/90 px-2.5 py-1.5 text-[11px]"
                        >
                          <span className="min-w-0 truncate font-black text-[#2d1807]">
                            {exam.subject}
                          </span>
                          <span className="shrink-0 rounded bg-amber-200 px-1.5 py-0.5 text-[10px] font-black text-[#5c3a21]">
                            {dLeft > 0
                              ? `あと ${dLeft} 日！`
                              : dLeft === 0
                              ? '本日！'
                              : `${Math.abs(dLeft)}日前`}
                          </span>
                        </div>
                      );
                    })}
                    {secondaryExams.length > 2 && (
                      <div className="text-right text-[10px] font-bold text-[#694322]">
                        他 {secondaryExams.length - 2} 件の試験予定
                      </div>
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  playSfx('click', soundEnabled);
                  setActiveModal('exams');
                }}
                className="rpg-btn-gold flex w-full items-center justify-center gap-1.5 py-2 text-xs font-black"
              >
                試験日程を登録・編集
              </button>
            </div>

            {/* 右カラム（md:col-span-7）：週間学習カレンダー＆科目別・記憶定着度 */}
            <div className="flex flex-col justify-between gap-3 md:col-span-7">
              {/* 週間学習カレンダー */}
              <div className="rounded-xl border-2 border-[#7c4d21] bg-[#fffaf0] p-2.5">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-1.5">
                  <span className="text-xs font-black text-[#2d1807]">
                    週間学習カレンダー（直近7日間）
                  </span>
                </div>

                <div className="grid grid-cols-7 gap-1.5">
                  {weeklyDays.map((day) => (
                    <div
                      key={day.key}
                      className={`flex flex-col items-center rounded-lg border-2 py-1 text-center transition-all ${
                        day.isToday
                          ? 'border-[#8f1d1d] bg-gradient-to-b from-amber-200 to-amber-300 shadow-[0_2px_0_#4a2c14]'
                          : day.achieved
                          ? 'border-[#b37517] bg-amber-100/90'
                          : 'border-[#c5a467] bg-[#f5ecd7]/80 opacity-75'
                      }`}
                    >
                      <span className="text-[9px] font-black text-[#5c3a21]">
                        {day.weekday}
                      </span>
                      <span className="text-[10px] font-black text-[#2d1807]">
                        {day.monthDay}
                      </span>
                      <span
                        className={`mt-0.5 flex h-6 w-6 items-center justify-center rounded-full text-xs ${
                          day.achieved
                            ? 'border border-[#b37517] bg-gradient-to-b from-yellow-200 to-amber-400 text-[#4a2c14] shadow-[0_0_8px_rgba(245,158,11,0.7)]'
                            : 'border border-dashed border-[#a88240] bg-white/60 text-[10px] text-[#a88240]'
                        }`}
                        title={day.achieved ? '学習達成！' : '未記録'}
                      >
                        {day.isToday ? (
                          <Star className="h-3.5 w-3.5 fill-amber-700 text-amber-800" />
                        ) : day.achieved ? (
                          <Check className="h-3.5 w-3.5 stroke-[3] text-[#4a2c14]" />
                        ) : (
                          '・'
                        )}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* 科目別・記憶定着度（弱点克服率） */}
              <div className="rounded-xl border-2 border-[#7c4d21] bg-[#fffaf0] p-2.5">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="text-xs font-black text-[#2d1807]">
                    科目別・記憶定着度
                  </span>
                  {monsters.length > 0 && (
                    <span className="text-[10px] font-bold text-[#694322]">
                      クリックで牧場復習へ →
                    </span>
                  )}
                </div>

                {monsters.length === 0 ? (
                  <div className="flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-[#c5a467] bg-white/80 px-3 py-4 text-center">
                    <p className="text-xs font-black text-[#3a210d]">
                      まだ討伐・浄化した科目モンスターがいません
                    </p>
                    <p className="text-[11px] font-bold text-[#694322]">
                      講義資料（PDF / PPTX / PNG）から単位ボスを倒すと、科目ごとの記憶定着度がここに記録されます！
                    </p>
                    <Link
                      href="/raid"
                      onClick={handleGoRaid}
                      className="rpg-btn-crimson inline-flex items-center gap-1.5 px-4 py-1.5 text-xs font-black"
                    >
                      <Swords className="h-3.5 w-3.5 text-amber-200" />
                      最初のレイドへ出撃する
                    </Link>
                  </div>
                ) : (
                  <div className="max-h-[152px] space-y-1.5 overflow-y-auto pr-0.5">
                    {monsters.map((m) => {
                      const { percent, stars, barClass } = calcRetention(m);
                      return (
                        <Link
                          key={m.id}
                          href={`/ranch?monster=${m.id}`}
                          onPointerEnter={handlePreloadRanch}
                          onFocus={handlePreloadRanch}
                          onTouchStart={handlePreloadRanch}
                          onClick={() => playSfx('click', soundEnabled)}
                          className="group block rounded-lg border border-[#c5a467] bg-white/85 px-2.5 py-1.5 transition-colors hover:border-[#8f1d1d] hover:bg-amber-50"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <div className="flex min-w-0 items-center gap-1.5">
                              <Image
                                src={getBossAssetUrls(m.style).chibi}
                                alt={m.name}
                                width={20}
                                height={20}
                                className={`h-5 w-5 shrink-0 object-contain ${
                                  m.state === 'gone' ? 'opacity-45 grayscale' : ''
                                }`}
                              />
                              <span className="truncate font-black text-[#2d1807]">
                                {m.lectureTitle || m.name}
                              </span>
                              {m.state === 'rampage' && (
                                <span className="shrink-0 rounded bg-rose-600 px-1.5 py-0.5 text-[9px] font-black text-white">
                                  暴走
                                </span>
                              )}
                              {m.state === 'gone' && (
                                <span className="shrink-0 rounded bg-slate-600 px-1.5 py-0.5 text-[9px] font-black text-white">
                                  脱走
                                </span>
                              )}
                            </div>
                            <span className="shrink-0 font-mono text-[11px] font-black text-[#5c3a21]">
                              {percent}%{' '}
                              <span className="tracking-tight text-amber-600">
                                [{stars}]
                              </span>
                            </span>
                          </div>
                          <div className="mt-1 h-2 w-full overflow-hidden rounded-full border border-[#7c4d21]/60 bg-[#e6ce99]">
                            <div
                              className={`h-full rounded-full bg-gradient-to-r transition-all duration-300 ${barClass}`}
                              style={{ width: `${percent}%` }}
                            />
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
            <div className="rpg-medallion flex h-12 w-12 items-center justify-center p-1 sm:h-14 sm:w-14">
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
            <div className="rpg-medallion flex h-12 w-12 items-center justify-center p-1 sm:h-14 sm:w-14">
              <RpgGrimoireIcon className="h-9 w-9 sm:h-11 sm:w-11" />
            </div>
            <span className="rounded-md border border-[#d4a64a] bg-[#2a170a]/90 px-2 py-0.5 text-[11px] font-black text-amber-100">
              ボス図鑑
            </span>
          </Link>

        </div>

        {/* 中央：レイド出撃（大きめ） */}
        <Link
          href="/raid"
          onClick={handleGoRaid}
          aria-label="レイド出撃"
          className="group relative order-last col-span-2 block w-[280px] justify-self-center drop-shadow-[0_5px_8px_rgba(0,0,0,0.5)] transition-transform hover:-translate-y-0.5 sm:order-none sm:col-span-1 sm:w-[360px]"
        >
          {/* 門の絵の木枠（public/images/raid-gate-button.webp） */}
          <Image
            src="/images/raid-gate-button.webp"
            alt=""
            width={1518}
            height={398}
            priority
            className="h-auto w-full select-none transition-[filter] group-hover:brightness-110"
            draggable={false}
          />
          {/* 文字はボタンの横の真ん中にそろえる（枠の内側・縦 10%〜90%） */}
          <span className="absolute inset-x-0 inset-y-[10%] flex items-center justify-center text-2xl font-black tracking-wider text-[#ffe7a3] [text-shadow:0_2px_0_#2a1206,0_0_10px_rgba(0,0,0,0.75)] sm:text-[1.75rem]">
            レイド出撃
          </span>
        </Link>

        {/* 右下：ボス牧場 */}
        {/* 木の看板（public/images/ranch-signboard.webp）。看板の板の部分にアイコンと文字をのせる */}
        <Link
          href="/ranch"
          onPointerEnter={handlePreloadRanch}
          onFocus={handlePreloadRanch}
          onTouchStart={handlePreloadRanch}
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
                    単位Pt 交換所 ── ソロ用: {profile.unitPoints.toLocaleString()} Pt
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

              <p className="mt-3 text-xs font-bold">ソロ用のPt・道具はこのブラウザに保存されます。</p>
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                {helperItems.map((item) => (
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
                      onClick={() => handleBuy(item.id, helperItemText(item).name)}
                      className="rpg-btn-gold mt-3 w-full py-2 text-xs font-black"
                    >
                      {item.cost} Pt で交換
                    </button>
                  </div>
                ))}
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
        <div role="dialog" aria-modal="true" aria-label="アカウント登録・ログイン" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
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
                {!soundEnabled && (
                  <p className="text-[11px] font-bold text-[#694322]">
                    いまは消音中です。上の「サウンド OFF」を押すと音が出ます。
                  </p>
                )}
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
                    className="rpg-btn-gold inline-flex flex-1 items-center justify-center gap-1.5 px-3 py-2 text-xs font-black disabled:opacity-60"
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
                    className="rpg-btn-gold shrink-0 px-3 py-1.5 text-xs font-black disabled:cursor-not-allowed disabled:opacity-60"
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
                      className="rpg-btn-gold w-full py-2 text-sm font-black disabled:cursor-not-allowed disabled:opacity-60"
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
                      className="rpg-btn-crimson w-full py-2 text-sm font-black disabled:cursor-not-allowed disabled:opacity-60"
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
