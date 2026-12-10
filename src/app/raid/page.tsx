'use client';

import React, { useRef, useState } from 'react';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { QRCodeSVG } from 'qrcode.react';
import {
  Check,
  Clock,
  Copy,
  FileText,
  FileUp,
  Flame,
  KeyRound,
  ShieldAlert,
  Sparkles,
  Swords,
  Trash2,
  Users,
} from 'lucide-react';
import {
  DIFFICULTY_META,
  INITIAL_PARTY_BOTS,
  SAMPLE_LECTURE_PRESETS,
  inferBossTemplate,
} from '@/data/mockData';
import { BOSS_THEMES, getBossAssetUrls } from '@/lib/bossAssets';
import { useAppStore } from '@/lib/appStore';
import { playSfx } from '@/lib/sound';
import { AnswerFormat, BossStyle, Difficulty, RaidRoom } from '@/types';

type SubjectChoice = BossStyle | 'other';

const SUBJECT_OPTIONS: { id: SubjectChoice; label: string; sub: string }[] = [
  { id: 'dragon', label: '🐉 データベース', sub: '炎遺跡ドラゴン' },
  { id: 'golem', label: '💎 アルゴリズム', sub: '結晶要塞ゴーレム' },
  { id: 'ghost', label: '👻 組込みシステム', sub: '幽霊図書館ゴースト' },
  { id: 'slime', label: '💧 OS', sub: '魔導泉スライム' },
  { id: 'other', label: '📝 その他', sub: '基本ドラゴン統一' },
];

export default function RaidCreatePage() {
  const router = useRouter();
  const {
    profile,
    rooms,
    createRoomFromRaidSetup,
    getRoomById,
    soundEnabled,
  } = useAppStore();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<'create' | 'join'>('create');
  const [dragging, setDragging] = useState(false);
  const [pdfName, setPdfName] = useState<string>('');
  const [pdfSizeLabel, setPdfSizeLabel] = useState<string>('');
  const [selectedSubject, setSelectedSubject] = useState<SubjectChoice>('dragon');
  const [customTitle, setCustomTitle] = useState<string>('');
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [format, setFormat] = useState<AnswerFormat>('4choice');
  const [timeLimitSec, setTimeLimitSec] = useState<10 | 15 | 20>(15);
  const [isGenerating, setIsGenerating] = useState(false);

  const [joinCode, setJoinCode] = useState<string>('');
  const [joinNotice, setJoinNotice] = useState<string | null>(null);

  const [createdRoom, setCreatedRoom] = useState<RaidRoom | null>(null);
  const [copied, setCopied] = useState(false);

  const activePreset =
    selectedSubject !== 'other'
      ? SAMPLE_LECTURE_PRESETS.find((p) => p.style === selectedSubject)
      : undefined;

  const previewBossInfo = inferBossTemplate(
    selectedSubject === 'other'
      ? customTitle.trim() || '自由選択講義'
      : activePreset?.lectureTitle || 'データベース'
  );
  const previewAssets = getBossAssetUrls(previewBossInfo.style);
  const previewTheme = BOSS_THEMES[previewBossInfo.style];

  const handleFileSelected = (file: File | null) => {
    if (!file) return;
    if (!file.name.toLowerCase().endsWith('.pdf')) {
      alert('PDFファイル（.pdf）を選択してください。');
      return;
    }
    setPdfName(file.name);
    const kb = Math.max(1, Math.round(file.size / 1024));
    setPdfSizeLabel(kb > 1024 ? `${(kb / 1024).toFixed(1)} MB` : `${kb} KB`);

    const lower = file.name.toLowerCase();
    if (lower.includes('アルゴ') || lower.includes('algo')) {
      setSelectedSubject('golem');
    } else if (lower.includes('組込') || lower.includes('組み込') || lower.includes('embed')) {
      setSelectedSubject('ghost');
    } else if (lower.includes('os') || lower.includes('オペレー')) {
      setSelectedSubject('slime');
    } else if (lower.includes('db') || lower.includes('データ') || lower.includes('sql')) {
      setSelectedSubject('dragon');
    } else {
      setSelectedSubject('other');
      setCustomTitle(file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' '));
    }
    playSfx('click', soundEnabled);
  };

  const handleCreateRoom = () => {
    playSfx('click', soundEnabled);
    setTab('create');
    setJoinNotice(null);
    setIsGenerating(true);

    const finalPdf =
      pdfName || activePreset?.pdfFileName || 'custom_lecture_slides.pdf';
    const finalTitle =
      selectedSubject === 'other'
        ? customTitle.trim() || '自由選択講義'
        : activePreset?.lectureTitle || 'データベース論 第5回：正規化とACID特性';

    setTimeout(() => {
      const room = createRoomFromRaidSetup({
        lectureTitle: finalTitle,
        pdfFileName: finalPdf,
        difficulty,
        format,
        timeLimitSec,
      });
      setCreatedRoom(room);
      setIsGenerating(false);
      playSfx('correct', soundEnabled);
    }, 350);
  };

  const handleJoinByCode = (e: React.FormEvent) => {
    e.preventDefault();
    playSfx('click', soundEnabled);
    const normalized = joinCode.trim().toUpperCase();
    const matched = Object.values(rooms).find(
      (r) => r.roomCode.toUpperCase() === normalized || r.roomId.toUpperCase() === normalized
    );
    if (matched) {
      setCreatedRoom(matched);
      setJoinNotice(`ルームコード「${matched.roomCode}」のグループに合流しました！`);
      playSfx('correct', soundEnabled);
    } else {
      const demo = getRoomById('demo-db01');
      setCreatedRoom(demo);
      setJoinNotice(
        normalized
          ? `「${normalized}」はデモ環境のためサンプルグループ（${demo.roomCode}）へ接続しました`
          : `サンプルグループ（${demo.roomCode}）へ接続しました`
      );
      playSfx('correct', soundEnabled);
    }
  };

  const inviteUrl =
    createdRoom && typeof window !== 'undefined'
      ? `${window.location.origin}/room/${createdRoom.roomId}`
      : createdRoom
      ? `https://slideraid.local/room/${createdRoom.roomId}`
      : '';

  const handleCopyUrl = async () => {
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopied(true);
      playSfx('click', soundEnabled);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="relative flex min-h-[calc(100vh-58px)] flex-col justify-center overflow-hidden px-4 py-2.5 lg:h-[calc(100vh-58px)] lg:overflow-hidden">
      <Image
        src="/images/bg-raid-gate.jpg"
        alt=""
        fill
        priority
        sizes="100vw"
        quality={78}
        className="pointer-events-none select-none object-cover"
      />
      {/* ダンジョン門背景を引き立てつつボードを読みやすくするダークビネット */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/60 via-slate-950/45 to-slate-950/75" />

      <div className="relative z-10 mx-auto w-full max-w-6xl space-y-2.5">
        {/* 上部クエストヘッダー（1行コンパクト） */}
        <div className="rpg-wood-panel flex flex-wrap items-center justify-between gap-2 px-4 py-2 text-amber-50">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div className="rpg-ribbon-crimson shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-black text-amber-100">
              ⚔️ QUEST BOARD
            </div>
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2.5 gap-y-0.5 lg:flex-nowrap">
              <h1 className="shrink-0 text-base font-black text-amber-100 sm:text-lg">
                レイド出撃準備（PDF・グループ編成）
              </h1>
              <p className="truncate text-[11px] font-bold text-amber-200/80">
                魔導書（講義PDF）をセットして仲間と合流し、ダンジョンの単位ボスへ突入しよう！
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCreateRoom}
            className="rpg-btn-gold flex shrink-0 items-center gap-1.5 px-3.5 py-1.5 text-xs font-black"
          >
            <Sparkles className="h-3.5 w-3.5" />
            選択中の科目で即セット
          </button>
        </div>

        {/* メインの濃茶木枠クエストボード */}
        <div className="rpg-wood-panel p-3 sm:p-3.5">
          <div className="grid gap-3.5 lg:grid-cols-12">
            {/* 左カラム：羊皮紙の作成／参加パネル */}
            <section className="rpg-parchment space-y-2.5 p-3.5 lg:col-span-7">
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
                      ? 'bg-gradient-to-b from-amber-300 to-amber-500 text-[#2d1807] shadow-[0_2px_0_#1c0f05]'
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
                      ? 'bg-gradient-to-b from-amber-300 to-amber-500 text-[#2d1807] shadow-[0_2px_0_#1c0f05]'
                      : 'text-amber-100/80 hover:text-white'
                  }`}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  コードで参加
                </button>
              </div>

              {tab === 'create' ? (
                <div className="space-y-2.5">
                  {/* 1. PDF魔導書ドロップ枠（スリム横長バー） */}
                  <div>
                    <label className="mb-1 block text-[11px] font-black text-[#3a210d]">
                      1. 講義スライドPDF（魔導書）をのっける
                    </label>
                    <div
                      onDragOver={(e) => {
                        e.preventDefault();
                        setDragging(true);
                      }}
                      onDragLeave={() => setDragging(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragging(false);
                        const file = e.dataTransfer.files?.[0] || null;
                        handleFileSelected(file);
                      }}
                      onClick={() => fileInputRef.current?.click()}
                      className={`flex cursor-pointer items-center justify-between gap-3 rounded-xl border-2 border-dashed px-3.5 py-2 transition-colors ${
                        dragging
                          ? 'border-rose-600 bg-rose-50'
                          : pdfName
                          ? 'border-emerald-700 bg-emerald-50/90'
                          : 'border-[#694322] bg-[#fffaf0]/85 hover:bg-amber-50'
                      }`}
                    >
                      <input
                        ref={fileInputRef}
                        type="file"
                        accept="application/pdf,.pdf"
                        className="hidden"
                        onChange={(e) => handleFileSelected(e.target.files?.[0] || null)}
                      />
                      {pdfName ? (
                        <>
                          <div className="flex min-w-0 items-center gap-2.5">
                            <FileText className="h-5 w-5 shrink-0 text-emerald-700" />
                            <span className="truncate text-xs font-black text-[#2d1807]">
                              {pdfName}
                            </span>
                          </div>
                          <span className="shrink-0 rounded-lg border border-emerald-700/40 bg-emerald-100 px-2 py-0.5 text-[10px] font-black text-emerald-800">
                            装填OK（{pdfSizeLabel}）変更可
                          </span>
                        </>
                      ) : (
                        <>
                          <div className="flex min-w-0 items-center gap-2.5">
                            <FileUp className="h-5 w-5 shrink-0 text-[#5c3a21]" />
                            <span className="truncate text-xs font-black text-[#2d1807]">
                              ここに講義PDFをドラッグ＆ドロップ / クリックで選択
                            </span>
                          </div>
                          <span className="hidden shrink-0 rounded-lg border border-[#8f6a3b]/50 bg-amber-100/80 px-2 py-0.5 text-[10px] font-bold text-[#694322] sm:inline-block">
                            未選択でも出撃可
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* 2. 講義科目（PCでは5列×1行＋その他自由入力＋ボスプレビュー） */}
                  <div className="space-y-1.5">
                    <label className="block text-[11px] font-black text-[#3a210d]">
                      2. 講義タイトルを選択（選んだ科目で出現ボスが変わります）
                    </label>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                      {SUBJECT_OPTIONS.map((opt) => {
                        const selected = selectedSubject === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setSelectedSubject(opt.id);
                              playSfx('click', soundEnabled);
                            }}
                            className={`rounded-xl border-2 px-2 py-1.5 text-left transition-all ${
                              selected
                                ? 'border-[#3a210d] bg-gradient-to-b from-amber-300 to-amber-400 shadow-[0_2px_0_#3a210d] -translate-y-0.5'
                                : 'border-[#8f6a3b] bg-[#fffaf0] hover:bg-amber-50'
                            }`}
                          >
                            <div className="truncate text-[11px] font-black leading-tight text-[#2d1807]">
                              {opt.label}
                            </div>
                            <div className="mt-0.5 truncate text-[10px] font-bold leading-tight text-[#694322]">
                              {opt.sub}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    {/* その他選択時のみ自由入力欄を展開 */}
                    {selectedSubject === 'other' && (
                      <input
                        type="text"
                        value={customTitle}
                        onChange={(e) => setCustomTitle(e.target.value)}
                        placeholder="科目名を入力（例: 線形代数、統計学、英語など）"
                        className="w-full rounded-xl border-2 border-[#5c3a21] bg-white px-3 py-1.5 text-xs font-bold text-[#2d1807] outline-none focus:border-[#b45309]"
                      />
                    )}

                    {/* 出現ボス リアルタイムプレビュー帯（スリム横長バー） */}
                    <div className="relative flex items-center justify-between gap-3 overflow-hidden rounded-xl border-2 border-[#5c3a21] bg-[#1f130a] px-3 py-1.5 text-amber-50">
                      <Image
                        src={previewAssets.bgDungeon}
                        alt=""
                        fill
                        sizes="460px"
                        quality={65}
                        className="pointer-events-none select-none object-cover opacity-40"
                      />
                      <div className="relative z-10 flex min-w-0 flex-wrap items-baseline gap-x-2">
                        <span className="shrink-0 text-[10px] font-black text-amber-300">
                          出現予定ボス（{previewTheme.attributeLabel}）
                        </span>
                        <span className="truncate text-sm font-black text-white">
                          {previewBossInfo.name}
                        </span>
                      </div>
                      <Image
                        src={previewAssets.boss}
                        alt={previewBossInfo.name}
                        width={40}
                        height={40}
                        className="relative z-10 h-10 w-10 shrink-0 object-contain drop-shadow-[0_3px_4px_rgba(0,0,0,0.75)]"
                      />
                    </div>
                  </div>

                  {/* 3. 難易度カード */}
                  <div>
                    <label className="mb-1 block text-[11px] font-black text-[#3a210d]">
                      3. 難易度（問題数・ボスHP倍率）
                    </label>
                    <div className="grid grid-cols-3 gap-2">
                      {(['easy', 'normal', 'hard'] as Difficulty[]).map((key) => {
                        const meta = DIFFICULTY_META[key];
                        const selected = difficulty === key;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              setDifficulty(key);
                              playSfx('click', soundEnabled);
                            }}
                            className={`rounded-xl border-2 px-2.5 py-1.5 text-left transition-all ${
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
                              {meta.questionCount}問 / HP×{meta.hpMultiplier}
                            </p>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 4. 回答形式＆5. 制限時間 */}
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-[11px] font-black text-[#3a210d]">
                        4. 回答形式
                      </label>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            { id: '4choice', label: '4択' },
                            { id: 'ox', label: '〇×' },
                          ] as const
                        ).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => {
                              setFormat(item.id);
                              playSfx('click', soundEnabled);
                            }}
                            className={`rounded-xl border-2 py-1.5 text-xs font-black ${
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
                        5. 制限時間
                      </label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {([10, 15, 20] as const).map((sec) => (
                          <button
                            key={sec}
                            type="button"
                            onClick={() => {
                              setTimeLimitSec(sec);
                              playSfx('click', soundEnabled);
                            }}
                            className={`rounded-xl border-2 py-1.5 text-xs font-black ${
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

                  {/* PDF即時削除・個人情報禁止の注意（1行コンパクト） */}
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 rounded-lg border border-[#7c4d21]/60 bg-amber-50/80 px-2.5 py-1 text-[10px] font-bold text-[#5c3a21]">
                    <span className="inline-flex items-center gap-1 text-[#14532d]">
                      <Trash2 className="h-3 w-3 shrink-0" />
                      PDFは問題生成後に即削除され保存されません
                    </span>
                    <span className="inline-flex items-center gap-1 text-[#78350f]">
                      <ShieldAlert className="h-3 w-3 shrink-0" />
                      個人情報・機密資料は入力禁止
                    </span>
                  </div>

                  <button
                    type="button"
                    disabled={isGenerating}
                    onClick={() => handleCreateRoom()}
                    className="rpg-btn-crimson flex w-full items-center justify-center gap-2 py-2.5 text-sm font-black disabled:opacity-60"
                  >
                    <Users className="h-4 w-4 text-amber-200" />
                    {isGenerating
                      ? '魔導書解析・ボス召喚中...'
                      : 'グループを作成してボスを召喚！'}
                  </button>
                </div>
              ) : (
                <form onSubmit={handleJoinByCode} className="space-y-3 py-2">
                  <div>
                    <label className="mb-1.5 block text-xs font-black text-[#3a210d]">
                      仲間のルームコードを入力して合流
                    </label>
                    <input
                      type="text"
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value)}
                      placeholder="例: O-DB01（空欄でサンプルグループへ）"
                      className="w-full rounded-xl border-2 border-[#5c3a21] bg-[#fffaf0] px-3.5 py-2.5 font-mono text-sm font-black uppercase tracking-widest text-[#2d1807] outline-none"
                    />
                  </div>

                  {joinNotice && (
                    <div className="rounded-xl border-2 border-[#5c3a21] bg-sky-100 p-2.5 text-xs font-black text-[#1e293b]">
                      {joinNotice}
                    </div>
                  )}

                  <button
                    type="submit"
                    className="rpg-btn-gold flex w-full items-center justify-center gap-2 py-2.5 text-sm font-black"
                  >
                    <KeyRound className="h-4 w-4" />
                    このグループに参加する
                  </button>
                </form>
              )}
            </section>

            {/* 右カラム：ダークウッドの討伐手配書＆パーティ待機ロビー */}
            <section className="flex flex-col justify-between rounded-2xl border-2 border-[#a88240] bg-[#1f130a]/90 p-3.5 text-amber-50 lg:col-span-5">
              {createdRoom ? (
                <div className="flex h-full flex-col justify-between space-y-2.5">
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="rounded-lg border border-[#f0c96d] bg-emerald-700 px-2.5 py-0.5 text-[11px] font-black text-amber-50">
                        パーティ編成完了（4/4 OK）
                      </span>
                      <span className="text-[10px] font-bold text-amber-200/75">
                        元PDF破棄済み
                      </span>
                    </div>

                    {/* ボス手配書カード（専用ダンジョン背景＋透過ボス立ち絵） */}
                    <div className="rpg-ribbon-crimson relative overflow-hidden rounded-xl p-2.5">
                      <Image
                        src={getBossAssetUrls(createdRoom.boss.style).bgDungeon}
                        alt=""
                        fill
                        sizes="420px"
                        quality={70}
                        className="pointer-events-none select-none object-cover opacity-35"
                      />
                      <div className="relative z-10 flex items-center justify-between gap-2.5">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[10px] font-black text-amber-200">
                            討伐対象 ── {createdRoom.boss.title}
                          </p>
                          <h2 className="truncate text-base font-black text-white">
                            {createdRoom.boss.name}
                          </h2>
                          <div className="mt-1.5 flex flex-wrap gap-1 text-[10px] font-black">
                            <span className="rounded border border-amber-300 bg-[#2d1807]/85 px-1.5 py-0.5 text-amber-200">
                              HP {createdRoom.boss.maxHp.toLocaleString()}
                            </span>
                            <span className="rounded border border-amber-300 bg-[#2d1807]/85 px-1.5 py-0.5 text-sky-200">
                              {DIFFICULTY_META[createdRoom.difficulty].label}（
                              {createdRoom.questions.length}問）
                            </span>
                            <span className="rounded border border-amber-300 bg-[#2d1807]/85 px-1.5 py-0.5 text-emerald-200">
                              {createdRoom.format === '4choice' ? '4択' : '〇×'}・
                              {createdRoom.timeLimitSec}秒
                            </span>
                          </div>
                        </div>
                        <Image
                          src={getBossAssetUrls(createdRoom.boss.style).boss}
                          alt={createdRoom.boss.name}
                          width={68}
                          height={68}
                          className="h-16 w-16 shrink-0 object-contain drop-shadow-[0_4px_6px_rgba(0,0,0,0.7)]"
                        />
                      </div>
                    </div>

                    {/* パーティ待機メンバー */}
                    <div className="rounded-xl border-2 border-[#7c5c2d] bg-[#2c1a0d] p-2.5">
                      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-black text-amber-200">
                        <Users className="h-3.5 w-3.5" />
                        出撃パーティ
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        <div className="flex items-center justify-between rounded-lg border border-[#f0c96d] bg-[#f8edd4] px-2 py-1 text-[11px] font-black text-[#2d1807]">
                          <span className="truncate">🧑‍🎓 {profile.nickname}</span>
                          <span className="ml-1 shrink-0 rounded bg-[#781a1a] px-1.5 py-0.5 text-[9px] text-amber-100">
                            ホスト
                          </span>
                        </div>
                        {INITIAL_PARTY_BOTS.map((bot) => (
                          <div
                            key={bot.id}
                            className="flex items-center justify-between rounded-lg border border-[#694322] bg-[#3d2513] px-2 py-1 text-[11px] font-bold text-amber-50"
                          >
                            <span className="truncate">
                              {bot.avatarEmoji} {bot.name}
                            </span>
                            <span className="ml-1 shrink-0 rounded bg-emerald-600 px-1.5 py-0.5 text-[9px] font-black text-white">
                              OK
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* QRコード＆ルームコード（羊皮紙ミニプレート） */}
                    <div className="rpg-parchment flex flex-col items-center gap-2.5 p-2.5 sm:flex-row">
                      <div className="shrink-0 rounded-xl border-2 border-[#4a2c14] bg-white p-1.5">
                        <QRCodeSVG
                          value={inviteUrl || 'https://slideraid.local'}
                          size={76}
                        />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1.5 text-center sm:text-left">
                        <div>
                          <div className="text-[10px] font-black text-[#694322]">
                            ルームコード
                          </div>
                          <div className="font-mono text-xl font-black tracking-widest text-[#2d1807]">
                            {createdRoom.roomCode}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={handleCopyUrl}
                          className="rpg-btn-gold flex w-full items-center justify-center gap-1.5 px-2.5 py-1 text-xs font-black"
                        >
                          {copied ? (
                            <>
                              <Check className="h-3.5 w-3.5" />
                              URLコピー完了
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" />
                              招待URLをコピー
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* レイドにGO！ */}
                  <button
                    type="button"
                    onClick={() => {
                      playSfx('click', soundEnabled);
                      router.push(`/room/${createdRoom.roomId}`);
                    }}
                    className="rpg-btn-crimson flex w-full items-center justify-center gap-2 py-3 text-base font-black"
                  >
                    <Swords className="h-5 w-5 text-amber-200" />
                    レイドにGO！
                  </button>
                </div>
              ) : (
                <div className="flex h-full flex-col items-center justify-center py-6 text-center">
                  <div className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#f0c96d] bg-[#3a2211] text-3xl shadow-[0_4px_0_#140a04]">
                    🐉
                  </div>
                  <h2 className="mt-3 text-base font-black text-amber-100">
                    ダンジョン門前で待機中...
                  </h2>
                  <p className="mt-1.5 max-w-xs text-xs font-bold leading-relaxed text-amber-200/80">
                    左の羊皮紙ボードでPDFをセットしてグループを作成するか、「選択中の科目で即セット」を押すと、ここに討伐手配書と「レイドにGO！」が出現します。
                  </p>
                </div>
              )}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
