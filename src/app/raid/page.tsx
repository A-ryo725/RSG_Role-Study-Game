'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  FileUp,
  Flame,
  FolderOpen,
  Image as ImageIcon,
  KeyRound,
  ShieldAlert,
  Sparkles,
  Swords,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { DIFFICULTY_META } from '@/data/mockData';
import { deriveLectureTitleFromFileNames } from '@/lib/battle/enemyRoster';
import { useAppStore } from '@/lib/appStore';
import { playSfx, preloadBattleSfx } from '@/lib/sound';
import { AnswerFormat, Difficulty } from '@/types';
import { BATTLE_PLANS, planSoloFastStartBatches } from '@/lib/battle/progress';
import {
  notifySoloRefillProgress,
  registerSoloRefill,
} from '@/lib/battle/soloRefillRegistry';
import {
  QuizGenerationError,
  startProgressiveQuizGeneration,
} from '@/lib/quizBatchGeneration';
import {
  ONLINE_BATCH_RETRYABLE_STATUSES,
  QUIZ_BATCH_MAX_RETRIES,
  QUIZ_BATCH_RETRY_DEFAULT_MS,
} from '@/lib/quizValidation';

import { getFirebaseClient, isFirebaseConfigured } from '@/lib/firebase/client';
import { getSessionIdToken, resetDemoSession } from '@/lib/firebase/auth';
import { createOnlineRoom, generateOnlineBatch, RoomRequestError } from '@/lib/firebase/rooms';
import { ROOM_LIFETIME_MS } from '@/lib/roomContracts';
import { parseRoomInvite } from '@/lib/roomInvite';
import { OnlineRoomPanel } from '@/components/OnlineRoomPanel';

const MAX_FILE_BYTES = 25 * 1024 * 1024; // 1ファイルあたり 25MB
const MAX_FILES_COUNT = 10; // 最大 10 ファイル
const ACCEPTED_EXTENSIONS = ['.pdf', '.pptx', '.png'];

interface AttachedMaterial {
  id: string;
  file: File;
  name: string;
  sizeBytes: number;
  pageCount: number;
  needsVision: boolean;
  extractedText: string;
  extractedChars: number;
}

function formatBytesLabel(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const kb = Math.round(bytes / 1024);
  if (kb < 1024) return `${kb} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function joinMaterialTexts(items: AttachedMaterial[]): string {
  return items
    .map((item) => item.extractedText.trim())
    .filter(Boolean)
    .join('\n\n');
}

function buildSetupFingerprint(params: {
  lectureTitle: string;
  materialText: string;
  attachedMaterials: AttachedMaterial[];
  difficulty: Difficulty;
  format: AnswerFormat;
  timeLimitSec: number;
}): string {
  const filesKey = params.attachedMaterials
    .map((m) => `${m.name}:${m.sizeBytes}:${m.file.lastModified}:${m.needsVision ? 'v' : 't'}`)
    .join('|');
  return JSON.stringify([
    params.lectureTitle,
    params.difficulty,
    params.format,
    params.timeLimitSec,
    params.materialText.length,
    params.materialText,
    filesKey,
  ]);
}

async function materialToken() {
  if (!isFirebaseConfigured) {
    throw new QuizGenerationError('資料の処理にはFirebaseの設定が必要です。');
  }
  try {
    return await getSessionIdToken(getFirebaseClient().auth);
  } catch {
    throw new QuizGenerationError('資料の処理にはログインが必要です。ゲストでも利用できます。');
  }
}

export default function RaidCreatePage() {
  const {
    profile,
    firebaseEnabled,
    soundEnabled,
    createRoomFromRaidSetup,
    appendRoomQuestions,
    updateRoomExtras,
  } = useAppStore();
  const router = useRouter();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [activeRoom, setActiveRoom] = useState<{ roomId: string; inviteToken?: string } | null>(null);
  const [lastCreatedRoom, setLastCreatedRoom] = useState<{
    roomId: string;
    inviteToken: string;
    fingerprint: string;
    createdAtMs: number;
  } | null>(null);
  const generationSource = useRef<{ roomId: string; form: FormData } | null>(null);
  const generationRunning = useRef(false);
  const [generationError, setGenerationError] = useState('');
  const [fillingQuestions, setFillingQuestions] = useState(false);

  async function fillOnlineQuestions() {
    const source = generationSource.current;
    if (!source || generationRunning.current) return;
    generationRunning.current = true;
    setFillingQuestions(true); setGenerationError('');
    try {
      for (let batch = 0; batch < 4; batch++) {
        let complete = false;
        for (let retry = 0; ; retry++) {
          try {
            complete = (await generateOnlineBatch(source.roomId, source.form)).complete;
            break;
          } catch (error) {
            if (error instanceof RoomRequestError && error.status === 410) return;
            if (
              retry >= QUIZ_BATCH_MAX_RETRIES ||
              (error instanceof RoomRequestError &&
                !ONLINE_BATCH_RETRYABLE_STATUSES.includes(error.status))
            ) {
              throw error;
            }
            await new Promise(resolve => setTimeout(resolve, QUIZ_BATCH_RETRY_DEFAULT_MS));
          }
        }
        if (complete) { generationSource.current = null; return; }
      }
      throw new Error('追加生成が完了しませんでした。再試行してください。');
    } catch (error) {
      setGenerationError(error instanceof Error ? error.message : '追加生成に失敗しました。');
    } finally { generationRunning.current = false; setFillingQuestions(false); }
  }
  const [tab, setTab] = useState<'create' | 'join'>('create');
  const [dragging, setDragging] = useState(false);
  const [attachedMaterials, setAttachedMaterials] = useState<AttachedMaterial[]>([]);
  const [materialText, setMaterialText] = useState<string>('');
  const [showNoteEditor, setShowNoteEditor] = useState(false);
  const [showAdvancedSettings, setShowAdvancedSettings] = useState(false);
  const [materialsModalOpen, setMaterialsModalOpen] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [isSummarizing, setIsSummarizing] = useState(false);
  const [summarizedInfo, setSummarizedInfo] = useState<{ model: string; bytes: number } | null>(
    null
  );
  const [detectedLectureTitle, setDetectedLectureTitle] = useState<string>('');
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [format, setFormat] = useState<AnswerFormat>('4choice');
  const [timeLimitSec, setTimeLimitSec] = useState<10 | 15 | 20>(15);
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationNotice, setGenerationNotice] = useState<{
    source: 'gemini' | 'error' | 'info';
    message: string;
  } | null>(null);
  const [joinCode, setJoinCode] = useState<string>('');
  const [joinNotice, setJoinNotice] = useState<string | null>(null);



  function showRoom(roomId: string, inviteToken?: string) {
    setActiveRoom({ roomId, inviteToken });
    window.history.replaceState(null, '', '/raid#room=' + roomId + (inviteToken ? '&invite=' + inviteToken : ''));
  }

  useEffect(() => {
    const restore = () => {
      const hash = new URLSearchParams(window.location.hash.slice(1));
      const roomId = hash.get('room'), inviteToken = hash.get('invite') ?? undefined;
      if (roomId && /^[a-f0-9]{32}$/.test(roomId) && (!inviteToken || /^[\w-]{43}$/.test(inviteToken))) setActiveRoom({ roomId, inviteToken });
      else setActiveRoom(null);
    };
    restore();
    window.addEventListener('hashchange', restore);
    window.addEventListener('popstate', restore);
    return () => { window.removeEventListener('hashchange', restore); window.removeEventListener('popstate', restore); };
  }, []);

  const resolvedLectureTitle = detectedLectureTitle.trim() || '講義レイド';

  const visionMaterials = attachedMaterials.filter((m) => m.needsVision);
  const totalOriginalBytes = attachedMaterials.reduce((sum, m) => sum + m.sizeBytes, 0);
  const currentTextBytes = materialText.trim()
    ? new Blob([materialText]).size
    : 0;
  const canSubmit = Boolean(materialText.trim() || visionMaterials.length > 0);
  const currentSetupFingerprint = buildSetupFingerprint({
    lectureTitle: resolvedLectureTitle,
    materialText,
    attachedMaterials,
    difficulty,
    format,
    timeLimitSec,
  });
  const canResumeLastRoom = Boolean(
    lastCreatedRoom &&
      lastCreatedRoom.fingerprint === currentSetupFingerprint &&
      Date.now() - lastCreatedRoom.createdAtMs < ROOM_LIFETIME_MS - 60_000
  );
  const isBusy = isExtracting || isSummarizing || isGenerating;
  // グループ作成・1人で出撃を押したあと（作成中・作成後）は、資料・難易度・詳細設定を変えられない
  const settingsLocked = isGenerating || !!activeRoom;
  const lockedClass = settingsLocked ? 'cursor-not-allowed opacity-60' : '';
  const lockedTitle = settingsLocked ? '作成中・作成後は変更できません' : undefined;

  const handleFilesSelected = async (incomingList: FileList | File[] | null) => {
    if (!incomingList || incomingList.length === 0 || isBusy) return;
    const incoming = Array.from(incomingList);

    const remainingSlots = MAX_FILES_COUNT - attachedMaterials.length;
    if (remainingSlots <= 0) {
      alert(`一度に追加できる資料は最大 ${MAX_FILES_COUNT} 件までです。`);
      return;
    }

    const accepted: File[] = [];
    for (const file of incoming) {
      const lowerName = file.name.toLowerCase();
      if (!ACCEPTED_EXTENSIONS.some((ext) => lowerName.endsWith(ext))) {
        alert(`未対応の形式です（${file.name}）。PDF・PPTX・PNG のみ追加できます。`);
        continue;
      }
      if (file.size === 0) {
        alert(`空のファイルは使用できません（${file.name}）。`);
        continue;
      }
      if (file.size > MAX_FILE_BYTES) {
        alert(`「${file.name}」は 25MB を超えているため追加できません。`);
        continue;
      }
      const duplicated =
        attachedMaterials.some((m) => m.name === file.name && m.sizeBytes === file.size) ||
        accepted.some((a) => a.name === file.name && a.size === file.size);
      if (duplicated) continue;

      if (accepted.length < remainingSlots) {
        accepted.push(file);
      }
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    if (accepted.length === 0) return;

    setGenerationNotice(null);
    setIsExtracting(true);
    playSfx('click', soundEnabled);

    try {
      const formData = new FormData();
      for (const f of accepted) {
        formData.append('files', f);
      }

      const res = await fetch('/api/extract-materials', {
        headers: { Authorization: `Bearer ${await materialToken()}` },
        method: 'POST',
        body: formData,
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data || !Array.isArray(data.items)) {
        setGenerationNotice({
          source: 'error',
          message: `資料の読み込みに失敗しました（${data?.error || `HTTP ${res.status}`}）`,
        });
        return;
      }

      const newItems: AttachedMaterial[] = data.items.map(
        (
          item: {
            fileName: string;
            originalBytes: number;
            pageCount: number;
            needsVision: boolean;
            extractedText?: string;
            extractedChars: number;
          },
          idx: number
        ) => ({
          id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
          file: accepted[idx],
          name: item.fileName,
          sizeBytes: item.originalBytes,
          pageCount: item.pageCount,
          needsVision: item.needsVision,
          extractedText: item.extractedText || '',
          extractedChars: item.extractedChars || 0,
        })
      );

      const nextList = [...attachedMaterials, ...newItems];
      setAttachedMaterials(nextList);
      setDetectedLectureTitle((prev) =>
        prev || deriveLectureTitleFromFileNames(nextList.map((m) => m.name), '')
      );

      const newExtractedOnly = joinMaterialTexts(newItems);
      if (newExtractedOnly) {
        setMaterialText((prev) =>
          summarizedInfo && prev.trim()
            ? `${prev.trim()}\n\n${newExtractedOnly}`
            : joinMaterialTexts(nextList)
        );
        setSummarizedInfo(null);
      }
    } catch (err) {
      setGenerationNotice({
        source: 'error',
        message: err instanceof QuizGenerationError ? err.message : '資料のローカル抽出中に通信エラーが発生しました。',
      });
    } finally {
      setIsExtracting(false);
    }
  };

  const handleRemoveMaterial = (id: string) => {
    if (settingsLocked) return;
    const nextList = attachedMaterials.filter((m) => m.id !== id);
    setAttachedMaterials(nextList);
    if (!summarizedInfo) {
      setMaterialText(joinMaterialTexts(nextList));
      if (nextList.length === 0) {
        setDetectedLectureTitle('');
      }
    }
    setGenerationNotice(null);
    playSfx('click', soundEnabled);
  };

  const handleClearAllMaterials = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (settingsLocked) return;
    setAttachedMaterials([]);
    setMaterialText('');
    setDetectedLectureTitle('');
    setSummarizedInfo(null);
    setGenerationNotice(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    playSfx('click', soundEnabled);
  };

  const handleSummarizeMaterials = async () => {
    if (isBusy || !canSubmit) return;

    playSfx('click', soundEnabled);
    setGenerationNotice(null);
    setIsSummarizing(true);

    const finalTitle = resolvedLectureTitle;

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 75_000);

    try {
      const formData = new FormData();
      formData.append('materialText', materialText);
      formData.append('lectureTitle', finalTitle);
      for (const m of visionMaterials) {
        formData.append('files', m.file);
      }

      const res = await fetch('/api/summarize-materials', {
        headers: { Authorization: `Bearer ${await materialToken()}` },
        method: 'POST',
        body: formData,
        signal: controller.signal,
      });
      const data = await res.json().catch(() => null);

      if (!res.ok || !data?.summaryText) {
        const msg =
          (res.status === 503 || res.status === 429 || res.status === 504) && data?.error
            ? data.error
            : data?.error || `HTTP ${res.status}`;
        setGenerationNotice({
          source: 'error',
          message: `AI要点まとめに失敗しました（${msg}）`,
        });
        return;
      }

      setMaterialText(data.summaryText);
      setSummarizedInfo({
        model: data.model || 'AI',
        bytes: data.summaryBytes || new Blob([data.summaryText]).size,
      });
      // 画像・PDFとも要点ノートへ統合済みになったため重いファイル添付は解除し省トークン化
      setAttachedMaterials([]);
      setShowNoteEditor(true);
      setGenerationNotice({
        source: 'info',
        message: `AI（${data.model || 'AI'}）が重要ポイントだけを軽量ノートへ凝縮しました。このまま下のボタンで何度でも省トークン出題できます`,
      });
      playSfx('correct', soundEnabled);
    } catch (err) {
      setGenerationNotice({
        source: 'error',
        message:
          err instanceof QuizGenerationError ? err.message :
          err instanceof DOMException && err.name === 'AbortError'
            ? '要点まとめがタイムアウトしました。少し時間をおいて再度お試しください。'
            : '通信エラーにより要点まとめを実行できませんでした。',
      });
    } finally {
      window.clearTimeout(timeoutId);
      setIsSummarizing(false);
    }
  };

  const handleCreateRoom = async () => {
    if (isBusy) return;
    if (!canSubmit) {
      setGenerationNotice({
        source: 'error',
        message: '先に講義資料（PDF / PPTX / PNG）を添付するか、まとめテキストを入力してください。',
      });
      return;
    }

    // 同じ資料・同じ設定で作成済みの募集ルームがあれば、再生成せず即座に再開する
    if (canResumeLastRoom && lastCreatedRoom) {
      playSfx('click', soundEnabled);
      setTab('create');
      setJoinNotice(null);
      setGenerationNotice(null);
      showRoom(lastCreatedRoom.roomId, lastCreatedRoom.inviteToken);
      if (generationSource.current?.roomId === lastCreatedRoom.roomId) {
        void fillOnlineQuestions();
      }
      return;
    }

    playSfx('click', soundEnabled);
    setTab('create');
    setJoinNotice(null);
    setGenerationNotice(null);
    setIsGenerating(true);

    const finalTitle = resolvedLectureTitle;

    const controller = new AbortController();
    const timeoutId = window.setTimeout(() => controller.abort(), 75_000);

    try {
      const formData = new FormData();
      formData.append('materialText', materialText);
      formData.append('lectureTitle', finalTitle);
      formData.append('difficulty', difficulty);
      formData.append('format', format);
      formData.append('timeLimitSec', String(timeLimitSec));
      formData.append('nickname', profile.nickname);
      for (const m of visionMaterials) {
        formData.append('files', m.file);
      }

      const { auth } = getFirebaseClient();
      const token = await getSessionIdToken(auth);
      const payloadBytes = Array.from(formData.values()).reduce((sum, value) =>
        sum + (typeof value === 'string' ? new Blob([value]).size : value.size), 0);
      if (payloadBytes > 4 * 1024 * 1024 - 65536) {
        setGenerationNotice({ source: 'error', message: '送信内容が大きすぎます。画像を減らすか、資料を軽量なテキストへまとめてください（合計4MB未満）。' });
        return;
      }
      const res = await fetch('/api/rooms/from-materials', {
        headers: { Authorization: `Bearer ${token}` },
        method: 'POST',
        body: formData,
        signal: controller.signal,
      });

      const data = await res.json().catch(() => null);
      if (res.status === 401 && await resetDemoSession(auth)) {
        setGenerationNotice({ source: 'error', message: '確認用のログイン情報が無効です。ゲストで入り直してください。' });
        return;
      }
      if (!res.ok || !data || typeof data.roomId !== 'string' || typeof data.inviteToken !== 'string') {
        if ((res.status === 503 || res.status === 429 || res.status === 504) && data?.error) {
          setGenerationNotice({
            source: 'error',
            message: `${data.error}`,
          });
        } else {
          const reason = data?.error || `HTTP ${res.status}`;
          setGenerationNotice({
            source: 'error',
            message: `クイズ生成に失敗しました（${reason}）。内容やAPI設定を確認して再度お試しください。`,
          });
        }
        return;
      }

      showRoom(data.roomId, data.inviteToken);
      setLastCreatedRoom({
        roomId: data.roomId,
        inviteToken: data.inviteToken,
        fingerprint: currentSetupFingerprint,
        createdAtMs: Date.now(),
      });
      generationSource.current = { roomId: data.roomId, form: formData };
      void fillOnlineQuestions();
      playSfx('correct', soundEnabled);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setGenerationNotice({
          source: 'error',
          message: '応答がタイムアウトしました。少し時間をおいて再度お試しください。',
        });
      } else {
        setGenerationNotice({
          source: 'error',
          message: '通信エラーによりクイズを生成できませんでした。サーバーの起動状態を確認してください。',
        });
      }
    } finally {
      window.clearTimeout(timeoutId);
      setIsGenerating(false);
    }
  };

  // 1人用（NPCと協力）：問題を段階ごとに分けて同時に作り、全部そろったらバトル画面へ進む
  const handleStartSolo = async () => {
    if (isBusy) return;
    if (!canSubmit) {
      setGenerationNotice({
        source: 'error',
        message: '先に講義資料（PDF / PPTX / PNG）を添付するか、まとめテキストを入力してください。',
      });
      return;
    }

    playSfx('click', soundEnabled);
    setGenerationNotice(null);
    setIsGenerating(true);
    // 生成待ちの数秒間にバトル用 3D チャンクと効果音を先読みし、遷移直後の表示待ちを短縮する
    void import('@/components/three/BattleDungeonScene').catch(() => {});
    preloadBattleSfx();

    const finalTitle = resolvedLectureTitle;
    const sourceLabel =
      attachedMaterials.length === 1
        ? attachedMaterials[0].name
        : attachedMaterials.length > 1
        ? `${attachedMaterials[0].name} ほか${attachedMaterials.length - 1}件`
        : `${finalTitle}_要約ノート`;
    const visionFiles = visionMaterials.map((m) => m.file);
    const buildFormData = (
      batch: { stage: 'mob' | 'boss'; count: number },
      excludePrompts: string[],
      part: { index: number; total: number } | null,
      includeExtras: boolean,
    ): FormData => {
      const fd = new FormData();
      fd.append('materialText', materialText);
      fd.append('lectureTitle', finalTitle);
      fd.append('difficulty', difficulty);
      fd.append('format', format);
      fd.append('stage', batch.stage);
      fd.append('count', String(batch.count));
      fd.append('excludePrompts', JSON.stringify(excludePrompts));
      fd.append('includeExtras', includeExtras ? 'true' : 'false');
      if (part) {
        fd.append('partIndex', String(part.index));
        fd.append('partTotal', String(part.total));
      }
      for (const file of visionFiles) fd.append('files', file);
      return fd;
    };

    try {
      const progressive = await startProgressiveQuizGeneration({
        idToken: await materialToken(),
        batches: planSoloFastStartBatches(BATTLE_PLANS[difficulty]),
        format,
        buildFormData,
      });
      const room = createRoomFromRaidSetup({
        lectureTitle: finalTitle,
        pdfFileName: sourceLabel,
        difficulty,
        format,
        timeLimitSec,
        customQuestions: progressive.initial.questions,
        customKeyPoints:
          progressive.initial.keyPoints.length > 0
            ? progressive.initial.keyPoints
            : undefined,
        customRanchWords: progressive.initial.ranchWords,
      });
      registerSoloRefill(room.roomId, progressive.background);
      progressive.attachFollowup({
        onBatch: (batch) => {
          if (batch.questions.length > 0) {
            appendRoomQuestions(room.roomId, batch.questions);
          }
          if (
            (batch.keyPoints && batch.keyPoints.length > 0) ||
            (batch.ranchWords && batch.ranchWords.length > 0)
          ) {
            updateRoomExtras(room.roomId, {
              keyPoints: batch.keyPoints,
              ranchWords: batch.ranchWords,
            });
          }
          notifySoloRefillProgress(room.roomId);
        },
        onError: (err) => {
          console.warn('[quizBatch:progressive] 裏生成バッチの一部が失敗しました', err);
          notifySoloRefillProgress(room.roomId);
        },
      });
      playSfx('correct', soundEnabled);
      router.push(`/room/${room.roomId}`);
    } catch (err) {
      const reason =
        err instanceof QuizGenerationError && typeof err.reason === 'string'
          ? err.reason
          : '通信エラーまたは時間切れ';
      setGenerationNotice({
        source: 'error',
        message: `クイズ生成に失敗しました（${reason}）。少し時間をおいて再度お試しください。`,
      });
    } finally {
      setIsGenerating(false);
    }
  };

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    playSfx('click', soundEnabled);
    setGenerationNotice(null);
    try { const path = parseRoomInvite(joinCode, window.location.origin); const url = new URL(path, window.location.origin); showRoom(url.pathname.split('/')[2], new URLSearchParams(url.hash.slice(1)).get('invite') ?? undefined); }
    catch { setJoinNotice('有効な招待リンク、または参加コードを入力してください。'); }
  };

  async function openDemoRoom() {
    if (isBusy) return;
    setIsGenerating(true); setGenerationNotice(null);
    try {
      const room = await createOnlineRoom(resolvedLectureTitle, profile.nickname);
      showRoom(room.roomId, room.inviteToken);
    } catch (error) {
      setGenerationNotice({ source: 'error', message: error instanceof Error ? error.message : 'ルームを作成できませんでした。' });
    } finally { setIsGenerating(false); }
  }

  return (
    <div className="animate-page-fade-in relative flex min-h-screen flex-col justify-center overflow-hidden px-4 pb-3 pt-12 lg:h-screen lg:overflow-hidden">
      {/* 背景（ホームと同じ流れるパノラマ）と BGM はレイアウトの HomeAmbience が出す */}
      {/* 背景の上でボードを読みやすくするダークビネット */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/60 via-slate-950/45 to-slate-950/75" />

      <div className="relative z-10 mx-auto w-full max-w-6xl space-y-2.5">
        {/* 上部クエストヘッダー（1行コンパクト） */}
        <div className="rpg-wood-panel flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-amber-50 !shadow-none">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div className="rpg-ribbon-crimson inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-black text-amber-100 !shadow-none">
              <Swords className="h-3.5 w-3.5 text-amber-200" />
              QUEST BOARD
            </div>
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5 lg:flex-nowrap">
              <h1 className="shrink-0 text-base font-black text-amber-100 sm:text-lg">
                レイド出撃準備（PDF / PPTX / PNG・グループ編成）
              </h1>
              <p className="truncate text-[11px] font-bold text-amber-200/80">
                講義資料をセットして仲間と合流し、ダンジョンの単位ボスへ突入しよう！
              </p>
            </div>
          </div>
        </div>

        {/* メインのクエストボード（ホームの「ギルド学習作戦ボード」と同じ木枠＋羊皮紙） */}
        <div className="guild-board-frame p-3.5 sm:p-[18px]">
          {activeRoom ? (
            <div className="rpg-parchment p-3.5 sm:p-4 !shadow-none">
              <OnlineRoomPanel
                key={activeRoom.roomId}
                roomId={activeRoom.roomId}
                inviteToken={activeRoom.inviteToken}
                fallbackSettings={{ difficulty, format, timeLimitSec }}
                generationBusy={fillingQuestions}
                generationError={generationError}
                canRetryGeneration={Boolean(generationSource.current)}
                onRetryGeneration={() => void fillOnlineQuestions()}
                onResumeGeneration={() => {
                  if (generationSource.current?.roomId !== activeRoom.roomId) {
                    if (!materialText.trim() && visionMaterials.length === 0) {
                      setGenerationError('募集をやめて同じ講義資料を選んでから、追加生成を再開してください。');
                      return;
                    }
                    const form = new FormData();
                    form.set('materialText', materialText);
                    for (const material of visionMaterials) form.append('files', material.file);
                    generationSource.current = { roomId: activeRoom.roomId, form };
                  }
                  void fillOnlineQuestions();
                }}
                onClose={(invalidateCachedRoom) => {
                  if (invalidateCachedRoom) setLastCreatedRoom(null);
                  setActiveRoom(null);
                  window.history.replaceState(null, '', '/raid');
                }}
              />
            </div>
          ) : (
          <div className="rpg-parchment grid gap-3.5 p-3.5 sm:p-4 lg:grid-cols-12 !shadow-none">
            {/* 左カラム：作成／参加パネル（背景はボードの羊皮紙） */}
            <section className="space-y-2.5 lg:col-span-7 lg:max-h-[calc(100vh-160px)] lg:overflow-y-auto lg:pb-1 lg:pr-1">
              {/* タブ切り替え */}
              <div className="grid grid-cols-2 gap-1.5 rounded-xl border-2 border-[#5c3a21] bg-[#3a2211] p-1">
                <button
                  type="button"
                  onClick={() => {
                    setTab('create');
                    playSfx('click', soundEnabled);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-black transition-all ${
                    tab === 'create'
                      ? 'bg-gradient-to-b from-amber-300 to-amber-500 text-[#2d1807]'
                      : 'text-amber-100/80 hover:text-white'
                  }`}
                >
                  <FileUp className="h-3.5 w-3.5" />
                  グループを作成
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTab('join');
                    playSfx('click', soundEnabled);
                  }}
                  className={`flex items-center justify-center gap-1.5 rounded-lg py-1.5 text-xs font-black transition-all ${
                    tab === 'join'
                      ? 'bg-gradient-to-b from-amber-300 to-amber-500 text-[#2d1807]'
                      : 'text-amber-100/80 hover:text-white'
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  コードで参加
                </button>
              </div>

              {/* 2つの画面を同じ場所に重ね、表示していない側は見えなくするだけにする（タブを切り替えても枠の高さとタブの位置が変わらない） */}
              <div className="grid">
                <div
                  className={`space-y-2.5 [grid-area:1/1] ${tab === 'create' ? '' : 'pointer-events-none opacity-0'}`}
                  aria-hidden={tab !== 'create'}
                  inert={tab !== 'create'}
                >
                  {/* 資料ドロップ枠（複数 PDF / PPTX / PNG ＋ ローカル軽量化） */}
                  <div className="space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block text-[11px] font-black text-[#3a210d]">
                        1. 講義資料（PDF / PPTX / PNG・最大{MAX_FILES_COUNT}件）を添付する
                      </label>
                      {attachedMaterials.length > 0 && (
                        <button
                          type="button"
                          disabled={settingsLocked}
                          title={lockedTitle}
                          onClick={handleClearAllMaterials}
                          className={`text-[11px] font-black text-rose-700 underline hover:text-rose-900 ${lockedClass}`}
                        >
                          すべてクリア
                        </button>
                      )}
                    </div>
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        if (!settingsLocked) setDragging(true);
                      }}
                      onDragLeave={() => setDragging(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragging(false);
                        if (settingsLocked) return;
                        void handleFilesSelected(e.dataTransfer.files);
                      }}
                      onClick={() => !isBusy && !settingsLocked && fileInputRef.current?.click()}
                      aria-disabled={settingsLocked}
                      title={lockedTitle}
                      className={`flex items-center ${settingsLocked ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'} justify-between gap-3 rounded-xl border-2 border-dashed px-3.5 py-2 transition-colors ${
                        dragging
                          ? 'border-rose-600 bg-rose-50'
                          : attachedMaterials.length > 0 || materialText.trim()
                          ? 'border-emerald-700 bg-emerald-50/90'
                          : 'border-[#694322] bg-[#fffaf0]/85 hover:bg-amber-50'
                      }`}
                    >
                      <input
                        ref={fileInputRef}
                        type="file"
                        multiple
                        accept=".pdf,.pptx,.png,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation,image/png"
                        className="hidden"
                        onChange={(e) => void handleFilesSelected(e.target.files)}
                      />
                      <div className="flex min-w-0 items-center gap-2.5">
                        <FileUp className="h-5 w-5 shrink-0 text-[#5c3a21]" />
                        <div className="min-w-0 text-left">
                          <p className="truncate text-xs font-black text-[#2d1807]">
                            {isExtracting
                              ? '資料から軽量テキストを抽出中（API消費0）...'
                              : attachedMaterials.length > 0
                              ? `さらに資料を追加する（現在 ${attachedMaterials.length}/${MAX_FILES_COUNT}件）`
                              : 'ここに PDF / PPTX / PNG をドラッグ＆ドロップ / クリックで選択'}
                          </p>
                          <p className="truncate text-[10px] font-bold text-[#694322]">
                            PDF・PPTXはAPI消費0回で即テキスト圧縮 / 各25MB・最大{MAX_FILES_COUNT}件 ※元の資料は問題生成後に即削除されます
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* 読み込み済み資料コンパクトバー（クリックで一覧＆テキスト編集モーダルを開く） */}
                    {(attachedMaterials.length > 0 || materialText.trim()) && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-[#7c5c2d] bg-[#fff6df] px-3 py-1.5">
                        <button
                          type="button"
                          disabled={settingsLocked}
                          title={lockedTitle}
                          onClick={() => {
                            playSfx('click', soundEnabled);
                            setMaterialsModalOpen(true);
                          }}
                          className={`flex min-w-0 flex-1 items-center gap-2 text-left transition-opacity hover:opacity-80 ${lockedClass}`}
                        >
                          <FileText className="h-4 w-4 shrink-0 text-emerald-700" />
                          <span className="truncate text-xs font-black text-[#2d1807]">
                            読み込み済み資料（{attachedMaterials.length}件
                            {totalOriginalBytes > 0 &&
                              ` / ${formatBytesLabel(totalOriginalBytes)}`}
                            ）
                          </span>
                          <span className="shrink-0 rounded-md border border-[#7c4d21]/50 bg-white px-2 py-0.5 text-[10px] font-black text-[#5c3a21]">
                            クリックで確認・削除 ▸
                          </span>
                        </button>

                        <button
                          type="button"
                          disabled={isBusy || !canSubmit || !firebaseEnabled}
                          onClick={() => void handleSummarizeMaterials()}
                          className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-amber-700 bg-gradient-to-b from-amber-200 to-amber-400 px-2.5 py-1 text-[10px] font-black text-[#2d1807] shadow-[0_1px_0_#5c3a21] hover:brightness-105 disabled:opacity-50"
                        >
                          <Sparkles className="h-3 w-3" />
                          {isSummarizing
                            ? '凝縮中...'
                            : summarizedInfo
                            ? 'AI凝縮済'
                            : 'AI要点凝縮'}
                        </button>
                      </div>
                    )}
                  </div>

                  {/* 2. 難易度カード */}
                  <div>
                    <label className="mb-1 block text-[11px] font-black text-[#3a210d]">
                      2. 難易度（問題数）
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {(['easy', 'normal', 'hard'] as Difficulty[]).map((key) => {
                        const meta = DIFFICULTY_META[key];
                        const selected = difficulty === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            disabled={settingsLocked}
                            title={lockedTitle}
                            onClick={() => {
                              setDifficulty(key);
                              playSfx('click', soundEnabled);
                            }}
                            className={`rounded-xl border-2 px-2.5 py-1.5 text-left transition-all ${lockedClass} ${
                              selected
                                ? 'border-[#3a210d] bg-gradient-to-b from-amber-300 to-amber-400 shadow-[0_2px_0_#3a210d] -translate-y-0.5'
                                : 'border-[#8f6a3b] bg-[#fffaf0] hover:bg-amber-50'
                            }`}
                          >
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-black text-[#2d1807]">
                                {meta.label}
                              </span>
                              {key === 'hard' && <Flame className="h-3.5 w-3.5 text-rose-600" />}
                            </div>
                            <p className="mt-0.5 text-[10px] font-bold text-[#5c3a21]">
                              {meta.desc}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 3. 詳細設定（初期状態は折りたたみ、押されたときにボタンを表示） */}
                  <div className="rounded-xl border-2 border-[#8f6a3b]/70 bg-[#fffaf0]/85 px-3 py-2">
                    <button
                      type="button"
                      aria-expanded={showAdvancedSettings}
                      disabled={settingsLocked}
                      title={lockedTitle}
                      onClick={() => {
                        setShowAdvancedSettings((prev) => !prev);
                        playSfx('click', soundEnabled);
                      }}
                      className={`flex w-full items-center justify-between gap-2 text-[11px] font-black text-[#3a210d] ${lockedClass}`}
                    >
                      <span>
                        3. 詳細設定（現在：{format === '4choice' ? '4択' : '〇×'} ／ {timeLimitSec}秒）
                      </span>
                      <span className="inline-flex items-center gap-1 text-[10px]">
                        {showAdvancedSettings ? (
                          <>
                            <ChevronUp className="h-3 w-3" />
                            閉じる
                          </>
                        ) : (
                          <>
                            <ChevronDown className="h-3 w-3" />
                            変更する
                          </>
                        )}
                      </span>
                    </button>

                    {showAdvancedSettings && (
                      <div className="mt-2.5 grid gap-2.5 border-t border-[#c5a467] pt-2.5 sm:grid-cols-2">
                        <div>
                          <label className="mb-1 block text-[11px] font-black text-[#3a210d]">
                            回答形式
                          </label>
                          <div className="grid grid-cols-2 gap-1.5" role="group" aria-label="回答形式">
                            {(
                              [
                                { id: '4choice', label: '4択' },
                                { id: 'ox', label: '〇×' },
                              ] as const
                            ).map((item) => (
                              <button
                                key={item.id}
                                type="button"
                                aria-pressed={format === item.id}
                                disabled={settingsLocked}
                                title={lockedTitle}
                                onClick={() => {
                                  setFormat(item.id);
                                  playSfx('click', soundEnabled);
                                }}
                                className={`rounded-xl border-2 py-1.5 text-xs font-black ${lockedClass} ${
                                  format === item.id
                                    ? 'border-[#3a210d] bg-sky-300 text-[#1e293b] shadow-[0_2px_0_#3a210d]'
                                    : 'border-[#8f6a3b] bg-[#fffaf0] text-[#4a2c14]'
                                }`}
                              >
                                {item.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div>
                          <label className="mb-1 block text-[11px] font-black text-[#3a210d]">
                            制限時間
                          </label>
                          <div className="grid grid-cols-3 gap-1.5" role="group" aria-label="制限時間">
                            {([10, 15, 20] as const).map((sec) => (
                              <button
                                key={sec}
                                type="button"
                                aria-pressed={timeLimitSec === sec}
                                disabled={settingsLocked}
                                title={lockedTitle}
                                onClick={() => {
                                  setTimeLimitSec(sec);
                                  playSfx('click', soundEnabled);
                                }}
                                className={`rounded-xl border-2 py-1.5 text-xs font-black ${lockedClass} ${
                                  timeLimitSec === sec
                                    ? 'border-[#3a210d] bg-emerald-300 text-[#14532d] shadow-[0_2px_0_#3a210d]'
                                    : 'border-[#8f6a3b] bg-[#fffaf0] text-[#4a2c14]'
                                }`}
                              >
                                <Clock className="mr-0.5 inline h-3 w-3" />
                                {sec}秒
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 資料取り扱い・個人情報禁止の注意（1行コンパクト） */}
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 rounded-lg border border-[#7c4d21]/60 bg-amber-50/80 px-2.5 py-1 text-[10px] font-bold text-[#5c3a21]">
                    <span className="inline-flex items-center gap-1 text-[#14532d]">
                      <Trash2 className="h-3 w-3 shrink-0" />
                      元の資料は保存せず、問題生成後に即削除されます（生成された問題のみルーム用に保存）
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#78350f]">
                      <ShieldAlert className="h-3 w-3 shrink-0" />
                      個人情報・機密資料は入力禁止
                    </span>
                  </div>

                  {generationNotice && generationNotice.source === 'error' && (
                    <div className="rounded-xl border-2 border-rose-700 bg-rose-50 px-3 py-2 text-xs font-black text-rose-900">
                      {generationNotice.message}
                    </div>
                  )}

                  {generationNotice && generationNotice.source === 'info' && (
                    <div className="rounded-xl border-2 border-emerald-700 bg-emerald-50 px-3 py-2 text-xs font-black text-emerald-900">
                      {generationNotice.message}
                    </div>
                  )}

                  {/* グループ作成と1人で出撃を横に並べ、縦の長さを抑える */}
                  <div className="grid gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      disabled={isBusy || !canSubmit || !firebaseEnabled || !!activeRoom}
                      onClick={() => void handleCreateRoom()}
                      className="rpg-btn-crimson flex w-full items-center justify-center gap-2 px-2 py-2.5 text-sm font-black leading-tight disabled:cursor-not-allowed disabled:opacity-60 !shadow-none !transform-none"
                    >
                      <Users className="h-4 w-4 shrink-0 text-amber-200" />
                      {isGenerating
                        ? '資料を解析・クイズ生成中...'
                        : isExtracting
                        ? '資料からテキスト抽出中...'
                        : isSummarizing
                        ? '要点ノートへ凝縮中...'
                        : canResumeLastRoom
                        ? '同じ募集をすぐ再開する'
                        : canSubmit
                        ? 'グループを作成して出撃'
                        : '先に資料を添付してください'}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy || !canSubmit || !!activeRoom}
                      onClick={() => void handleStartSolo()}
                      className="rpg-btn-gold flex w-full items-center justify-center gap-2 px-2 py-2.5 text-sm font-black leading-tight disabled:cursor-not-allowed disabled:opacity-60 !shadow-none !transform-none"
                    >
                      <Swords className="h-4 w-4 shrink-0" />
                      {isGenerating
                        ? '資料を解析・クイズ生成中...'
                        : isExtracting
                        ? '資料からテキスト抽出中...'
                        : isSummarizing
                        ? '要点ノートへ凝縮中...'
                        : canSubmit
                        ? '1人で出撃（NPCと協力）'
                        : '先に資料を添付してください'}
                    </button>
                  </div>
                </div>
                <form
                  onSubmit={handleJoinByCode}
                  className={`space-y-3 self-start py-2 [grid-area:1/1] ${tab === 'join' ? '' : 'pointer-events-none opacity-0'}`}
                  aria-hidden={tab !== 'join'}
                  inert={tab !== 'join'}
                >
                  <div>
                    <label className="mb-1.5 block text-xs font-black text-[#3a210d]">
                      仲間の参加コード・招待リンクを入力して合流
                    </label>
                    <input
                      type="text"
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value)}
                      placeholder="招待リンク、またはホストが共有した参加コード"
                      className="w-full rounded-xl border-2 border-[#5c3a21] bg-[#fffaf0] px-3.5 py-2.5 font-mono text-sm font-black text-[#2d1807] outline-none"
                    />
                  </div>

                  {joinNotice && (
                    <div className="rounded-xl border-2 border-[#5c3a21] bg-sky-100 p-2.5 text-xs font-black text-[#1e293b]">
                      {joinNotice}
                    </div>
                  )}

                  <button
                    type="submit"
                    className="rpg-btn-gold flex w-full items-center justify-center gap-2 py-2.5 text-sm font-black !shadow-none !transform-none"
                  >
                    <KeyRound className="h-4 w-4" />
                    このグループに参加する
                  </button>
                </form>
              </div>
            </section>

            {/* 右カラム：オンライン集合ロビー案内 */}
            <section
              aria-label="グループ集合"
              className="min-w-0 rounded-2xl border-2 border-[#a88240] bg-[#1f130a]/90 p-3.5 text-amber-50 lg:col-span-5 lg:max-h-[calc(100vh-160px)] lg:overflow-y-auto"
            >
              <div className="flex h-full flex-col items-center justify-center space-y-3 py-4 text-center">
                <Users className="mx-auto h-12 w-12 text-amber-300" />
                <h2 className="text-lg font-black">仲間と集合してレイドへ</h2>
                <p className="text-xs leading-relaxed text-amber-100">
                  グループを作成すると、ここにメンバー表・QR・招待リンクが表示されます。最大4人で集合し、全員が揃ったらホストが開始します。
                </p>
                <p className="text-xs text-amber-200">
                  招待は24時間有効です。開始後の途中参加はできません。
                </p>
                <p className="text-xs text-amber-200">
                  画像を含む送信内容は合計4MB未満にしてください。大きな資料はテキストへまとめてから作成してください。
                </p>
                {!firebaseEnabled && (
                  <p role="alert" className="text-xs font-bold text-rose-300">
                    グループの作成・参加にはFirebase認証の設定が必要です。
                  </p>
                )}
                {process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATORS === 'true' && (
                  <div className="space-y-2 rounded-xl border border-sky-400 p-3">
                    <p className="text-xs">
                      ローカル確認環境です。AIを使わず、サンプル問題で集合・同期を確認できます。
                    </p>
                    <button
                      type="button"
                      disabled={isBusy || !firebaseEnabled || !!activeRoom}
                      onClick={() => void openDemoRoom()}
                      className="rpg-btn-gold px-4 py-2 text-xs font-black disabled:opacity-50"
                    >
                      サンプル確認用グループを作成
                    </button>
                  </div>
                )}
              </div>
            </section>
          </div>
          )}
        </div>
      </div>
      {/* 読み込み済み資料・軽量まとめテキスト確認モーダル */}
      {materialsModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          onClick={() => setMaterialsModalOpen(false)}
        >
          <div
            className="rpg-wood-panel max-h-[85vh] w-full max-w-2xl overflow-y-auto p-3"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="rpg-parchment space-y-4 p-5">
              <div className="flex items-center justify-between border-b-2 border-[#c5a467] pb-2.5">
                <div>
                  <span className="text-[11px] font-black text-[#8f1d1d]">
                    添付済み魔導書一覧
                  </span>
                  <h2 className="flex items-center gap-1.5 text-lg font-black text-[#2d1807]">
                    <FolderOpen className="h-5 w-5 text-[#8f1d1d]" />
                    読み込み済み資料（{attachedMaterials.length}/{MAX_FILES_COUNT}件）
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setMaterialsModalOpen(false)}
                  className="rounded-lg border-2 border-[#4a2c14] bg-white p-1.5 text-[#2d1807]"
                  aria-label="モーダルを閉じる"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* ファイル一覧 */}
              {attachedMaterials.length > 0 ? (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs font-black text-[#3a210d]">
                    <span>添付ファイル（合計 {formatBytesLabel(totalOriginalBytes)}）</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        handleClearAllMaterials(e);
                        setMaterialsModalOpen(false);
                      }}
                      className="text-[11px] font-black text-rose-700 underline hover:text-rose-900"
                    >
                      すべてクリア
                    </button>
                  </div>
                  <div className="max-h-56 space-y-1.5 overflow-y-auto rounded-xl border-2 border-[#7c5c2d] bg-[#fffaf0] p-2.5">
                    {attachedMaterials.map((item) => (
                      <div
                        key={item.id}
                        className="flex items-center justify-between gap-2 rounded-lg border border-[#d6be96] bg-white px-2.5 py-1.5 text-xs"
                      >
                        <div className="flex min-w-0 items-center gap-2">
                          <FileText className="h-4 w-4 shrink-0 text-emerald-700" />
                          <span className="truncate font-black text-[#2d1807]">
                            {item.name}
                          </span>
                          <span className="shrink-0 text-[10px] font-bold text-[#694322]">
                            ({formatBytesLabel(item.sizeBytes)})
                          </span>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          {item.needsVision ? (
                            <span className="inline-flex items-center gap-1 rounded bg-sky-100 px-1.5 py-0.5 text-[10px] font-black text-sky-900">
                              <ImageIcon className="h-3 w-3" />
                              視覚解析
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-black text-emerald-900">
                              <Check className="h-3 w-3" />
                              抽出済 {item.pageCount}p
                            </span>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoveMaterial(item.id)}
                            aria-label={`${item.name}を削除`}
                            className="rounded p-0.5 text-[#694322] hover:bg-rose-100 hover:text-rose-800"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <p className="rounded-xl border-2 border-dashed border-[#8c6b3f] bg-[#fffaf0] p-4 text-center text-xs font-bold text-[#694322]">
                  添付されたファイルはありません。
                </p>
              )}

              {/* 軽量まとめテキスト＆AI要点凝縮 */}
              <div className="space-y-2 rounded-xl border-2 border-[#5c3a21] bg-[#fff6df] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1 text-xs font-black text-[#2d1807]">
                    <FileText className="h-3.5 w-3.5 text-[#7c4d21]" />
                    <span>軽量まとめテキスト</span>
                    {materialText.trim() && (
                      <span className="ml-1.5 text-[11px] font-bold text-emerald-800">
                        （{materialText.length.toLocaleString()}文字 / 約
                        {formatBytesLabel(currentTextBytes)}
                        {totalOriginalBytes > 0 &&
                          ` ← 元${formatBytesLabel(totalOriginalBytes)}`}
                        ）
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setShowNoteEditor((prev) => !prev)}
                      className="inline-flex items-center gap-1 rounded-lg border border-[#7c5c2d] bg-white px-2 py-1 text-[11px] font-black text-[#3a210d] hover:bg-amber-50"
                    >
                      {showNoteEditor ? (
                        <>
                          <ChevronUp className="h-3 w-3" />
                          閉じる
                        </>
                      ) : (
                        <>
                          <ChevronDown className="h-3 w-3" />
                          確認・編集
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      disabled={isBusy || !canSubmit || !firebaseEnabled}
                      onClick={() => void handleSummarizeMaterials()}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-700 bg-gradient-to-b from-amber-200 to-amber-400 px-2.5 py-1 text-[11px] font-black text-[#2d1807] shadow-[0_1px_0_#5c3a21] hover:brightness-105 disabled:opacity-50"
                    >
                      <Sparkles className="h-3 w-3" />
                      {isSummarizing
                        ? '凝縮中...'
                        : 'AIで重要箇所だけ凝縮（1回）'}
                    </button>
                  </div>
                </div>

                {summarizedInfo && (
                  <p className="flex items-center gap-1 text-[11px] font-bold text-emerald-800">
                    <Check className="h-3.5 w-3.5 shrink-0" />
                    <span>
                      {summarizedInfo.model} で要点凝縮済み（約
                      {formatBytesLabel(summarizedInfo.bytes)}）── この軽量ノートから何度でも省トークン出題できます
                    </span>
                  </p>
                )}

                {showNoteEditor && (
                  <textarea
                    value={materialText}
                    onChange={(e) => setMaterialText(e.target.value)}
                    rows={6}
                    placeholder="PDF・PPTXから抽出したテキストや、自分で追記したい試験範囲メモをここに入力・編集できます。"
                    className="w-full rounded-xl border-2 border-[#7c5c2d] bg-white p-2.5 text-xs font-medium leading-relaxed text-[#2d1807] outline-none focus:border-[#b45309]"
                  />
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className="rounded-xl border-2 border-[#5c3a21] bg-[#fffaf0] px-4 py-2 text-xs font-black text-[#2d1807] hover:bg-amber-100 disabled:opacity-50"
                >
                  ＋ さらに資料を追加
                </button>
                <button
                  type="button"
                  onClick={() => setMaterialsModalOpen(false)}
                  className="rpg-btn-gold px-6 py-2 text-xs font-black"
                >
                  閉じる
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
