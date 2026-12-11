'use client';

import React, { useEffect, useMemo, useState } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Flame,
  Footprints,
  Ghost,
  MessageCircle,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Swords,
  X,
} from 'lucide-react';
import { useAppStore } from '@/lib/appStore';
import { getBossAssetUrls } from '@/lib/bossAssets';
import { playSfx } from '@/lib/sound';
import { RanchMotion, RanchWordItem } from '@/types';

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
    label: '🌿 お散歩中',
    badgeClass: 'bg-emerald-600 text-white border-emerald-200',
    desc: '牧場の草原でのんびり過ごしています（忘却曲線も安定）',
  },
  happy: {
    label: '✨ ごきげん',
    badgeClass: 'bg-amber-400 text-[#2d1807] border-[#4a2c14]',
    desc: '復習バッチリ！嬉しそうに飛び跳ねて喜んでいます',
  },
  rampage: {
    label: '🔥 3日放置・暴走中',
    badgeClass: 'bg-rose-600 text-white border-amber-300',
    desc: '記憶が薄れて暴れています！下の3問ミニ復習で鎮静化しよう',
  },
  gone: {
    label: '👻 7日放置・家出中',
    badgeClass: 'bg-slate-700 text-slate-100 border-slate-300',
    desc: '完全に忘れて家出してしまいました…3問テストで呼び戻そう！',
  },
};

export default function RanchPage() {
  const {
    monsters,
    updateMonsterState,
    reviewMonsterSuccess,
    soundEnabled,
  } = useAppStore();

  const [selectedId, setSelectedId] = useState<string>(
    monsters[0]?.id || 'mon-dragon-1'
  );
  const selectedMonster = useMemo(
    () => monsters.find((m) => m.id === selectedId) || monsters[0],
    [monsters, selectedId]
  );

  // 3問ミニ復習モーダル用ステート
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewStep, setReviewStep] = useState(0);
  const [reviewCorrect, setReviewCorrect] = useState(0);
  const [pickedAnswer, setPickedAnswer] = useState<number | null>(null);
  const [reviewFinished, setReviewFinished] = useState(false);
  const [speechIndex, setSpeechIndex] = useState(0);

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
    if (monsterWords.length <= 1 || reviewOpen) return;
    const timer = window.setInterval(() => {
      setSpeechIndex((prev) => (prev + 1) % monsterWords.length);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [monsterWords.length, reviewOpen]);

  const handleNextSpeech = () => {
    playSfx('click', soundEnabled);
    if (monsterWords.length === 0) return;
    setSpeechIndex((prev) => (prev + 1) % monsterWords.length);
  };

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

  const openReviewModal = () => {
    playSfx('click', soundEnabled);
    setReviewStep(0);
    setReviewCorrect(0);
    setPickedAnswer(null);
    setReviewFinished(false);
    setReviewOpen(true);
  };

  const reviewQuestions = selectedMonster?.weakQuestions || [];
  const activeQuestion = reviewQuestions[reviewStep];

  const handleAnswerReview = (choiceIdx: number) => {
    if (pickedAnswer !== null || !activeQuestion) return;
    setPickedAnswer(choiceIdx);
    const ok = choiceIdx === activeQuestion.correctIndex;
    if (ok) {
      setReviewCorrect((c) => c + 1);
      playSfx('correct', soundEnabled);
    } else {
      playSfx('wrong', soundEnabled);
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
      <div className="relative flex min-h-[calc(100vh-58px)] items-center justify-center overflow-hidden px-4 py-10">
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
        <div className="rpg-wood-panel relative z-10 w-full max-w-lg p-5">
          <div className="rpg-parchment space-y-4 p-6 text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#5c3a21] bg-emerald-100 text-3xl shadow-[0_2px_0_#5c3a21]">
              🌿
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
              className="rpg-btn-crimson inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-black"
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

  return (
    <div className="relative min-h-[calc(100vh-58px)] overflow-hidden px-4 py-5">
      <Image
        src="/images/bg-home-fantasy.jpg"
        alt=""
        fill
        priority
        sizes="100vw"
        quality={78}
        className="pointer-events-none select-none object-cover"
      />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/45 via-slate-950/20 to-slate-950/65" />

      <div className="relative z-10 mx-auto max-w-7xl space-y-4">
        {/* 上部ウッドヘッダー＆モンスター切替木札 */}
        <div className="rpg-wood-panel flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-amber-50">
          <div>
            <h1 className="text-xl font-black text-amber-100 sm:text-2xl">
              🌿 ボス牧場（自然サンクチュアリ）
            </h1>
            <p className="text-xs font-bold text-amber-200/80">
              倒して浄化した仲間たちが草原で暮らす場所。復習をサボると暴走や家出をしてしまいます！
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {monsters.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  setSelectedId(m.id);
                  playSfx('click', soundEnabled);
                }}
                className={`rounded-xl border-2 px-3 py-1.5 text-xs font-black transition-all ${
                  m.id === selectedMonster.id
                    ? 'border-[#fff2c2] bg-gradient-to-b from-amber-300 to-amber-500 text-[#2d1807] shadow-[0_2px_0_#1c0f05] -translate-y-0.5'
                    : 'border-[#9e7738] bg-[#4b2d16] text-amber-100 hover:bg-[#5f391d]'
                }`}
              >
                {m.state === 'rampage' && '🔥 '}
                {m.state === 'gone' && '👻 '}
                {m.name}
              </button>
            ))}
          </div>
        </div>

        <div className="grid gap-5 lg:grid-cols-12">
          {/* 左：自然豊かな 3D 箱庭牧場キャンバス */}
          <section className="rpg-wood-panel overflow-hidden lg:col-span-7">
            <div className="relative h-[400px] w-full overflow-hidden sm:h-[450px]">
              <RanchDioramaScene
                monsters={monsters}
                selectedId={selectedMonster.id}
                activeSpeech={activeSpeech}
                onNextSpeech={handleNextSpeech}
                onSelectMonster={(id) => {
                  setSelectedId(id);
                  playSfx('click', soundEnabled);
                }}
              />

              <div className="pointer-events-none absolute left-3 top-3 rounded-full border-2 border-[#f0c96d] bg-[#2a170a]/85 px-3 py-1 text-[11px] font-black text-amber-200 shadow-[0_2px_0_#140a04]">
                🖱️ ドラッグで360°回転 / ホイールでズーム / キャラをクリックして選択
              </div>
            </div>

            {/* デモ用：状態シミュレーションバー */}
            <div className="border-t-[3px] border-[#d4a64a] bg-[#241409] p-3.5 text-amber-50">
              <div className="mb-2 flex items-center justify-between text-xs font-black">
                <span>
                  🎬 {selectedMonster.name} の状態テスト（忘却曲線デモ）
                </span>
                <span className="rounded border border-[#a88240] bg-[#3a2211] px-2 py-0.5 text-[11px] text-amber-200">
                  Leitner Box {selectedMonster.leitnerBox}
                </span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <button
                  type="button"
                  onClick={() => {
                    updateMonsterState(selectedMonster.id, 'walk');
                    playSfx('click', soundEnabled);
                  }}
                  className={`flex items-center justify-center gap-1 rounded-xl border-2 py-2 text-xs font-black transition-all ${
                    selectedMonster.state === 'walk'
                      ? 'border-[#3a210d] bg-emerald-300 text-[#14532d]'
                      : 'border-[#7c5c2d] bg-[#3a2211] text-amber-100 hover:bg-[#4e2f18]'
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
                  className={`flex items-center justify-center gap-1 rounded-xl border-2 py-2 text-xs font-black transition-all ${
                    selectedMonster.state === 'happy'
                      ? 'border-[#3a210d] bg-amber-300 text-[#2d1807]'
                      : 'border-[#7c5c2d] bg-[#3a2211] text-amber-100 hover:bg-[#4e2f18]'
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  喜びジャンプ
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updateMonsterState(selectedMonster.id, 'rampage');
                    playSfx('wrong', soundEnabled);
                  }}
                  className={`flex items-center justify-center gap-1 rounded-xl border-2 py-2 text-xs font-black transition-all ${
                    selectedMonster.state === 'rampage'
                      ? 'border-amber-200 bg-rose-600 text-white'
                      : 'border-[#7c5c2d] bg-[#3a2211] text-amber-100 hover:bg-[#4e2f18]'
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
                  className={`flex items-center justify-center gap-1 rounded-xl border-2 py-2 text-xs font-black transition-all ${
                    selectedMonster.state === 'gone'
                      ? 'border-slate-200 bg-slate-500 text-white'
                      : 'border-[#7c5c2d] bg-[#3a2211] text-amber-100 hover:bg-[#4e2f18]'
                  }`}
                >
                  <Ghost className="h-3.5 w-3.5" />
                  7日放置(家出)
                </button>
              </div>
            </div>
          </section>

          {/* 右：羊皮紙モンスター詳細 & 3問復習鎮静化 */}
          <section className="rpg-wood-panel p-3 lg:col-span-5">
            <div className="rpg-parchment flex h-full flex-col justify-between p-5">
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-2 border-b-2 border-[#c5a467] pb-4">
                  <div className="flex items-center gap-3">
                    <div
                      className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-2xl border-2 border-[#4a2c14] bg-[#fffaf0] p-1 ${
                        selectedMonster.state === 'gone'
                          ? 'opacity-45 grayscale'
                          : ''
                      }`}
                    >
                      <Image
                        src={getBossAssetUrls(selectedMonster.style).chibi}
                        alt={selectedMonster.name}
                        width={64}
                        height={64}
                        className="h-14 w-14 object-contain"
                      />
                    </div>
                    <div>
                      <span className="text-[11px] font-black text-[#78350f]">
                        {selectedMonster.title}
                      </span>
                      <h2 className="text-2xl font-black text-[#2d1807]">
                        {selectedMonster.name}
                      </h2>
                      <p className="mt-0.5 text-xs font-bold text-[#694322]">
                        📚 {selectedMonster.lectureTitle}
                      </p>
                    </div>
                  </div>
                  <span
                    className={`rounded-xl border-2 px-3 py-1 text-xs font-black ${badge.badgeClass}`}
                  >
                    {badge.label}
                  </span>
                </div>

                <div className="rounded-xl border-2 border-[#7c4d21] bg-[#fffaf0] p-3 text-xs font-bold text-[#3a210d]">
                  {badge.desc}
                </div>

                {/* 牧場で話す重要ワード（吹き出し＋ワード一覧） */}
                {activeSpeech && (
                  <div className="space-y-2 rounded-2xl border-2 border-[#7c4d21] bg-[#fffaf0] p-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="flex items-center gap-1.5 text-sm font-black text-[#2d1807]">
                        <MessageCircle className="h-4 w-4 text-amber-700" />
                        牧場で話す重要ワード
                      </h3>
                      {monsterWords.length > 1 && (
                        <button
                          type="button"
                          onClick={handleNextSpeech}
                          className="inline-flex items-center gap-1 rounded-lg border border-[#9e7738] bg-amber-100 px-2 py-1 text-[11px] font-black text-[#4a2c14] transition hover:bg-amber-200"
                        >
                          <RefreshCw className="h-3 w-3" />
                          次のワード
                        </button>
                      )}
                    </div>

                    <div
                      className={`rounded-xl border-2 p-2.5 text-xs ${
                        selectedMonster.state === 'rampage'
                          ? 'border-rose-500 bg-rose-50'
                          : selectedMonster.state === 'gone'
                          ? 'border-slate-400 bg-slate-100'
                          : 'border-amber-400 bg-amber-50/70'
                      }`}
                    >
                      <span
                        className={`inline-block rounded-md px-2 py-0.5 text-[11px] font-black ${
                          selectedMonster.state === 'rampage'
                            ? 'bg-rose-600 text-white'
                            : selectedMonster.state === 'gone'
                            ? 'bg-slate-600 text-white'
                            : 'bg-[#7c4d21] text-amber-100'
                        }`}
                      >
                        【{activeSpeech.word}】
                      </span>
                      <p className="mt-1.5 font-bold leading-relaxed text-[#2d1807]">
                        「{activeSpeech.line}」
                      </p>
                    </div>

                    {monsterWords.length > 1 && (
                      <div className="flex flex-wrap gap-1.5 pt-0.5">
                        {monsterWords.map((item, idx) => (
                          <button
                            key={`${item.word}-${idx}`}
                            type="button"
                            onClick={() => {
                              setSpeechIndex(idx);
                              playSfx('click', soundEnabled);
                            }}
                            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-black transition ${
                              idx === activeWordIndex
                                ? 'border-[#3a210d] bg-amber-300 text-[#2d1807]'
                                : 'border-[#c5a467] bg-white text-[#5c3a21] hover:bg-amber-100'
                            }`}
                          >
                            {item.word}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* 3行要点まとめ */}
                <div>
                  <h3 className="flex items-center gap-1.5 text-sm font-black text-[#2d1807]">
                    <BookOpen className="h-4 w-4 text-[#8f1d1d]" />
                    3行要点チートシート
                  </h3>
                  <ul className="mt-2 space-y-2">
                    {selectedMonster.keyPoints.map((kp, i) => (
                      <li
                        key={i}
                        className="rounded-xl border-2 border-[#7c4d21] bg-[#fffaf0] px-3 py-2 text-xs font-bold text-[#2d1807]"
                      >
                        {i + 1}. {kp}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="mt-5 space-y-2 border-t-2 border-[#c5a467] pt-4">
                {selectedMonster.state === 'rampage' && (
                  <div className="flex items-center gap-2 text-xs font-black text-rose-700">
                    <AlertTriangle className="h-4 w-4" />
                    <span>放置ペナルティ発生中！3問ミニ復習でなだめよう！</span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={openReviewModal}
                  className={`flex w-full items-center justify-center gap-2 py-3.5 text-sm font-black ${
                    selectedMonster.state === 'rampage' ||
                    selectedMonster.state === 'gone'
                      ? 'rpg-btn-crimson'
                      : 'rpg-btn-forest'
                  }`}
                >
                  <RotateCcw className="h-4 w-4" />
                  {selectedMonster.state === 'rampage'
                    ? '🔥 3問復習で暴走を鎮静化する (+80 単位Pt)'
                    : selectedMonster.state === 'gone'
                    ? '👻 3問テストで呼び戻す (+80 単位Pt)'
                    : '✨ 3問ミニ復習でなでなでする (+80 単位Pt)'}
                </button>
              </div>
            </div>
          </section>
        </div>
      </div>

      {/* 3問ミニ復習モーダル（羊皮紙RPGデザイン） */}
      {reviewOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4">
          <div className="rpg-wood-panel w-full max-w-xl p-3">
            <div className="rpg-parchment p-6">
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
                  className="rounded-lg border-2 border-[#4a2c14] bg-white p-1.5 text-[#2d1807]"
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
                      ✨ お見事！{selectedMonster.name} はすっかり落ち着いて「ごきげん」になりました！（+80 単位Pt 獲得）
                    </p>
                  ) : (
                    <p className="rounded-xl border-2 border-rose-700 bg-rose-100 p-3 text-sm font-black text-rose-900">
                      惜しい！2問以上正解すると鎮静化できます。要点を見直してもう一回チャレンジ！
                    </p>
                  )}
                  <button
                    type="button"
                    onClick={() => setReviewOpen(false)}
                    className="rpg-btn-gold w-full py-3 text-sm font-black"
                  >
                    牧場に戻る
                  </button>
                </div>
              ) : activeQuestion ? (
                <div className="mt-4 space-y-4">
                  <div className="rounded-xl border-2 border-[#7c4d21] bg-[#fffaf0] p-3.5">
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
                          className={`w-full rounded-xl border-2 px-4 py-2.5 text-left text-xs font-black shadow-[0_2px_0_#2d1807] transition-colors ${cls}`}
                        >
                          {idx + 1}. {ch}
                        </button>
                      );
                    })}
                  </div>

                  {pickedAnswer !== null && (
                    <div className="space-y-3">
                      <div className="rounded-xl border-2 border-[#7c4d21] bg-amber-100 p-3 text-xs font-bold text-[#2d1807]">
                        💡 根拠: {activeQuestion.evidence}
                      </div>
                      <button
                        type="button"
                        onClick={handleNextReview}
                        className="rpg-btn-gold w-full py-2.5 text-sm font-black"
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
    </div>
  );
}
