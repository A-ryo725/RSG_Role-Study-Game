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
  Mail,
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
import type { RanchFeedingEffect } from '@/components/three/RanchDioramaScene';
import {
  EMPTY_FOOD_INVENTORY,
  RANCH_FOODS,
  RANCH_FOOD_STORAGE_KEY,
  RANCH_FOOD_UPDATED_EVENT,
  RanchFoodDef,
  RanchFoodInventory,
  consumeRanchFood,
  loadRanchFoodInventory,
} from '@/lib/ranchFood';

interface StoredExamSchedule {
  id: string;
  subject: string;
  date: string; // YYYY-MM-DD
}

const EXAM_STORAGE_PREFIX = 'slide_raid_exams_v1_';
const PINNED_WORDS_STORAGE_KEY = 'ranch-pinned-words';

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
    feedMonster,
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

  // 吹き出しセリフ・苦手ピン留め・UI表示切替ステート
  const [dialogueIndex, setDialogueIndex] = useState(0);
  const [pinFilterOnly, setPinFilterOnly] = useState(false);
  const [pinnedWordsByMonster, setPinnedWordsByMonster] = useState<
    Record<string, string[]>
  >({});
  const pinsLoadedRef = useRef(false);
  const [demoOpen, setDemoOpen] = useState(false);
  const [isAvatarBouncing, setIsAvatarBouncing] = useState(false);
  const bounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // えさ所持数・もぐもぐ演出・特別セリフ・王冠解放トースト
  const [foodInventory, setFoodInventory] = useState<RanchFoodInventory>(() => ({
    ...EMPTY_FOOD_INVENTORY,
  }));
  const [feedingEffect, setFeedingEffect] = useState<RanchFeedingEffect | null>(
    null
  );
  const [feedSpecialDialogue, setFeedSpecialDialogue] = useState<{
    tag: string;
    text: string;
  } | null>(null);
  const [showShopHint, setShowShopHint] = useState(false);
  const [crownToast, setCrownToast] = useState<string | null>(null);
  const crownToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  useEffect(() => {
    return () => {
      if (crownToastTimerRef.current) {
        clearTimeout(crownToastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(PINNED_WORDS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as unknown;
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          const sanitized: Record<string, string[]> = {};
          for (const [k, v] of Object.entries(parsed)) {
            if (Array.isArray(v)) {
              sanitized[k] = v.filter((item): item is string => typeof item === 'string');
            }
          }
          setPinnedWordsByMonster(sanitized);
        }
      }
    } catch {
      // ignore localStorage parse error
    } finally {
      pinsLoadedRef.current = true;
    }
  }, []);

  useEffect(() => {
    if (!pinsLoadedRef.current) return;
    try {
      localStorage.setItem(
        PINNED_WORDS_STORAGE_KEY,
        JSON.stringify(pinnedWordsByMonster)
      );
    } catch {
      // ignore localStorage write error
    }
  }, [pinnedWordsByMonster]);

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
    setFeedSpecialDialogue(null);
    setShowShopHint(false);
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
          tag: '✉️ 置き手紙',
          text: '牧場から脱走して置き手紙が残されている…3D牧場の「✉️ 置き手紙」をクリックして連れ戻そう！',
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

  const currentMonsterPins = useMemo(() => {
    if (!selectedMonster) return [];
    return pinnedWordsByMonster[selectedMonster.id] ?? [];
  }, [pinnedWordsByMonster, selectedMonster]);

  const pinnedDialogueLines = useMemo(
    () => dialogueLines.filter((line) => currentMonsterPins.includes(line.text)),
    [dialogueLines, currentMonsterPins]
  );

  const pinnedCount = pinnedDialogueLines.length;
  const displayedDialogueLines = pinFilterOnly
    ? pinnedDialogueLines
    : dialogueLines;

  const activeDialogue =
    displayedDialogueLines.length > 0
      ? displayedDialogueLines[dialogueIndex % displayedDialogueLines.length]
      : null;

  const isActiveDialoguePinned =
    activeDialogue !== null && currentMonsterPins.includes(activeDialogue.text);

  const selectedMonsterIdRef = useRef(selectedMonster?.id);
  selectedMonsterIdRef.current = selectedMonster?.id;
  const dialogueLinesLenRef = useRef(displayedDialogueLines.length);
  dialogueLinesLenRef.current = displayedDialogueLines.length;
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
    if (feedSpecialDialogue) {
      setFeedSpecialDialogue(null);
      playSfx('stamp', soundEnabled);
      return;
    }
    if (displayedDialogueLines.length <= 1) {
      playSfx('click', soundEnabled);
      return;
    }
    setDialogueIndex((prev) => (prev + 1) % displayedDialogueLines.length);
    playSfx('stamp', soundEnabled);
  };

  const handleFeedMonster = (food: RanchFoodDef) => {
    if (!selectedMonster || selectedMonster.state === 'gone') return;
    const { ok, inventory } = consumeRanchFood(food.id);
    setFoodInventory(inventory);
    if (!ok) {
      playSfx('wrong', soundEnabled);
      setShowShopHint(true);
      return;
    }

    setShowShopHint(false);
    const { reachedMax } = feedMonster(selectedMonster.id, food.boostLevel);
    playSfx('heal', soundEnabled);
    triggerAvatarBounce();

    setFeedingEffect({
      monsterId: selectedMonster.id,
      foodType: food.id,
      timestamp: Date.now(),
    });

    const kp =
      selectedMonster.keyPoints[0] ||
      selectedMonster.weakQuestions[0]?.evidence ||
      `${selectedMonster.lectureTitle}の基本要点`;

    const specialText =
      food.id === 'pancake'
        ? `もぐもぐ…🍰 ごほうびパンケーキ最高だ！お礼にとっておきの試験対策を教えるね：『${kp}』！`
        : food.id === 'honey'
        ? `もぐもぐ…🍯 ひらめきハチミツあま〜い！とっておきの試験対策を伝授するよ：『${kp}』！`
        : `もぐもぐ…🍎 知識のリンゴおいしい！元気が出たよ！大事なポイント『${kp}』もバッチリ思い出せた！`;

    setFeedSpecialDialogue({
      tag: `${food.emoji} もぐもぐ特別セリフ`,
      text: specialText,
    });

    if (reachedMax) {
      setCrownToast(
        `👑 なつき度MAX！『${selectedMonster.name}』に黄金の王冠が解放された！`
      );
      if (crownToastTimerRef.current) {
        clearTimeout(crownToastTimerRef.current);
      }
      crownToastTimerRef.current = setTimeout(() => {
        setCrownToast(null);
      }, 4500);
    }
  };

  const handleTogglePin = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    if (!selectedMonster || !activeDialogue) return;
    const monsterId = selectedMonster.id;
    const wordText = activeDialogue.text;
    setPinnedWordsByMonster((prev) => {
      const current = prev[monsterId] ?? [];
      const exists = current.includes(wordText);
      const nextList = exists
        ? current.filter((w) => w !== wordText)
        : [...current, wordText];
      return { ...prev, [monsterId]: nextList };
    });
    playSfx('click', soundEnabled);
  };

  const handleTogglePinFilter = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    setPinFilterOnly((prev) => !prev);
    setDialogueIndex(0);
    playSfx('click', soundEnabled);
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
  // 左の一覧は島にいる（最大5体の）モンスターだけを出す。並びは元の一覧順のまま（選んでも順番が跳ねないように）
  const sidebarMonsters = useMemo(
    () => monsters.filter((m) => pastureIdSet.has(m.id)),
    [monsters, pastureIdSet]
  );
  const modalFilteredMonsters = useMemo(
    () => filterRanchMonsters(monsters, { query: searchQuery, favoritesOnly }),
    [monsters, searchQuery, favoritesOnly]
  );

  // 脱走ボス：置き手紙 → 奪還ミニバトル（全2問）用ステート
  const [escapeModalPhase, setEscapeModalPhase] = useState<
    'closed' | 'letter' | 'battle'
  >('closed');
  const [escapeBattleStep, setEscapeBattleStep] = useState(0);
  const [escapeBattleHits, setEscapeBattleHits] = useState(0);
  const [escapePickedAnswer, setEscapePickedAnswer] = useState<number | null>(
    null
  );
  const [escapeBattleOutcome, setEscapeBattleOutcome] = useState<
    'playing' | 'won' | 'lost'
  >('playing');
  const [escapeBossHitAnim, setEscapeBossHitAnim] = useState(false);
  const escapeHitTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (escapeHitTimerRef.current) {
        clearTimeout(escapeHitTimerRef.current);
      }
    };
  }, []);

  const escapeBattleQuestions = useMemo(
    () => (selectedMonster?.weakQuestions || []).slice(0, 2),
    [selectedMonster]
  );
  const activeEscapeQuestion = escapeBattleQuestions[escapeBattleStep];
  const escapeTotalQuestions = Math.max(1, escapeBattleQuestions.length);
  const escapeBossHpPercent =
    escapeBattleOutcome === 'won'
      ? 0
      : Math.max(
          0,
          Math.round(
            ((escapeTotalQuestions - escapeBattleHits) / escapeTotalQuestions) *
              100
          )
        );

  const openEscapeLetterModal = useCallback((monsterId?: string) => {
    if (monsterId) {
      setSelectedId(monsterId);
      setDialogueIndex(0);
    }
    playSfx('click', soundEnabledRef.current);
    setEscapeModalPhase('letter');
  }, []);

  const startEscapeBattle = () => {
    playSfx('click', soundEnabled);
    setEscapeBattleStep(0);
    setEscapeBattleHits(0);
    setEscapePickedAnswer(null);
    setEscapeBattleOutcome('playing');
    setEscapeBossHitAnim(false);
    setEscapeModalPhase('battle');
  };

  const handleAnswerEscapeBattle = (choiceIdx: number) => {
    if (
      escapePickedAnswer !== null ||
      !activeEscapeQuestion ||
      escapeBattleOutcome !== 'playing'
    ) {
      return;
    }
    setEscapePickedAnswer(choiceIdx);
    const ok = choiceIdx === activeEscapeQuestion.correctIndex;
    if (ok) {
      setEscapeBattleHits((h) => h + 1);
      playSfx('correct', soundEnabled);
      setEscapeBossHitAnim(false);
      if (escapeHitTimerRef.current) {
        clearTimeout(escapeHitTimerRef.current);
      }
      requestAnimationFrame(() => {
        setEscapeBossHitAnim(true);
        escapeHitTimerRef.current = setTimeout(() => {
          setEscapeBossHitAnim(false);
        }, 480);
      });
    } else {
      playSfx('wrong', soundEnabled);
    }
  };

  const handleNextEscapeBattle = () => {
    if (escapeBattleStep < escapeBattleQuestions.length - 1) {
      setEscapeBattleStep((s) => s + 1);
      setEscapePickedAnswer(null);
    } else {
      const won =
        escapeBattleQuestions.length > 0 &&
        escapeBattleHits >= escapeBattleQuestions.length;
      if (won && selectedMonster) {
        setEscapeBattleOutcome('won');
        reviewMonsterSuccess(selectedMonster.id, 80);
        playSfx('heal', soundEnabled);
      } else {
        setEscapeBattleOutcome('lost');
        playSfx('wrong', soundEnabled);
      }
    }
  };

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
    <div className="flat-ui relative flex min-h-screen flex-col overflow-hidden bg-gradient-to-b from-sky-400 via-sky-200 to-emerald-100 lg:h-screen lg:overflow-hidden">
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
          onOpenEscapeLetter={openEscapeLetterModal}
          feedingEffect={feedingEffect}
        />
      </div>

      {/* ======================================================= */}
      {/* HUD 1：左上 パーティ・ポートレートHUD（縦並びキャラ切替・検索・お気に入り） */}
      {/* ======================================================= */}
      <aside className="pointer-events-none absolute left-3 top-16 z-20 flex flex-col gap-1.5">
        <div className="pointer-events-auto inline-flex items-center justify-center gap-1 self-start rounded-full border-2 border-[#d9ab50] bg-[#F6E6CC] px-2.5 py-0.5 text-[9px] font-black tracking-[0.16em] text-[#5c3314]">
          <span>仲間</span>
          <span className="text-[#8f1d1d]">{monsters.length}</span>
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
                : 'border-[#8a6533] bg-[#F6E6CC] text-[#2d1807] hover:bg-[#ecd6b0]'
            }`}
          >
            <Star
              className={`h-3 w-3 shrink-0 ${
                favoritesOnly ? 'fill-amber-600 text-[#2d1807]' : 'text-[#a16207]'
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
            className="flex items-center justify-center gap-1 rounded-lg border-2 border-[#8a6533] bg-[#F6E6CC] px-1.5 py-1 text-[9px] font-black text-[#2d1807] hover:bg-[#ecd6b0]"
          >
            <Search className="h-3 w-3 shrink-0 text-[#a16207]" />
            <span className="truncate">検索・管理</span>
          </button>
        </div>

        {/* スクロールバーは出さない（ホイール・スワイプでは動かせる）。PCは画面の高さいっぱいまで伸ばし、5体ならスクロールなしで見える。左の選択ポインタが切れないよう左に余白を取り、その分だけ左へずらす */}
        <div className="scrollbar-hidden -ml-3 flex max-h-[44vh] lg:max-h-[calc(100vh-10rem)] flex-col gap-2 overflow-y-auto overflow-x-hidden pl-3 pr-1 pt-1">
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

        {/* 👑 なつき度MAX 黄金の王冠解放 祝福トースト */}
        {crownToast && (
          <div
            role="status"
            className="pointer-events-auto animate-bounce rounded-xl border-2 border-[#fff3b8] bg-gradient-to-r from-[#b37517] via-[#eab308] to-[#b37517] px-4 py-1.5 text-center text-xs font-black text-[#2d1604] shadow-[0_4px_0_#3a210d,0_0_18px_rgba(250,204,21,0.85)]"
          >
            {crownToast}
          </div>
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
          {/* 王道RPGメッセージウィンドウ（タップで重要ワード切替＋ちびキャラ跳ね＋★苦手ピン留め） */}
          {(activeDialogue || pinFilterOnly) && (
            <div
              role="button"
              tabIndex={0}
              onClick={handleAdvanceDialogue}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  handleAdvanceDialogue();
                }
              }}
              className="pointer-events-auto rpg-hud-wood group relative w-full cursor-pointer p-1.5 text-left transition-transform duration-100 hover:-translate-y-0.5 active:translate-y-0.5"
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

                  {/* 右：ネームプレート＋フィルター＋ピン留め＋セリフ本文 */}
                  <div className="min-w-0 flex-1 pr-3">
                    <div className="flex flex-wrap items-center justify-between gap-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="inline-flex items-center gap-1 rounded-md border border-[#d4a64a] bg-gradient-to-b from-[#5a3519] to-[#341c0b] px-2 py-0.5 text-[11px] font-black text-amber-100 shadow-[0_1px_0_#1e0f05]">
                          {selectedMonster.name}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-black ${
                            feedSpecialDialogue
                              ? 'border-amber-600 bg-gradient-to-r from-amber-300 to-yellow-200 text-[#3a1f05]'
                              : selectedMonster.state === 'rampage'
                              ? 'border-rose-800 bg-rose-600 text-white'
                              : selectedMonster.state === 'gone'
                              ? 'border-slate-600 bg-slate-700 text-slate-100'
                              : 'border-[#9e6f2d] bg-amber-200/90 text-[#351c08]'
                          }`}
                        >
                          {feedSpecialDialogue
                            ? feedSpecialDialogue.tag
                            : activeDialogue
                            ? activeDialogue.tag
                            : '★ 苦手のみ'}
                        </span>

                        {/* ★苦手のみ表示フィルターボタン */}
                        <button
                          type="button"
                          onClick={handleTogglePinFilter}
                          aria-pressed={pinFilterOnly}
                          title="★を付けた苦手ワードだけを表示"
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-black transition-all active:translate-y-0.5 ${
                            pinFilterOnly
                              ? 'border-[#7c4d21] bg-gradient-to-b from-[#fde078] to-[#e0a22e] text-[#2d1604] shadow-[0_1px_0_#4a2c14]'
                              : 'border-[#b99658]/80 bg-[#fffaf0]/90 text-[#593518] hover:bg-amber-100'
                          }`}
                        >
                          <span>{pinFilterOnly ? '★' : '☆'}</span>
                          <span>苦手のみ({pinnedCount}件)</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-1.5">
                        <span className="rounded-md border border-[#b99658]/60 bg-[#4a2c14]/10 px-1.5 py-0.5 text-[10px] font-black text-[#593518]">
                          {displayedDialogueLines.length > 0
                            ? `${(dialogueIndex % displayedDialogueLines.length) + 1} / ${displayedDialogueLines.length}`
                            : '0 / 0'}
                        </span>

                        {/* ★（苦手ピン留め）トグルボタン */}
                        {activeDialogue && (
                          <button
                            type="button"
                            onClick={handleTogglePin}
                            aria-pressed={isActiveDialoguePinned}
                            aria-label={
                              isActiveDialoguePinned
                                ? '苦手ピン留めを解除'
                                : '苦手ワードとしてピン留め'
                            }
                            title={
                              isActiveDialoguePinned
                                ? '★ピン留め済み（クリックで解除）'
                                : '☆苦手ワードにピン留め'
                            }
                            className={`inline-flex h-6 w-6 items-center justify-center rounded-md border transition-all active:translate-y-0.5 ${
                              isActiveDialoguePinned
                                ? 'border-[#8f5614] bg-gradient-to-b from-[#ffe484] to-[#e5a429] text-[#592b04] shadow-[0_1px_0_#4a2c14]'
                                : 'border-[#b99658]/80 bg-[#fffaf0]/90 text-[#8c6838] hover:border-[#8f5614] hover:bg-amber-100'
                            }`}
                          >
                            <Star
                              className={`h-3.5 w-3.5 ${
                                isActiveDialoguePinned
                                  ? 'fill-amber-600 text-amber-800'
                                  : 'text-[#8c6838]'
                              }`}
                            />
                          </button>
                        )}
                      </div>
                    </div>

                    {feedSpecialDialogue ? (
                      <p className="mt-1.5 text-xs font-black leading-snug text-[#7c2d12] sm:text-[13px]">
                        「{feedSpecialDialogue.text}」
                      </p>
                    ) : activeDialogue ? (
                      <p className="mt-1.5 text-xs font-black leading-snug sm:text-[13px]">
                        「{activeDialogue.text}」
                      </p>
                    ) : (
                      <p className="mt-1.5 text-xs font-bold leading-snug text-[#78350f]">
                        まだ★が付いたワードがありません。「苦手のみ」をOFFにして、覚えにくいワードの☆を押してください。
                      </p>
                    )}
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
            </div>
          )}
        </div>
      </div>

      {/* ======================================================= */}
      {/* HUD 3：右下 ステータス＆コマンドHUD（飼育カルテ・お世話） */}
      {/* ======================================================= */}
      <aside className="relative z-20 mx-auto w-[340px] max-w-[calc(100vw-1rem)] pb-3 sm:w-[360px] lg:pointer-events-auto lg:absolute lg:bottom-3 lg:right-3 lg:mx-0 lg:w-[350px] xl:w-[370px] lg:p-0">
        <div className="rpg-hud-wood p-2">
          <BrassRivets />
          <div className="rpg-hud-parchment space-y-2 p-3">
            {/* ヘッダー：飼育カルテ・お世話 ＋ キャラ名 ＋ お気に入り星 ＋ 状態バッジ */}
            <div className="flex items-start justify-between gap-2 border-b-2 border-[#c5a15d]/80 pb-2">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1 rounded bg-[#8f1d1d]/10 px-1.5 py-0.5 text-[9px] font-black tracking-wider text-[#8f1d1d]">
                  <span>飼育カルテ・お世話</span>
                </div>
                <h2 className="mt-0.5 flex items-center gap-1 truncate text-base font-black leading-tight text-[#2b1607]">
                  <span className="truncate">{selectedMonster.name}</span>
                  {selectedMonster.leitnerBox >= 5 && (
                    <span title="なつき度MAX・黄金の王冠解放済み" className="shrink-0 text-sm">
                      👑
                    </span>
                  )}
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

            {/* ゲームコマンドボタン群：えさをあげる ＋ なでなでする ＋ 3問ミニ復習 */}
            <div className="space-y-1.5 border-t-2 border-[#c5a15d]/80 pt-2">
              {selectedMonster.state !== 'gone' && (
                <div className="rounded-xl border border-[#b48942] bg-[#fffaf0]/90 p-1.5">
                  <div className="mb-1 flex items-center justify-between text-[10px] font-black text-[#4b2b10]">
                    <span>🍎 えさをあげる</span>
                    <Link
                      href="/?modal=shop"
                      onClick={() => playSfx('click', soundEnabled)}
                      className="text-[9px] font-black text-[#8f1d1d] underline decoration-[#c5a467] hover:text-rose-700"
                    >
                      交換所へ →
                    </Link>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {RANCH_FOODS.map((food) => {
                      const count = foodInventory[food.id] ?? 0;
                      return (
                        <button
                          key={food.id}
                          type="button"
                          onClick={() => handleFeedMonster(food)}
                          title={`${food.name}（${food.shortEffect}）`}
                          className={`flex items-center justify-center gap-1 rounded-lg border-2 py-1 text-[11px] font-black transition-all active:translate-y-0.5 ${
                            count > 0
                              ? 'border-[#8c5a1b] bg-gradient-to-b from-[#fff7d6] to-[#f6d379] text-[#2d1604] shadow-[0_2px_0_#4a2c14] hover:brightness-105'
                              : 'border-[#c5a467]/70 bg-[#f3ead6] text-[#8c7353] opacity-75 hover:opacity-100'
                          }`}
                        >
                          <Image
                            src={food.image}
                            alt={food.name}
                            width={28}
                            height={28}
                            className="h-7 w-7 shrink-0 object-contain drop-shadow-[0_1px_1px_rgba(45,24,7,0.3)]"
                          />
                          <span>×{count}</span>
                        </button>
                      );
                    })}
                  </div>
                  {(showShopHint ||
                    (foodInventory.apple === 0 &&
                      foodInventory.honey === 0 &&
                      foodInventory.pancake === 0)) && (
                    <Link
                      href="/?modal=shop"
                      onClick={() => playSfx('click', soundEnabled)}
                      className="mt-1 block rounded bg-amber-100 px-1.5 py-0.5 text-center text-[9px] font-black text-[#8f1d1d] hover:bg-amber-200"
                    >
                      ホームの交換所で単位Ptと交換しよう！ →
                    </Link>
                  )}
                </div>
              )}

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
                onClick={
                  selectedMonster.state === 'gone'
                    ? () => openEscapeLetterModal(selectedMonster.id)
                    : openReviewModal
                }
                className={`rpg-cmd-btn flex w-full items-center justify-center gap-1.5 py-2 text-xs ${
                  selectedMonster.state === 'rampage' ||
                  selectedMonster.state === 'gone'
                    ? 'rpg-cmd-crimson'
                    : 'rpg-cmd-forest'
                }`}
              >
                {selectedMonster.state === 'gone' ? (
                  <>
                    <Mail className="h-3.5 w-3.5 shrink-0" />
                    <span>✉️ 置き手紙を見て奪還バトルへ（全2問）</span>
                  </>
                ) : (
                  <>
                    <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                    {selectedMonster.state === 'rampage'
                      ? '3問復習で暴走鎮静化 (+80 Pt)'
                      : '3問ミニ復習 (+80 Pt)'}
                  </>
                )}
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

      {/* ステップA：脱走モンスターからの「✉️ 置き手紙」モーダル */}
      {escapeModalPhase === 'letter' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-[2px]">
          <div className="rpg-hud-wood w-full max-w-lg p-3">
            <BrassRivets />
            <div className="rpg-hud-parchment space-y-4 p-6">
              <div className="flex items-center justify-between border-b-2 border-[#c5a467] pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-[#f0c96d] bg-gradient-to-b from-rose-600 to-rose-800 text-lg text-amber-100 shadow-[0_2px_0_#380b0b]">
                    ✉️
                  </span>
                  <div>
                    <span className="text-[10px] font-black tracking-wider text-rose-700">
                      牧場の跡地に残された手紙
                    </span>
                    <h3 className="text-lg font-black text-[#2d1807]">
                      ✉️ {selectedMonster.name} からの置き手紙
                    </h3>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEscapeModalPhase('closed')}
                  className="rounded-lg border-2 border-[#4a2c14] bg-[#fffaf0] p-1.5 text-[#2d1807] shadow-[0_2px_0_#2d1807] transition-transform active:translate-y-0.5"
                  aria-label="置き手紙を閉じる"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="relative rounded-xl border-2 border-[#b48942] bg-[#fffdf5] p-5 shadow-[inset_0_2px_8px_rgba(122,74,24,0.14)]">
                <p className="text-sm font-bold leading-relaxed text-[#2d1807]">
                  ご主人へ。
                  <br />
                  7日も会いに来てくれないなんて…もう『
                  <span className="font-black text-rose-700">
                    {selectedMonster.keyPoints[0] || selectedMonster.lectureTitle}
                  </span>
                  』のことも忘れちゃったんでしょ？
                  <br />
                  記憶の彼方で待ってるから、本気で連れ戻しに来て！
                </p>
                <p className="mt-3 text-right text-xs font-black text-[#7c4d21]">
                  ── {selectedMonster.name}
                </p>
              </div>

              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={startEscapeBattle}
                  className="rpg-btn-crimson flex w-full items-center justify-center gap-2 py-3 text-sm font-black"
                >
                  <Swords className="h-4 w-4 text-amber-200" />
                  <span>
                    ⚔️ 追いかけてバトルで連れ戻す！（全{escapeTotalQuestions}問）
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => setEscapeModalPhase('closed')}
                  className="w-full rounded-xl border-2 border-[#8c6231] bg-[#f5e5bd] py-2 text-xs font-black text-[#4a2c14] transition-colors hover:bg-[#ecd399]"
                >
                  あとで追いかけに行く
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {/* ステップB：脱走ボス奪還ミニバトルモーダル（全2問勝負） */}
      {escapeModalPhase === 'battle' && (() => {
        const assets = getBossAssetUrls(selectedMonster.style);
        return (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-3 backdrop-blur-[2px]">
            <div className="rpg-hud-wood w-full max-w-2xl p-2.5">
              <BrassRivets />
              <div className="overflow-hidden rounded-[12px] border-2 border-[#4a2c14] bg-[#fbf1d8]">
                {/* 上部：ダンジョン背景＆ボスHP＆ボス／ゆるキャラ表示ステージ */}
                <div className="relative h-52 w-full overflow-hidden border-b-2 border-[#4a2c14] bg-slate-950 sm:h-56">
                  <Image
                    src={assets.bgDungeon}
                    alt=""
                    fill
                    sizes="(max-width: 768px) 100vw, 672px"
                    className="pointer-events-none select-none object-cover opacity-80"
                  />
                  <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/75 via-slate-950/25 to-slate-950/80" />

                  {/* ヒット時の赤いフラッシュオーバーレイ */}
                  {escapeBossHitAnim && (
                    <div className="pointer-events-none absolute inset-0 bg-rose-600/35 transition-opacity" />
                  )}

                  {/* バトルヘッダー＆閉じるボタン */}
                  <div className="relative z-10 flex items-center justify-between gap-2 px-4 pt-2.5">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-[#f0c96d] bg-[#2a170a]/90 px-3 py-0.5 text-[11px] font-black text-amber-100 shadow">
                      {escapeBattleOutcome === 'won'
                        ? `✨ 浄化成功！${selectedMonster.name}を取り戻した！`
                        : `⚔️ 記憶の彼方で野生化した ${selectedMonster.name} があらわれた！`}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEscapeModalPhase('closed')}
                      className="rounded-lg border-2 border-[#f0c96d] bg-[#2a170a]/90 p-1 text-amber-100 hover:bg-[#4a2c14]"
                      aria-label="奪還バトルを閉じる"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  {/* ボスHPゲージ（100% → 50% → 0%） */}
                  <div className="relative z-10 mx-auto mt-2 max-w-md px-4">
                    <div className="flex items-center justify-between text-[11px] font-black text-amber-100 drop-shadow">
                      <span>BOSS HP</span>
                      <span>{escapeBossHpPercent}%</span>
                    </div>
                    <div className="mt-0.5 h-3 w-full overflow-hidden rounded-full border-2 border-[#f0c96d] bg-slate-950/90 shadow-inner">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-rose-600 via-red-500 to-amber-400 transition-all duration-300"
                        style={{ width: `${escapeBossHpPercent}%` }}
                      />
                    </div>
                  </div>

                  {/* 中央：怖いボス姿 ⇄ 勝利時は可愛いゆるキャラ姿 */}
                  <div className="relative z-10 flex h-32 items-center justify-center sm:h-36">
                    {escapeBattleOutcome === 'won' ? (
                      <div className="relative flex items-center justify-center">
                        <div className="rpg-magic-ring absolute h-28 w-28" />
                        <Image
                          src={assets.chibi}
                          alt={selectedMonster.name}
                          width={120}
                          height={120}
                          className="animate-ranch-happy relative z-10 h-28 w-28 object-contain drop-shadow-[0_6px_14px_rgba(250,204,21,0.75)]"
                        />
                      </div>
                    ) : (
                      <div className="relative flex items-center justify-center">
                        <Image
                          src={assets.boss}
                          alt={selectedMonster.name}
                          width={150}
                          height={150}
                          className={`h-32 w-32 object-contain transition-all duration-150 sm:h-36 sm:w-36 ${
                            escapeBossHitAnim
                              ? 'animate-shake-hit scale-105 brightness-125 drop-shadow-[0_0_24px_rgba(239,68,68,1)]'
                              : 'drop-shadow-[0_8px_16px_rgba(0,0,0,0.75)]'
                          }`}
                        />
                        {escapeBossHitAnim && (
                          <span className="absolute -right-6 top-2 rounded-full border-2 border-amber-200 bg-rose-600 px-2.5 py-0.5 text-xs font-black text-white shadow-lg">
                            HIT! -{Math.round(100 / escapeTotalQuestions)}%
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* 下部：クイズ回答エリアまたは勝敗リザルト */}
                <div className="rpg-hud-parchment rounded-none border-0 p-4">
                  {escapeBattleOutcome === 'won' ? (
                    <div className="space-y-3 text-center">
                      <p className="rounded-xl border-2 border-[#2d6a36] bg-emerald-100 p-3 text-sm font-black text-emerald-900">
                        ✨ 浄化成功！『{selectedMonster.name}』が牧場に帰ってきた！（+80 単位Pt）
                      </p>
                      <button
                        type="button"
                        onClick={() => setEscapeModalPhase('closed')}
                        className="rpg-cmd-btn rpg-cmd-gold w-full py-2.5 text-sm"
                      >
                        牧場に戻る
                      </button>
                    </div>
                  ) : escapeBattleOutcome === 'lost' ? (
                    <div className="space-y-3 text-center">
                      <p className="rounded-xl border-2 border-rose-700 bg-rose-100 p-3 text-sm font-black text-rose-900">
                        逃げられてしまった…！要点を見直してもう一度挑もう
                      </p>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                        <button
                          type="button"
                          onClick={startEscapeBattle}
                          className="rpg-btn-crimson flex w-full items-center justify-center gap-1.5 py-2.5 text-xs font-black"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>🔄 もう一度バトルする</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setEscapeModalPhase('closed')}
                          className="rpg-cmd-btn rpg-cmd-gold w-full py-2.5 text-xs"
                        >
                          牧場に戻る
                        </button>
                      </div>
                    </div>
                  ) : activeEscapeQuestion ? (
                    <div className="space-y-2.5">
                      <div className="rounded-xl border-2 border-[#7c4d21] bg-[#fffaf0] px-3.5 py-2.5 shadow-[inset_0_1px_4px_rgba(92,58,24,0.12)]">
                        <div className="flex items-center justify-between text-[11px] font-black text-[#78350f]">
                          <span>
                            第 {escapeBattleStep + 1} 問 / {escapeBattleQuestions.length} 問（全問正解で奪還！）
                          </span>
                          <span>出典スライド p.{activeEscapeQuestion.pageNumber}</span>
                        </div>
                        <p className="mt-1 text-xs font-black text-[#2d1807] sm:text-sm">
                          {activeEscapeQuestion.prompt}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                        {activeEscapeQuestion.choices.map((ch, idx) => {
                          const isPicked = escapePickedAnswer === idx;
                          const isCorrect =
                            idx === activeEscapeQuestion.correctIndex;
                          let cls =
                            'border-[#5c3a21] bg-[#fffaf0] hover:bg-amber-100 text-[#2d1807]';
                          if (escapePickedAnswer !== null) {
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
                              disabled={escapePickedAnswer !== null}
                              onClick={() => handleAnswerEscapeBattle(idx)}
                              className={`w-full rounded-xl border-2 px-3 py-2 text-left text-xs font-black shadow-[0_2px_0_#2d1807] transition-all active:translate-y-0.5 ${cls}`}
                            >
                              {idx + 1}. {ch}
                            </button>
                          );
                        })}
                      </div>

                      {escapePickedAnswer !== null && (
                        <div className="space-y-2">
                          <div
                            className={`rounded-xl border-2 p-2.5 text-xs font-bold ${
                              escapePickedAnswer ===
                              activeEscapeQuestion.correctIndex
                                ? 'border-emerald-700 bg-emerald-100 text-emerald-950'
                                : 'border-rose-700 bg-rose-100 text-rose-950'
                            }`}
                          >
                            <span className="font-black">
                              {escapePickedAnswer ===
                              activeEscapeQuestion.correctIndex
                                ? '⚔️ 攻撃ヒット！ボスにダメージを与えた！ '
                                : '💥 ミス！ダメージを与えられなかった… '}
                            </span>
                            根拠: {activeEscapeQuestion.evidence}
                          </div>
                          <button
                            type="button"
                            onClick={handleNextEscapeBattle}
                            className="rpg-cmd-btn rpg-cmd-gold w-full py-2 text-sm"
                          >
                            {escapeBattleStep < escapeBattleQuestions.length - 1
                              ? '次の問題へ →'
                              : '決着を見る →'}
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="space-y-3 text-center">
                      <p className="text-xs font-bold text-[#5c3a21]">
                        復習問題が見つかりませんでした。そのまま牧場へ呼び戻せます。
                      </p>
                      <button
                        type="button"
                        onClick={() => {
                          setEscapeBattleOutcome('won');
                          reviewMonsterSuccess(selectedMonster.id, 80);
                          playSfx('heal', soundEnabled);
                        }}
                        className="rpg-cmd-btn rpg-cmd-gold w-full py-2.5 text-sm"
                      >
                        牧場へ呼び戻す
                      </button>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}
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
