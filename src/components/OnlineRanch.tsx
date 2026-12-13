'use client';
import React, { useState } from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { getBossAssetUrls } from '@/lib/bossAssets';
import type { RanchMonster } from '@/types';

const Diorama = dynamic(() => import('./three/RanchDioramaScene').then(mod => mod.RanchDioramaScene), {
  ssr: false, loading: () => <p className="p-8 text-center font-bold">3D牧場を読み込んでいます…</p>,
});
class SceneBoundary extends React.Component<{ children: React.ReactNode; onError: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError(); }
  render() { return this.state.failed ? null : this.props.children; }
}

export function OnlineRanch({ monsters, loading, error, initialId }: { monsters: RanchMonster[]; loading: boolean; error: string; initialId: string }) {
  const [selectedId, setSelectedId] = useState(initialId);
  const [mode, setMode] = useState<'3d' | '2d'>('3d');
  const [showAnswers, setShowAnswers] = useState(false);
  const selected = selectedId ? monsters.find(m => m.id === selectedId) : monsters[0];
  function select(id: string) { setSelectedId(id); setShowAnswers(false); }
  // 3Dモデルの配置枠を超える場合も、選んだ仲間は必ずシーンへ入れる。
  const visible = selected ? [selected, ...monsters.filter(m => m.id !== selected.id)].slice(0, 5) : [];
  return <main className="mx-auto max-w-6xl space-y-4 p-4 text-[#2d1807]" aria-label="オンライン牧場">
    <header className="rpg-wood-panel space-y-2 p-5 text-amber-50">
      <h1 className="text-2xl font-black">オンライン討伐の仲間たち</h1>
      <p>同じアカウントでログインすると、迎えた仲間と復習カードを共有できます。</p>
    </header>
    {error ? <p role="alert" className="rounded-xl bg-rose-100 p-5 text-rose-950">{error}</p> : loading ? <p role="status" className="rpg-parchment p-5">仲間を読み込んでいます…</p> : !selected ? <section className="rpg-parchment space-y-4 p-6">
      {selectedId ? <>
        <h2 className="text-lg font-black">指定した仲間が一覧に見つかりません</h2>
        <Link href="/ranch?source=online" className="underline">オンラインの仲間一覧へ</Link>
      </> : <>
      <h2 className="text-lg font-black">オンラインの仲間はまだいません</h2>
      <p>オンラインレイドに勝利すると、講義のボスが仲間になります。</p>
      <Link href="/raid" className="rpg-btn-gold inline-block px-5 py-3">レイド準備へ</Link>
      </>}
    </section> : <>
      <section className="rpg-parchment space-y-3 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-black">{selected.name} · {selected.lectureTitle}</h2><button className="rpg-btn-gold px-3 py-2 text-sm" onClick={() => setMode(mode === '3d' ? '2d' : '3d')}>{mode === '3d' ? '2D表示へ' : '3D表示へ'}</button></div>
        <div className="relative h-[48vh] min-h-[300px] overflow-hidden rounded-xl bg-gradient-to-b from-sky-200 to-emerald-100" aria-label="オンライン牧場ステージ">
          {mode === '3d' ? <SceneBoundary onError={() => setMode('2d')}><Diorama monsters={visible} selectedId={selected.id} onSelectMonster={select} activeSpeech={selected.ranchWords?.[0]} /></SceneBoundary> : <Image src={getBossAssetUrls(selected.style).chibi} alt={selected.name} fill sizes="80vw" className="object-contain p-8" />}
        </div>
        <p className="font-bold">討伐 {selected.defeatCount}回 · クラウド保存済み</p>
        <div className="flex flex-wrap gap-2" aria-label="オンラインの仲間一覧">{monsters.map(monster => <button key={monster.id} aria-pressed={selected.id === monster.id} className={`rounded-lg border-2 px-3 py-2 text-sm font-bold ${selected.id === monster.id ? 'border-amber-600 bg-amber-200' : 'border-[#c5a467] bg-white'}`} onClick={() => select(monster.id)}>{monster.name} · {monster.lectureTitle}</button>)}</div>
        {monsters.length === 100 && <p className="text-xs">更新の新しい100件を表示しています。</p>}
      </section>
      <section className="rpg-parchment space-y-4 p-5" aria-label="オンライン復習カード">
        <h2 className="text-xl font-black">自分の復習カード</h2>
        <p className="text-sm">間違えた問題を優先して最大3問を保存します。全問正解の場合は出題済みの問題です。</p>
        <button className="rpg-btn-gold px-4 py-2" aria-expanded={showAnswers} onClick={() => setShowAnswers(!showAnswers)}>{showAnswers ? '解答を隠す' : '解答・解説を確認'}</button>
        {selected.weakQuestions.map((q, index) => <article key={q.questionId} className="space-y-2 rounded-lg border-2 border-[#c5a467] bg-white/70 p-4">
          <h3 className="font-bold">{index + 1}. {q.prompt}</h3><p className="text-xs">p.{q.pageNumber}</p>
          <ol className="list-inside list-decimal text-sm">{q.choices.map((choice, i) => <li key={i}>{choice}</li>)}</ol>
          {showAnswers && <div className="rounded-lg bg-emerald-100 p-3 text-sm"><p className="font-bold">正解：{q.choices[q.correctIndex]}</p><p>{q.evidence}</p></div>}
        </article>)}
      </section>
    </>}
  </main>;
}
