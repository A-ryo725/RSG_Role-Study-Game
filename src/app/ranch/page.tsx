'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  Clapperboard,
  Flame,
  Footprints,
  Ghost,
  Heart,
  RotateCcw,
  ScrollText,
  Search,
  ShieldAlert,
  Sparkles,
  Star,
  Swords,
  Trash2,
  X,
} from 'lucide-react';
import { useAppStore } from '@/lib/appStore';
import { getBossAssetUrls } from '@/lib/bossAssets';
import { playSfx } from '@/lib/sound';
import { shuffleReviewItems } from '@/lib/reviewShuffle';
import { filterRanchMonsters, selectPastureMonsters } from '@/lib/ranchMerge';
import { RanchMonster, RanchMotion, RanchWordItem, ReviewItem } from '@/types';
import { preloadRanchAssets } from '@/components/three/ranchPreload';

interface StoredExamSchedule {
  id: string;
  subject: string;
  date: string; // YYYY-MM-DD
}

const EXAM_STORAGE_PREFIX = 'slide_raid_exams_v1_';

function getDaysUntil(dateStr: string): number {
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return 5;
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const target = new Date(y, m - 1, d);
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

const RanchDioramaScene = dynamic(
  () =>
    import('@/components/three/RanchDioramaScene').then(
      (mod) => mod.RanchDioramaScene
    ),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-full w-full items-center justify-center bg-sky-200 text-xs font-black text-slate-800">
        3Dボス牧場を読み込み中...
      </div>
    ),
  }
);

const STATE_BADGE: Record<
  RanchMotion,
  { label: string; badgeClass: string; desc: string }
> = {
  walk: {
    label: 'お散歩中',
    badgeClass: 'bg-emerald-600 text-white border-emerald-200',
    desc: '牧場の草原でのんびり過ごしています（忘却曲線も安定）',
  },
  happy: {
    label: 'ごきげん',
    badgeClass: 'bg-amber-400 text-[#2d1807] border-[#4a2c14]',
    desc: '復習バッチリ！嬉しそうに飛び跳ねて喜んでいます',
  },
  rampage: {
    label: '3日放置・暴走中',
    badgeClass: 'bg-rose-600 text-white border-amber-300',
    desc: '記憶が薄れて暴れています！下の3問ミニ復習で鎮静化しよう',
  },
  gone: {
    label: '7日放置・脱走中',
    badgeClass: 'bg-slate-700 text-slate-100 border-slate-300',
    desc: '完全に忘れて脱走してしまいました…3問テストで呼び戻そう！',
  },
};

function BrassRivets() {
  return (
    <>
      <span aria-hidden="true" className="rpg-rivet left-1.5 top-1.5" />
      <span aria-hidden="true" className="rpg-rivet right-1.5 top-1.5" />
      <span aria-hidden="true" className="rpg-rivet bottom-1.5 left-1.5" />
      <span aria-hidden="true" className="rpg-rivet bottom-1.5 right-1.5" />
    </>
  );
}

function RanchPageContent() {
  const searchParams = useSearchParams();
  const monsterParam = searchParams.get('monster');

  const {
    profile,
    monsters,
    updateMonsterState,
    toggleMonsterFavorite,
    deleteMonster,
    reviewMonsterSuccess,
    soundEnabled,
  } = useAppStore();

  const [selectedId, setSelectedId] = useState<string>(
    () => monsterParam || monsters[0]?.id || 'mon-dragon-1'
  );

  // ホーム画面と共通の localStorage から最直近の試験カウントダウンを取得
  const [examCountdown, setExamCountdown] = useState<{
    subject: string;
    daysLeft: number;
  }>({ subject: '試験', daysLeft: 5 });

  useEffect(() => {
    if (!profile.uid) return;
    try {
      const raw = localStorage.getItem(`${EXAM_STORAGE_PREFIX}${profile.uid}`);
      if (!raw) return;
      const parsed = JSON.parse(raw) as StoredExamSchedule[];
      if (!Array.isArray(parsed) || parsed.length === 0) return;
      const upcoming = parsed
        .map((e) => ({ subject: e.subject, daysLeft: getDaysUntil(e.date) }))
        .filter((e) => e.daysLeft >= 0)
        .sort((a, b) => a.daysLeft - b.daysLeft);
      if (upcoming[0]) {
        setExamCountdown(upcoming[0]);
      }
    } catch {
      // ignore parse error and keep default 5 days
    }
  }, [profile.uid]);

  useEffect(() => {
    if (monsterParam) {
      setSelectedId(monsterParam);
    }
  }, [monsterParam]);
  const selectedMonster = useMemo(
    () => monsters.find((m) => m.id === selectedId) || monsters[0],
    [monsters, selectedId]
  );

  // 吹き出しセリフ・UI表示切替ステート
  const [dialogueIndex, setDialogueIndex] = useState(0);
  const [demoOpen, setDemoOpen] = useState(false);
  const [isAvatarBouncing, setIsAvatarBouncing] = useState(false);
  const bounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerAvatarBounce = () => {
    setIsAvatarBouncing(false);
    if (bounceTimerRef.current) {
      clearTimeout(bounceTimerRef.current);
    }
    requestAnimationFrame(() => {
      setIsAvatarBouncing(true);
      bounceTimerRef.current = setTimeout(() => {
        setIsAvatarBouncing(false);
      }, 520);
    });
  };

  useEffect(() => {
    return () => {
      if (bounceTimerRef.current) {
        clearTimeout(bounceTimerRef.current);
      }
    };
  }, []);

  const rampageMonster = useMemo(() => {
    if (selectedMonster?.state === 'rampage') return selectedMonster;
    return monsters.find((m) => m.state === 'rampage') ?? null;
  }, [monsters, selectedMonster]);

  const dialogueMode =
    selectedMonster?.state === 'rampage'
      ? 'rampage'
      : selectedMonster?.state === 'gone'
      ? 'gone'
      : 'normal';

  useEffect(() => {
    setDialogueIndex(0);
  }, [selectedMonster?.id, dialogueMode]);

  const dialogueLines = useMemo(() => {
    if (!selectedMonster) return [];

    if (selectedMonster.state === 'rampage') {
      const lines: { tag: string; text: string }[] = [
        {
          tag: '暴走警告',
          text: '3日放置されて記憶が暴走中！3問復習で鎮めてくれ！',
        },
      ];
      if (selectedMonster.keyPoints[0]) {
        lines.push({
          tag: '忘却アラート',
          text: `このままじゃ「${selectedMonster.keyPoints[0]}」も忘れちゃうぞ！早く3問復習しよう！`,
        });
      }
      if (selectedMonster.weakQuestions[0]?.evidence) {
        lines.push({
          tag: `弱点SOS (p.${selectedMonster.weakQuestions[0].pageNumber})`,
          text: selectedMonster.weakQuestions[0].evidence,
        });
      }
      return lines;
    }

    if (selectedMonster.state === 'gone') {
      return [
        {
          tag: '脱走中',
          text: '記憶の彼方へ脱走中…3問テストで呼び戻そう！',
        },
        {
          tag: '遠くからの声',
          text: `……「${selectedMonster.lectureTitle}」の要点を思い出してくれたら、また牧場に戻るよ…`,
        },
      ];
    }

    const lines: { tag: string; text: string }[] = [];
    const seen = new Set<string>();

    if (selectedMonster.ranchWords && selectedMonster.ranchWords.length > 0) {
      for (const rw of selectedMonster.ranchWords) {
        const trimmedLine = rw.line.trim();
        const trimmedWord = rw.word.trim();
        if (trimmedWord && trimmedLine && !seen.has(trimmedLine)) {
          seen.add(trimmedLine);
          lines.push({ tag: trimmedWord, text: trimmedLine });
        }
      }
    }

    for (const kp of selectedMonster.keyPoints) {
      const trimmed = kp.trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        lines.push({ tag: '重要キーワード', text: trimmed });
      }
    }

    for (const wq of selectedMonster.weakQuestions) {
      const trimmed = wq.evidence.trim();
      if (trimmed && !seen.has(trimmed)) {
        seen.add(trimmed);
        lines.push({
          tag: `弱点解説 (p.${wq.pageNumber})`,
          text: trimmed,
        });
      }
    }

    if (lines.length === 0) {
      lines.push({
        tag: 'ひとこと',
        text: `${selectedMonster.lectureTitle}の復習、いつでも付き合うよ！`,
      });
    }

    return lines;
  }, [selectedMonster]);

  const activeDialogue =
    dialogueLines[dialogueIndex % Math.max(1, dialogueLines.length)] ?? null;

  const selectedMonsterIdRef = useRef(selectedMonster?.id);
  selectedMonsterIdRef.current = selectedMonster?.id;
  const dialogueLinesLenRef = useRef(dialogueLines.length);
  dialogueLinesLenRef.current = dialogueLines.length;
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const handleSelectMonster = useCallback((id: string) => {
    setSpeechOpen(true);
    playSfx('ranchPop', soundEnabledRef.current);
    if (selectedMonsterIdRef.current && id === selectedMonsterIdRef.current) {
      setDialogueIndex((prev) =>
        dialogueLinesLenRef.current > 0 ? (prev + 1) % dialogueLinesLenRef.current : 0
      );
      setSpeechIndex((prev) =>
        monsterWordsLenRef.current > 0 ? (prev + 1) % monsterWordsLenRef.current : 0
      );
      triggerAvatarBounce();
    } else {
      setSelectedId(id);
      setDialogueIndex(0);
      setSpeechIndex(0);
      triggerAvatarBounce();
    }
  }, []);

  const handleAdvanceDialogue = () => {
    triggerAvatarBounce();
    if (dialogueLines.length <= 1) {
      playSfx('click', soundEnabled);
      return;
    }
    setDialogueIndex((prev) => (prev + 1) % dialogueLines.length);
    playSfx('stamp', soundEnabled);
  };

  const handlePetMonster = () => {
    if (!selectedMonster) return;
    const wasNormal =
      selectedMonster.state === 'walk' || selectedMonster.state === 'happy';
    updateMonsterState(selectedMonster.id, 'happy');
    playSfx('heal', soundEnabled);
    triggerAvatarBounce();
    if (wasNormal && dialogueLines.length > 0) {
      setDialogueIndex((prev) => (prev + 1) % dialogueLines.length);
    } else {
      setDialogueIndex(0);
    }
  };

  // 3問ミニ復習モーダル用ステート
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewStep, setReviewStep] = useState(0);
  const [reviewCorrect, setReviewCorrect] = useState(0);
  const [pickedAnswer, setPickedAnswer] = useState<number | null>(null);
  const [reviewFinished, setReviewFinished] = useState(false);
  const [shuffledReviewQuestions, setShuffledReviewQuestions] = useState<ReviewItem[]>([]);
  const [speechIndex, setSpeechIndex] = useState(0);
  const [speechOpen, setSpeechOpen] = useState(false);
  const [favoritesOnly, setFavoritesOnly] = useState(false);
  const [manageOpen, setManageOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const favoriteCount = useMemo(
    () => monsters.filter((m) => Boolean(m.favorite)).length,
    [monsters]
  );
  const sidebarMonsters = useMemo(
    () => (favoritesOnly ? monsters.filter((m) => Boolean(m.favorite)) : monsters),
    [monsters, favoritesOnly]
  );
  const pastureMonsters = useMemo(
    () =>
      selectPastureMonsters(monsters, {
        selectedId: selectedMonster?.id,
        favoritesOnly,
        maxCount: 5,
      }),
    [monsters, selectedMonster?.id, favoritesOnly]
  );
  const pastureIdSet = useMemo(
    () => new Set(pastureMonsters.map((m) => m.id)),
    [pastureMonsters]
  );
  const modalFilteredMonsters = useMemo(
    () => filterRanchMonsters(monsters, { query: searchQuery, favoritesOnly }),
    [monsters, searchQuery, favoritesOnly]
  );

  const monsterWords = useMemo<RanchWordItem[]>(() => {
    if (!selectedMonster) return [];
    if (selectedMonster.ranchWords && selectedMonster.ranchWords.length > 0) {
      return selectedMonster.ranchWords;
    }
    return (selectedMonster.keyPoints || []).map((kp, idx) => ({
      word: `要点${idx + 1}`,
      line: kp,
    }));
  }, [selectedMonster]);

  useEffect(() => {
    setSpeechIndex(0);
  }, [selectedMonster?.id]);

  useEffect(() => {
    if (!speechOpen || monsterWords.length <= 1 || reviewOpen) return;
    const timer = window.setInterval(() => {
      setSpeechIndex((prev) => (prev + 1) % monsterWords.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [speechOpen, monsterWords.length, reviewOpen]);

  const monsterWordsLenRef = useRef(monsterWords.length);
  monsterWordsLenRef.current = monsterWords.length;

  const handleNextSpeech = useCallback(() => {
    playSfx('ranchPop', soundEnabledRef.current);
    if (monsterWordsLenRef.current === 0) return;
    setSpeechIndex((prev) => (prev + 1) % monsterWordsLenRef.current);
  }, []);

  const activeWordIndex =
    monsterWords.length > 0 ? speechIndex % monsterWords.length : 0;

  const activeSpeech = useMemo<RanchWordItem | null>(() => {
    if (!selectedMonster || monsterWords.length === 0) return null;
    const currentWord = monsterWords[activeWordIndex];
    if (selectedMonster.state === 'rampage') {
      return {
        word: currentWord.word,
        line: `「${currentWord.word}」を忘れかけてるぞ！早く3問復習して！`,
      };
    }
    if (selectedMonster.state === 'gone') {
      return {
        word: currentWord.word,
        line: `「${currentWord.word}」の記憶が薄れて家出中…復習で呼び戻して！`,
      };
    }
    return currentWord;
  }, [selectedMonster, monsterWords, activeWordIndex]);

  const openReviewModalFor = (targetMonster?: RanchMonster) => {
    playSfx('click', soundEnabled);
    const target = targetMonster ?? selectedMonster;
    setShuffledReviewQuestions(shuffleReviewItems(target?.weakQuestions || []));
    setReviewStep(0);
    setReviewCorrect(0);
    setPickedAnswer(null);
    setReviewFinished(false);
    setReviewOpen(true);
  };

  const openReviewModal = () => {
    openReviewModalFor();
  };

  const handleEmergencyReview = (monsterId: string) => {
    setSelectedId(monsterId);
    setDialogueIndex(0);
    const target = monsters.find((m) => m.id === monsterId);
    openReviewModalFor(target);
  };

  const reviewQuestions =
    reviewOpen && shuffledReviewQuestions.length > 0
      ? shuffledReviewQuestions
      : selectedMonster?.weakQuestions || [];
  const activeQuestion = reviewQuestions[reviewStep];

  const handleAnswerReview = (choiceIdx: number) => {
    if (pickedAnswer !== null || !activeQuestion) return;
    setPickedAnswer(choiceIdx);
    const ok = choiceIdx === activeQuestion.correctIndex;
    if (ok) {
      setReviewCorrect((c) => c + 1);
      playSfx('quizCorrect', soundEnabled);
    } else {
      playSfx('quizWrong', soundEnabled);
    }
  };

  const handleNextReview = () => {
    if (reviewStep < reviewQuestions.length - 1) {
      setReviewStep((s) => s + 1);
      setPickedAnswer(null);
    } else {
      setReviewFinished(true);
      const passed = reviewCorrect >= 2 || reviewCorrect === reviewQuestions.length;
      if (passed && selectedMonster) {
        reviewMonsterSuccess(selectedMonster.id, 80);
        playSfx('heal', soundEnabled);
      }
    }
  };

  if (!selectedMonster) {
    return (
      <div className="relative flex min-h-screen items-center justify-center overflow-hidden px-4 pb-10 pt-14">
        <Image
          src="/images/bg-home-fantasy.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          quality={78}
          className="pointer-events-none select-none object-cover"
        />
        <div className="pointer-events-none absolute inset-0 bg-slate-950/45" />
        <div className="rpg-hud-wood relative z-10 w-full max-w-lg p-3.5">
          <BrassRivets />
          <div className="rpg-hud-parchment space-y-4 p-6 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#5c3a21] bg-emerald-100 text-[#2d6a36] shadow-[0_2px_0_#5c3a21]">
              <Sparkles className="h-8 w-8" />
            </div>
            <h1 className="text-xl font-black text-[#2d1807]">
              ボス牧場（まだ仲間がいません）
            </h1>
            <p className="text-xs font-bold leading-relaxed text-[#5c3a21]">
              講義資料（PDF / PPTX / PNG）からレイドバトルに勝利して単位ボスを浄化すると、ちびモンスターになってこの3D牧場で暮らし始めます！
            </p>
            <Link
              href="/raid"
              onClick={() => playSfx('click', soundEnabled)}
              className="rpg-cmd-btn rpg-cmd-crimson inline-flex items-center justify-center gap-2 px-6 py-3 text-sm"
            >
              <Swords className="h-4 w-4 text-amber-200" />
              レイド準備へ出撃する
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const badge = STATE_BADGE[selectedMonster.state];
  const affectionLevel = Math.max(1, Math.min(5, selectedMonster.leitnerBox));

  return (
    <div className="relative flex min-h-screen flex-col overflow-hidden bg-gradient-to-b from-sky-400 via-sky-200 to-emerald-100 lg:h-screen lg:overflow-hidden">
      {/* CSS装飾：青空にふんわり浮かぶ白い雲 */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
      >
        <div className="animate-float-slow absolute left-[7%] top-[9%] h-10 w-32 rounded-full bg-white/80 blur-[1px]">
          <span className="absolute -top-4 left-5 h-12 w-12 rounded-full bg-white/90" />
          <span className="absolute -top-6 left-14 h-14 w-14 rounded-full bg-white/85" />
        </div>
        <div
          className="animate-float-slow absolute right-[10%] top-[13%] h-9 w-28 rounded-full bg-white/75 blur-[1px]"
          style={{ animationDelay: '1.2s' }}
        >
          <span className="absolute -top-4 left-4 h-10 w-10 rounded-full bg-white/85" />
          <span className="absolute -top-5 left-11 h-12 w-12 rounded-full bg-white/80" />
        </div>
        <div
          className="animate-float-slow absolute left-[28%] top-[5%] h-8 w-24 rounded-full bg-white/65 blur-[1px]"
          style={{ animationDelay: '2.1s' }}
        >
          <span className="absolute -top-3 left-4 h-9 w-9 rounded-full bg-white/75" />
          <span className="absolute -top-4 left-10 h-10 w-10 rounded-full bg-white/70" />
        </div>
        <div
          className="animate-float-slow absolute bottom-[22%] left-[12%] h-8 w-28 rounded-full bg-white/55 blur-[2px]"
          style={{ animationDelay: '0.7s' }}
        />
        <div
          className="animate-float-slow absolute bottom-[26%] right-[24%] h-7 w-24 rounded-full bg-white/50 blur-[2px]"
          style={{ animationDelay: '1.7s' }}
        />
      </div>

      {/* 全面 3D 浮遊島ジオラマキャンバス */}
      <div className="relative z-10 h-[56vh] min-h-[380px] w-full lg:absolute lg:inset-0 lg:h-full">
        <RanchDioramaScene
          monsters={pastureMonsters}
          selectedId={selectedMonster.id}
          activeSpeech={speechOpen ? activeSpeech : null}
          onNextSpeech={handleNextSpeech}
          onSelectMonster={handleSelectMonster}
        />
      </div>

      {/* ======================================================= */}
      {/* HUD 1：左上 パーティ・ポートレートHUD（縦並びキャラ切替・検索・お気に入り） */}
      {/* ======================================================= */}
      <aside className="pointer-events-none absolute left-3 top-14 z-20 flex flex-col gap-1.5">
        <div className="pointer-events-auto inline-flex items-center justify-center gap-1 self-start rounded-full border-2 border-[#d9ab50] bg-[#2a1609]/92 px-2.5 py-0.5 text-[9px] font-black tracking-[0.16em] text-amber-200 shadow-[0_2px_0_#160b04]">
          <span>仲間</span>
          <span className="text-[#ffe28a]">{monsters.length}</span>
        </div>

        <div className="pointer-events-auto flex w-[84px] flex-col gap-1">
          <button
            type="button"
            aria-pressed={favoritesOnly}
            onClick={() => {
              playSfx('click', soundEnabled);
              setFavoritesOnly((prev) => !prev);
            }}
            title="お気に入りだけ表示を切り替え"
            className={`flex items-center justify-center gap-1 rounded-lg border-2 px-1.5 py-1 text-[9px] font-black shadow-[0_2px_0_#160b04] transition-all ${
              favoritesOnly
                ? 'border-[#3a210d] bg-gradient-to-b from-amber-200 to-amber-400 text-[#2d1807]'
                : 'border-[#8a6533] bg-[#2a1609]/92 text-amber-100 hover:bg-[#3e220f]'
            }`}
          >
            <Star
              className={`h-3 w-3 shrink-0 ${
                favoritesOnly ? 'fill-amber-600 text-[#2d1807]' : 'text-amber-300'
              }`}
            />
            <span className="truncate">お気に入り {favoriteCount}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              playSfx('click', soundEnabled);
              setConfirmDeleteId(null);
              setManageOpen(true);
            }}
            className="flex items-center justify-center gap-1 rounded-lg border-2 border-[#8a6533] bg-[#2a1609]/92 px-1.5 py-1 text-[9px] font-black text-amber-100 shadow-[0_2px_0_#160b04] hover:bg-[#3e220f]"
          >
            <Search className="h-3 w-3 shrink-0 text-amber-300" />
            <span className="truncate">検索・管理</span>
          </button>
        </div>

        <div className="flex max-h-[44vh] flex-col gap-2 overflow-y-auto pr-1 pt-1">
          {favoritesOnly && sidebarMonsters.length === 0 ? (
            <div className="pointer-events-auto w-[76px] rounded-xl border-2 border-[#8a6533] bg-[#2a1609]/90 px-1.5 py-2 text-center text-[9px] font-bold leading-snug text-amber-200">
              お気に入り
              <br />
              0体
            </div>
          ) : (
            sidebarMonsters.map((m) => {
              const isSelected = m.id === selectedMonster.id;
              const isRampage = m.state === 'rampage';
              const isGone = m.state === 'gone';
              const monPct = Math.max(0, Math.min(100, m.leitnerBox * 20));

              const slotVariant = isRampage
                ? 'rpg-portrait-slot-rampage'
                : isGone
                ? 'rpg-portrait-slot-gone'
                : '';

              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleSelectMonster(m.id)}
                  title={`${m.name}（${m.lectureTitle}）`}
                  className={`pointer-events-auto rpg-portrait-slot group relative flex w-[70px] shrink-0 flex-col items-center px-1.5 pb-1.5 pt-1.5 ${slotVariant} ${
                    isSelected ? 'rpg-portrait-slot-selected' : ''
                  }`}
                >
                  {/* 選択中インジケーター（左縁の黄金ポインタ） */}
                  {isSelected && (
                    <span
                      aria-hidden="true"
                      className="absolute -left-2.5 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center rounded-full border-2 border-[#2a1506] bg-gradient-to-b from-[#fff2b5] to-[#dca02b] text-[#2a1506] shadow-[0_2px_4px_rgba(0,0,0,0.5)]"
                    >
                      <ChevronRight className="h-3 w-3 stroke-[3]" />
                    </span>
                  )}

                  {/* お気に入り星バッジ */}
                  {m.favorite && (
                    <span
                      aria-label="お気に入り"
                      className="absolute -left-1.5 -top-1.5 z-10 flex h-4 w-4 items-center justify-center rounded-full border border-[#3a210d] bg-amber-300 text-[#78350f] shadow"
                    >
                      <Star className="h-2.5 w-2.5 fill-amber-600" />
                    </span>
                  )}

                  {/* 暴走・脱走バッジ（右上重ね） */}
                  {isRampage && (
                    <span className="animate-bounce absolute -right-2 -top-2 z-10 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#2d0a0a] bg-gradient-to-b from-rose-500 to-rose-700 text-white shadow-[0_2px_6px_rgba(225,29,72,0.85)]">
                      <Flame className="h-3 w-3" />
                    </span>
                  )}
                  {isGone && (
                    <span className="absolute -right-2 -top-2 z-10 flex h-5 w-5 items-center justify-center rounded-full border-2 border-slate-900 bg-slate-600 text-white shadow">
                      <Ghost className="h-3 w-3" />
                    </span>
                  )}

                  {/* キャラ顔フレーム */}
                  <div
                    className={`relative flex h-11 w-11 items-center justify-center overflow-hidden rounded-xl border-2 p-0.5 shadow-[inset_0_2px_6px_rgba(92,58,24,0.28)] ${
                      isRampage
                        ? 'border-rose-300 bg-gradient-to-b from-rose-50 to-rose-200'
                        : isGone
                        ? 'border-slate-400 bg-slate-200 grayscale opacity-55'
                        : isSelected
                        ? 'border-[#ffe596] bg-[radial-gradient(circle_at_50%_30%,#fffdf5_0%,#f1d99c_100%)]'
                        : 'border-[#7a5026] bg-[radial-gradient(circle_at_50%_30%,#fffaf0_0%,#e8cf9b_100%)]'
                    }`}
                  >
                    <Image
                      src={getBossAssetUrls(m.style).chibi}
                      alt={m.name}
                      width={40}
                      height={40}
                      className="h-9 w-9 object-contain drop-shadow-[0_2px_2px_rgba(45,24,7,0.3)]"
                    />
                  </div>

                  {/* ミニ定着率ゲージ */}
                  <div className="mt-1 h-1 w-11 overflow-hidden rounded-full border border-[#251306] bg-[#1a0d05]">
                    <div
                      className={`h-full rounded-full ${
                        isRampage
                          ? 'bg-rose-500'
                          : isGone
                          ? 'bg-slate-400'
                          : 'bg-gradient-to-r from-emerald-400 to-amber-300'
                      }`}
                      style={{ width: `${monPct}%` }}
                    />
                  </div>

                  <span
                    className={`mt-0.5 w-full truncate text-center text-[10px] font-black leading-tight drop-shadow-[0_1px_1px_rgba(0,0,0,0.85)] ${
                      isSelected
                        ? 'text-[#fff7d1]'
                        : isGone
                        ? 'text-slate-300'
                        : 'text-amber-100/95'
                    }`}
                  >
                    {m.name}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </aside>

      {/* ======================================================= */}
      {/* HUD 2：上部中央 イベント＆アラート・バナーHUD             */}
      {/* ======================================================= */}
      <div className="pointer-events-none absolute left-1/2 top-2.5 z-20 flex w-[min(64vw,440px)] -translate-x-1/2 flex-col items-center gap-1.5">
        {/* クエストヘッダー風カウントダウンプレート */}
        <div className="pointer-events-auto rpg-quest-ribbon-shell relative w-full">
          <div className="rpg-hud-wood p-1">
            <BrassRivets />
            <div className="rpg-hud-parchment flex items-center justify-center gap-2.5 px-3.5 py-1.5 text-center">
              <span
                aria-hidden="true"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-[#e9be60] bg-gradient-to-b from-[#b92f2a] to-[#7c1614] text-amber-100 shadow-[0_2px_0_#2b0b0b]"
              >
                <CalendarDays className="h-3.5 w-3.5" />
              </span>

              <div className="flex min-w-0 flex-wrap items-baseline justify-center gap-x-1.5 gap-y-0 text-xs font-black text-[#2f1a0a] sm:text-sm">
                <span className="truncate text-[#8f1d1d]">
                  {examCountdown.subject}
                </span>
                {examCountdown.daysLeft > 0 ? (
                  <span className="inline-flex items-baseline gap-1">
                    <span className="text-[11px] font-bold text-[#5c3a21]">
                      まで あと
                    </span>
                    <span className="rounded-md border border-[#d4a64a] bg-[#fffaf0] px-1.5 py-0 text-base font-black leading-tight text-rose-700 shadow-[inset_0_1px_2px_rgba(92,58,24,0.18)] sm:text-lg">
                      {examCountdown.daysLeft}
                    </span>
                    <span className="text-xs font-black text-[#2f1a0a]">
                      日！
                    </span>
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-md bg-rose-700 px-2 py-0.5 text-xs font-black text-amber-100">
                    <Flame className="h-3.5 w-3.5" />
                    本日 試験当日！
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 緊急クエスト風 暴走アラートバー */}
        {rampageMonster && (
          <button
            type="button"
            onClick={() => handleEmergencyReview(rampageMonster.id)}
            className="pointer-events-auto rpg-emergency-bar flex w-[96%] items-center justify-between gap-2 px-3 py-1.5 text-left"
          >
            <div className="flex min-w-0 items-center gap-1.5">
              <ShieldAlert className="h-4 w-4 shrink-0 animate-pulse text-amber-200 drop-shadow" />
              <span className="truncate text-[11px] font-black tracking-wide text-[#fff8e7] drop-shadow-[0_1px_2px_rgba(0,0,0,0.75)]">
                緊急！牧場の柵ピンチ『{rampageMonster.name}』暴走中
              </span>
            </div>
            <span className="shrink-0 rounded-md border border-[#fff2bd] bg-gradient-to-b from-[#fde078] to-[#d59322] px-2 py-0.5 text-[10px] font-black text-[#2d1604] shadow-[0_2px_0_#3b0a08]">
              3問復習 →
            </span>
          </button>
        )}
      </div>

      {/* ======================================================= */}
      {/* HUD 5：右上 コンパクトなシステムボタン（状態デモ）         */}
      {/* ======================================================= */}
      <div className="pointer-events-auto absolute right-3 top-2.5 z-30">
        <button
          type="button"
          onClick={() => {
            playSfx('click', soundEnabled);
            setDemoOpen((prev) => !prev);
          }}
          title="状態デモメニューを開く"
          aria-label="状態デモメニューを開く"
          aria-expanded={demoOpen}
          className={`rpg-sys-medallion relative flex h-11 w-11 items-center justify-center ${
            demoOpen
              ? 'rpg-sys-medallion-active text-[#2d1604]'
              : 'text-amber-200'
          }`}
        >
          <Clapperboard className="h-5 w-5 drop-shadow-[0_1px_1px_rgba(0,0,0,0.45)]" />
          <span className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 rounded-full border border-[#d9ab50] bg-[#241307] px-1.5 py-0 text-[8px] font-black tracking-wider text-amber-200 shadow">
            DEMO
          </span>
        </button>

        {demoOpen && (
          <div className="rpg-hud-wood absolute right-0 top-full z-30 mt-3 w-64 p-3 text-amber-50">
            <BrassRivets />
            <div className="mb-2 flex items-center justify-between border-b border-[#7c5c2d]/80 pb-1.5">
              <span className="flex items-center gap-1.5 truncate text-[11px] font-black text-amber-200">
                <Clapperboard className="h-3.5 w-3.5 shrink-0 text-[#f3c65f]" />
                <span className="truncate">{selectedMonster.name} の状態デモ</span>
              </span>
              <button
                type="button"
                onClick={() => setDemoOpen(false)}
                className="rounded-md border border-[#b48942] bg-[#3a2211] p-0.5 text-amber-200 transition-colors hover:bg-[#523118]"
                aria-label="状態デモを閉じる"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => {
                  updateMonsterState(selectedMonster.id, 'walk');
                  playSfx('click', soundEnabled);
                }}
                className={`rpg-cmd-btn flex items-center justify-center gap-1 border-2 py-1.5 text-[11px] ${
                  selectedMonster.state === 'walk'
                    ? 'border-[#14532d] bg-gradient-to-b from-emerald-300 to-emerald-400 text-[#0f3d20] shadow-[0_2px_0_#0f3d20]'
                    : 'border-[#8a6533] bg-[#3a2211] text-amber-100 shadow-[0_2px_0_#1a0d05] hover:bg-[#4e2f18]'
                }`}
              >
                <Footprints className="h-3.5 w-3.5" />
                お散歩
              </button>
              <button
                type="button"
                onClick={() => {
                  updateMonsterState(selectedMonster.id, 'happy');
                  playSfx('heal', soundEnabled);
                }}
                className={`rpg-cmd-btn flex items-center justify-center gap-1 border-2 py-1.5 text-[11px] ${
                  selectedMonster.state === 'happy'
                    ? 'border-[#4a2a0b] bg-gradient-to-b from-amber-200 to-amber-400 text-[#2d1807] shadow-[0_2px_0_#2d1807]'
                    : 'border-[#8a6533] bg-[#3a2211] text-amber-100 shadow-[0_2px_0_#1a0d05] hover:bg-[#4e2f18]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                喜び
              </button>
              <button
                type="button"
                onClick={() => {
                  updateMonsterState(selectedMonster.id, 'rampage');
                  playSfx('wrong', soundEnabled);
                }}
                className={`rpg-cmd-btn flex items-center justify-center gap-1 border-2 py-1.5 text-[11px] ${
                  selectedMonster.state === 'rampage'
                    ? 'border-amber-200 bg-gradient-to-b from-rose-500 to-rose-700 text-white shadow-[0_2px_0_#380909]'
                    : 'border-[#8a6533] bg-[#3a2211] text-amber-100 shadow-[0_2px_0_#1a0d05] hover:bg-[#4e2f18]'
                }`}
              >
                <Flame className="h-3.5 w-3.5" />
                3日放置(暴走)
              </button>
              <button
                type="button"
                onClick={() => {
                  updateMonsterState(selectedMonster.id, 'gone');
                  playSfx('wrong', soundEnabled);
                }}
                className={`rpg-cmd-btn flex items-center justify-center gap-1 border-2 py-1.5 text-[11px] ${
                  selectedMonster.state === 'gone'
                    ? 'border-slate-200 bg-gradient-to-b from-slate-500 to-slate-600 text-white shadow-[0_2px_0_#1e293b]'
                    : 'border-[#8a6533] bg-[#3a2211] text-amber-100 shadow-[0_2px_0_#1a0d05] hover:bg-[#4e2f18]'
                }`}
              >
                <Ghost className="h-3.5 w-3.5" />
                7日放置(脱走)
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ======================================================= */}
      {/* HUD 4：下部中央 RPGトークウィンドウ（重要キーワード吹き出し） */}
      {/* ======================================================= */}
      <div className="relative z-20 mx-auto w-full px-3 pb-2 pt-2 lg:pointer-events-none lg:absolute lg:bottom-3 lg:left-[96px] lg:right-[344px] lg:mx-auto lg:w-auto lg:max-w-[550px] lg:p-0">
        <div>
          {/* 王道RPGメッセージウィンドウ（タップで重要ワード切替＋ちびキャラ跳ね） */}
          {activeDialogue && (
            <button
              type="button"
              onClick={handleAdvanceDialogue}
              className="pointer-events-auto rpg-hud-wood group relative w-full p-1.5 text-left transition-transform duration-100 hover:-translate-y-0.5 active:translate-y-0.5"
            >
              <BrassRivets />
              <div
                className={`relative rounded-[11px] border-2 px-3 py-2 ${
                  selectedMonster.state === 'rampage'
                    ? 'border-rose-700 bg-gradient-to-b from-rose-50 via-rose-100/95 to-rose-200/90 text-rose-950 shadow-[inset_0_0_0_1.5px_rgba(244,63,94,0.35)]'
                    : selectedMonster.state === 'gone'
                    ? 'border-slate-500 bg-gradient-to-b from-slate-100 to-slate-200 text-slate-800 shadow-[inset_0_0_0_1.5px_rgba(148,163,184,0.45)]'
                    : 'rpg-hud-parchment'
                }`}
              >
                <div className="flex items-center gap-3">
                  {/* 左：金縁ポートレート枠（タップでピョコンと跳ねる） */}
                  <div
                    className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border-2 p-1 shadow-[0_2px_0_#3b220d,inset_0_2px_5px_rgba(92,58,24,0.2)] ${
                      selectedMonster.state === 'rampage'
                        ? 'border-rose-600 bg-rose-50'
                        : selectedMonster.state === 'gone'
                        ? 'border-slate-500 bg-slate-200 opacity-55 grayscale'
                        : 'border-[#a56f2a] bg-[radial-gradient(circle_at_50%_30%,#fffdf6_0%,#f1d9a2_100%)]'
                    }`}
                  >
                    <Image
                      src={getBossAssetUrls(selectedMonster.style).chibi}
                      alt={selectedMonster.name}
                      width={42}
                      height={42}
                      className={`h-10 w-10 object-contain drop-shadow-[0_2px_2px_rgba(45,24,7,0.25)] ${
                        isAvatarBouncing ? 'animate-hud-chibi-pop' : ''
                      }`}
                    />
                  </div>

                  {/* 右：ネームプレート＋セリフ本文＋点滅カーソル */}
                  <div className="min-w-0 flex-1 pr-3">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-md border border-[#d4a64a] bg-gradient-to-b from-[#5a3519] to-[#341c0b] px-2 py-0.5 text-[11px] font-black text-amber-100 shadow-[0_1px_0_#1e0f05]">
                          {selectedMonster.name}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-black ${
                            selectedMonster.state === 'rampage'
                              ? 'border-rose-800 bg-rose-600 text-white'
                              : selectedMonster.state === 'gone'
                              ? 'border-slate-600 bg-slate-700 text-slate-100'
                              : 'border-[#9e6f2d] bg-amber-200/90 text-[#351c08]'
                          }`}
                        >
                          {activeDialogue.tag}
                        </span>
                      </div>

                      <span className="rounded-md border border-[#b99658]/60 bg-[#4a2c14]/10 px-1.5 py-0.5 text-[10px] font-black text-[#593518]">
                        {(dialogueIndex % dialogueLines.length) + 1} /{' '}
                        {dialogueLines.length}
                      </span>
                    </div>

                    <p className="mt-1.5 text-xs font-black leading-snug sm:text-[13px]">
                      「{activeDialogue.text}」
                    </p>
                  </div>
                </div>

                {/* RPGメッセージ送りカーソル */}
                <span
                  aria-hidden="true"
                  className={`animate-hud-cursor absolute bottom-1.5 right-2.5 text-[11px] font-black ${
                    selectedMonster.state === 'rampage'
                      ? 'text-rose-700'
                      : selectedMonster.state === 'gone'
                      ? 'text-slate-500'
                      : 'text-[#9a5c16]'
                  }`}
                >
                  ▼
                </span>
              </div>
            </button>
          )}
        </div>
      </div>

      {/* ======================================================= */}
      {/* HUD 3：右下 ステータス＆コマンドHUD（飼育カルテ・お世話） */}
      {/* ======================================================= */}
      <aside className="relative z-20 mx-auto w-[312px] pb-3 sm:w-[326px] lg:pointer-events-auto lg:absolute lg:bottom-3 lg:right-3 lg:mx-0 lg:w-[312px] xl:w-[326px] lg:p-0">
        <div className="rpg-hud-wood p-2">
          <BrassRivets />
          <div className="rpg-hud-parchment space-y-2 p-3">
            {/* ヘッダー：飼育カルテ・お世話 ＋ キャラ名 ＋ お気に入り星 ＋ 状態バッジ */}
            <div className="flex items-start justify-between gap-2 border-b-2 border-[#c5a15d]/80 pb-2">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1 rounded bg-[#8f1d1d]/10 px-1.5 py-0.5 text-[9px] font-black tracking-wider text-[#8f1d1d]">
                  <span>飼育カルテ・お世話</span>
                </div>
                <h2 className="mt-0.5 truncate text-base font-black leading-tight text-[#2b1607]">
                  {selectedMonster.name}
                </h2>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  aria-pressed={Boolean(selectedMonster.favorite)}
                  title={
                    selectedMonster.favorite
                      ? 'お気に入りから外す'
                      : 'お気に入りに登録'
                  }
                  onClick={() => {
                    playSfx('click', soundEnabled);
                    toggleMonsterFavorite(selectedMonster.id);
                  }}
                  className={`flex h-7 w-7 items-center justify-center rounded-lg border-2 shadow-[0_2px_0_rgba(45,24,7,0.3)] transition-colors ${
                    selectedMonster.favorite
                      ? 'border-[#78350f] bg-amber-300 text-[#78350f]'
                      : 'border-[#8c6231] bg-[#fffaf0] text-[#8c6231] hover:bg-amber-50'
                  }`}
                >
                  <Star
                    className={`h-3.5 w-3.5 ${
                      selectedMonster.favorite ? 'fill-amber-600' : ''
                    }`}
                  />
                </button>
                <span
                  className={`shrink-0 rounded-lg border-2 px-2 py-0.5 text-[10px] font-black shadow-[0_2px_0_rgba(45,24,7,0.35)] ${badge.badgeClass}`}
                >
                  {badge.label}
                </span>
              </div>
            </div>

            {/* なつき度ハート（立体発光アイコン）＆お世話ステータス */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-xl border-2 border-[#8c6231] bg-[#fffaf0]/90 px-2.5 py-1.5 shadow-[inset_0_1px_4px_rgba(122,74,24,0.14)]">
              <div className="flex items-center gap-1">
                <span className="text-[10px] font-black text-[#4b2b10]">
                  なつき度
                </span>
                <div
                  className="flex items-center gap-0.5"
                  aria-label={`なつき度 ${affectionLevel} / 5`}
                >
                  {Array.from({ length: 5 }).map((_, i) => {
                    const lit = i < affectionLevel;
                    return (
                      <Heart
                        key={i}
                        className={`h-3.5 w-3.5 ${
                          lit
                            ? 'rpg-heart-lit fill-rose-500 text-rose-700'
                            : 'fill-[#eadbc0] text-[#b89763]'
                        }`}
                      />
                    );
                  })}
                </div>
              </div>

              {selectedMonster.daysNeglected === 0 ? (
                <span className="rounded-full border border-emerald-700 bg-emerald-100 px-2 py-0.5 text-[9px] font-black text-emerald-900">
                  今日おせわ済
                </span>
              ) : (
                <span className="rounded-full border border-rose-700 bg-rose-100 px-2 py-0.5 text-[9px] font-black text-rose-800">
                  {selectedMonster.daysNeglected}日放置中
                </span>
              )}
            </div>

            {/* 冒険メモ風：飼育メモ（記憶のコツ）最大3行 */}
            <div>
              <h3 className="flex items-center gap-1.5 text-[11px] font-black text-[#3a200b]">
                <ScrollText className="h-3.5 w-3.5 text-[#8f1d1d]" />
                <span>飼育メモ（記憶のコツ）</span>
              </h3>
              <ul className="mt-1 space-y-1">
                {selectedMonster.keyPoints.slice(0, 3).map((kp, i) => (
                  <li
                    key={i}
                    className="flex items-start gap-1.5 rounded-lg border border-[#a88248] bg-[#fffaf0]/95 px-2 py-1 text-[10px] font-bold leading-snug text-[#2d1807] shadow-[0_1px_0_rgba(92,58,24,0.18)]"
                  >
                    <span className="mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border border-[#7c4d21] bg-gradient-to-b from-[#fce29a] to-[#dda235] text-[8px] font-black text-[#2d1604]">
                      {i + 1}
                    </span>
                    <span className="min-w-0 flex-1">{kp}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* ゲームコマンドボタン群：なでなでする ＋ 3問ミニ復習 */}
            <div className="space-y-1.5 border-t-2 border-[#c5a15d]/80 pt-2">
              <button
                type="button"
                onClick={handlePetMonster}
                className="rpg-cmd-btn rpg-cmd-gold flex w-full items-center justify-center gap-1.5 py-1.5 text-xs"
              >
                <Sparkles className="h-3.5 w-3.5 shrink-0" />
                <span>なでなでする</span>
              </button>

              <button
                type="button"
                onClick={openReviewModal}
                className={`rpg-cmd-btn flex w-full items-center justify-center gap-1.5 py-2 text-xs ${
                  selectedMonster.state === 'rampage' ||
                  selectedMonster.state === 'gone'
                    ? 'rpg-cmd-crimson'
                    : 'rpg-cmd-forest'
                }`}
              >
                <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                {selectedMonster.state === 'rampage'
                  ? '3問復習で暴走鎮静化 (+80 Pt)'
                  : selectedMonster.state === 'gone'
                  ? '3問テストで呼び戻す (+80 Pt)'
                  : '3問ミニ復習 (+80 Pt)'}
              </button>
            </div>
          </div>
        </div>
      </aside>

      {/* 3問ミニ復習モーダル（羊皮紙RPGデザイン） */}
      {reviewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-[2px]">
          <div className="rpg-hud-wood w-full max-w-xl p-3">
            <BrassRivets />
            <div className="rpg-hud-parchment p-6">
              <div className="flex items-center justify-between border-b-2 border-[#c5a467] pb-3">
                <div>
                  <span className="text-xs font-black text-[#8f1d1d]">
                    {selectedMonster.name} の弱点ミニ復習
                  </span>
                  <h3 className="text-lg font-black text-[#2d1807]">
                    {reviewFinished
                      ? '復習結果発表'
                      : `第 ${reviewStep + 1} 問 / ${reviewQuestions.length} 問`}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setReviewOpen(false)}
                  className="rounded-lg border-2 border-[#4a2c14] bg-[#fffaf0] p-1.5 text-[#2d1807] shadow-[0_2px_0_#2d1807] transition-transform active:translate-y-0.5"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {reviewFinished ? (
                <div className="space-y-4 py-4 text-center">
                  <CheckCircle2 className="mx-auto h-14 w-14 text-emerald-600" />
                  <p className="text-2xl font-black text-[#2d1807]">
                    {reviewCorrect} / {reviewQuestions.length} 問 正解！
                  </p>
                  {reviewCorrect >= 2 || reviewCorrect === reviewQuestions.length ? (
                    <p className="rounded-xl border-2 border-[#2d6a36] bg-emerald-100 p-3 text-sm font-black text-emerald-900">
                      お見事！{selectedMonster.name} はすっかり落ち着いて「ごきげん」になりました！（+80 単位Pt 獲得）
                    </p>
                  ) : (
                    <p className="rounded-xl border-2 border-rose-700 bg-rose-100 p-3 text-sm font-black text-rose-900">
                      惜しい！2問以上正解すると鎮静化できます。要点を見直してもう一回チャレンジ！
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => setReviewOpen(false)}
                    className="rpg-cmd-btn rpg-cmd-gold w-full py-3 text-sm"
                  >
                    牧場に戻る
                  </button>
                </div>
              ) : activeQuestion ? (
                <div className="mt-4 space-y-4">
                  <div className="rounded-xl border-2 border-[#7c4d21] bg-[#fffaf0] p-3.5 shadow-[inset_0_1px_4px_rgba(92,58,24,0.12)]">
                    <span className="text-[11px] font-black text-[#78350f]">
                      出典スライド p.{activeQuestion.pageNumber}
                    </span>
                    <p className="mt-1 text-sm font-black text-[#2d1807]">
                      {activeQuestion.prompt}
                    </p>
                  </div>

                  <div className="space-y-2">
                    {activeQuestion.choices.map((ch, idx) => {
                      const isPicked = pickedAnswer === idx;
                      const isCorrect = idx === activeQuestion.correctIndex;
                      let cls =
                        'border-[#5c3a21] bg-[#fffaf0] hover:bg-amber-100 text-[#2d1807]';
                      if (pickedAnswer !== null) {
                        if (isCorrect)
                          cls =
                            'border-[#14532d] bg-emerald-300 text-[#14532d]';
                        else if (isPicked)
                          cls = 'border-rose-900 bg-rose-500 text-white';
                        else
                          cls =
                            'border-slate-400 bg-slate-200 text-slate-500';
                      }
                      return (
                        <button
                          key={idx}
                          type="button"
                          disabled={pickedAnswer !== null}
                          onClick={() => handleAnswerReview(idx)}
                          className={`w-full rounded-xl border-2 px-4 py-2.5 text-left text-xs font-black shadow-[0_2px_0_#2d1807] transition-all active:translate-y-0.5 ${cls}`}
                        >
                          {idx + 1}. {ch}
                        </button>
                      );
                    })}
                  </div>

                  {pickedAnswer !== null && (
                    <div className="space-y-3">
                      <div className="rounded-xl border-2 border-[#7c4d21] bg-amber-100 p-3 text-xs font-bold text-[#2d1807]">
                        根拠: {activeQuestion.evidence}
                      </div>
                      <button
                        type="button"
                        onClick={handleNextReview}
                        className="rpg-cmd-btn rpg-cmd-gold w-full py-2.5 text-sm"
                      >
                        {reviewStep < reviewQuestions.length - 1
                          ? '次の問題へ →'
                          : '結果を見る →'}
                      </button>
                    </div>
                  )}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      )}
      {/* 検索・お気に入り・削除（仲間管理モーダル） */}
      {manageOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4"
          onClick={() => {
            setManageOpen(false);
            setConfirmDeleteId(null);
          }}
        >
          <div
            className="rpg-hud-wood w-full max-w-2xl p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <BrassRivets />
            <div className="rpg-hud-parchment space-y-3 p-5">
              <div className="flex items-center justify-between gap-2 border-b-2 border-[#c5a467] pb-2.5">
                <div>
                  <span className="text-[11px] font-black text-[#8f1d1d]">
                    仲間の検索・整理（全 {monsters.length} 体 / お気に入り {favoriteCount} 体）
                  </span>
                  <h2 className="flex items-center gap-1.5 text-lg font-black text-[#2d1807]">
                    <Search className="h-4 w-4 text-[#8f1d1d]" />
                    牧場の仲間管理
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setManageOpen(false);
                    setConfirmDeleteId(null);
                  }}
                  aria-label="閉じる"
                  className="rounded-lg border-2 border-[#4a2c14] bg-[#fffaf0] p-1.5 text-[#2d1807] shadow-[0_2px_0_#2d1807]"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative min-w-[200px] flex-1">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#7c4d21]" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="キャラ名・講義名・重要ワードで検索"
                    className="w-full rounded-xl border-2 border-[#7c4d21] bg-[#fffaf0] py-1.5 pl-8 pr-7 text-xs font-bold text-[#2d1807] outline-none focus:border-[#b45309]"
                  />
                  {searchQuery && (
                    <button
                      type="button"
                      onClick={() => setSearchQuery('')}
                      aria-label="検索をクリア"
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[#7c4d21] hover:text-[#2d1807]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>

                <button
                  type="button"
                  aria-pressed={favoritesOnly}
                  onClick={() => {
                    playSfx('click', soundEnabled);
                    setFavoritesOnly((prev) => !prev);
                  }}
                  className={`inline-flex items-center gap-1 rounded-xl border-2 px-3 py-1.5 text-xs font-black transition-colors ${
                    favoritesOnly
                      ? 'border-[#3a210d] bg-amber-300 text-[#2d1807]'
                      : 'border-[#7c4d21] bg-[#fffaf0] text-[#5c3a21] hover:bg-amber-50'
                  }`}
                >
                  <Star
                    className={`h-3.5 w-3.5 ${
                      favoritesOnly ? 'fill-amber-600 text-[#2d1807]' : ''
                    }`}
                  />
                  お気に入りのみ
                </button>
              </div>

              <p className="text-[11px] font-bold text-[#5c3a21]">
                3D牧場の島には「選択中＋お気に入り」を優先して最大5体まで表示されます。
              </p>

              <div className="max-h-[48vh] space-y-2 overflow-y-auto pr-1">
                {modalFilteredMonsters.length === 0 ? (
                  <p className="rounded-xl border-2 border-dashed border-[#8c6b3f] bg-[#fffaf0] p-5 text-center text-xs font-bold text-[#694322]">
                    条件に一致する仲間が見つかりません。
                  </p>
                ) : (
                  modalFilteredMonsters.map((m) => {
                    const isConfirming = confirmDeleteId === m.id;
                    const inPasture = pastureIdSet.has(m.id);
                    return (
                      <div
                        key={m.id}
                        className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[#8c6231] bg-[#fffaf0] p-2.5"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          <Image
                            src={getBossAssetUrls(m.style).chibi}
                            alt={m.name}
                            width={40}
                            height={40}
                            className="h-10 w-10 shrink-0 rounded-lg border border-[#c5a467] bg-amber-50 object-contain p-0.5"
                          />
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="truncate text-xs font-black text-[#2d1807]">
                                {m.name}
                              </span>
                              {inPasture && (
                                <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-black text-emerald-900">
                                  島に表示中
                                </span>
                              )}
                            </div>
                            <p className="truncate text-[10px] font-bold text-[#694322]">
                              {m.lectureTitle} ・ 討伐 {m.defeatCount}回
                            </p>
                          </div>
                        </div>

                        <div className="flex shrink-0 items-center gap-1.5">
                          <button
                            type="button"
                            aria-pressed={Boolean(m.favorite)}
                            onClick={() => {
                              playSfx('click', soundEnabled);
                              toggleMonsterFavorite(m.id);
                            }}
                            title={
                              m.favorite ? 'お気に入り解除' : 'お気に入り登録'
                            }
                            className={`rounded-lg border-2 p-1.5 transition-colors ${
                              m.favorite
                                ? 'border-[#78350f] bg-amber-300 text-[#78350f]'
                                : 'border-[#8c6231] bg-white text-[#8c6231] hover:bg-amber-50'
                            }`}
                          >
                            <Star
                              className={`h-3.5 w-3.5 ${
                                m.favorite ? 'fill-amber-600' : ''
                              }`}
                            />
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              handleSelectMonster(m.id);
                              setManageOpen(false);
                              setConfirmDeleteId(null);
                            }}
                            className="rpg-cmd-btn rpg-cmd-gold px-2.5 py-1 text-[11px]"
                          >
                            見る
                          </button>

                          {isConfirming ? (
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  playSfx('wrong', soundEnabled);
                                  deleteMonster(m.id);
                                  setConfirmDeleteId(null);
                                }}
                                className="rounded-lg border-2 border-rose-900 bg-rose-600 px-2 py-1 text-[10px] font-black text-white hover:bg-rose-700"
                              >
                                手放す
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="rounded-lg border-2 border-[#7c4d21] bg-white px-2 py-1 text-[10px] font-black text-[#3a210d]"
                              >
                                やめる
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => {
                                playSfx('click', soundEnabled);
                                setConfirmDeleteId(m.id);
                              }}
                              aria-label={`${m.name}を削除`}
                              title="牧場から手放す"
                              className="rounded-lg border-2 border-rose-700/70 bg-rose-50 p-1.5 text-rose-800 hover:bg-rose-100"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function RanchPage() {
  useEffect(() => {
    preloadRanchAssets();
  }, []);

  return (
    <Suspense fallback={null}>
      <RanchPageContent />
    </Suspense>
  );
}
