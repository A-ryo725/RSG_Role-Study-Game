'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import {
  AlertTriangle,
  Backpack,
  Check,
  Edit3,
  Flame,
  KeyRound,
  Save,
  ShieldAlert,
  Sparkles,
  Swords,
  Trophy,
  X,
} from 'lucide-react';
import { useAppStore } from '@/lib/appStore';
import { getBossAssetUrls } from '@/lib/bossAssets';
import { playSfx } from '@/lib/sound';

export default function HomePage() {
  const {
    authMode,
    profile,
    upgradeGuestToAccount,
    updateNickname,
    helperItems,
    buyHelperItem,
    monsters,
    soundEnabled,
  } = useAppStore();

  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(profile.nickname);
  const [activeModal, setActiveModal] = useState<'shop' | 'safety' | 'save' | null>(null);
  const [purchaseToast, setPurchaseToast] = useState<string | null>(null);

  const [upgradeName, setUpgradeName] = useState('');
  const [upgradePass, setUpgradePass] = useState('');
  const [upgradeMsg, setUpgradeMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const rampageMonsters = monsters.filter((m) => m.state === 'rampage');
  const goneMonsters = monsters.filter((m) => m.state === 'gone');
  const hasAlert = rampageMonsters.length > 0 || goneMonsters.length > 0;

  const handleSaveName = (e: React.FormEvent) => {
    e.preventDefault();
    updateNickname(draftName);
    setEditing(false);
    playSfx('correct', soundEnabled);
  };

  const handleBuy = (itemId: string, itemName: string) => {
    const ok = buyHelperItem(itemId);
    if (ok) {
      playSfx('heal', soundEnabled);
      setPurchaseToast(`「${itemName}」を入手しました！`);
    } else {
      playSfx('wrong', soundEnabled);
      setPurchaseToast('単位Ptが足りません！レイドや復習で稼ごう！');
    }
    setTimeout(() => setPurchaseToast(null), 2600);
  };

  const handleUpgradeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const res = upgradeGuestToAccount(upgradeName, upgradePass);
    if (!res.ok) {
      playSfx('wrong', soundEnabled);
      setUpgradeMsg({ ok: false, text: res.error || '登録に失敗しました。' });
      return;
    }
    playSfx('heal', soundEnabled);
    setUpgradeMsg({
      ok: true,
      text: '牧場モンスター＆単位Ptをアカウントに保存しました！',
    });
  };

  return (
    <div className="relative flex min-h-[calc(100vh-58px)] flex-col justify-between overflow-hidden">
      <Image
        src="/images/bg-home-fantasy.jpg"
        alt=""
        fill
        priority
        sizes="100vw"
        quality={78}
        className="pointer-events-none select-none object-cover"
      />
      {/* 自然背景の視認性を高める柔らかな上下シェード */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-b from-slate-950/35 via-transparent to-slate-950/55" />

      {/* ========================================= */}
      {/* 上段HUD：左上プレイヤープレート ＋ 右上イベント告知 */}
      {/* ========================================= */}
      <div className="relative z-10 mx-auto flex w-full max-w-7xl flex-col justify-between gap-4 px-4 pt-4 md:flex-row md:items-start">
        {/* 左上：木枠プレイヤー情報 ＋ えんじ垂れ幕戦績 */}
        <div className="space-y-2">
          <div className="rpg-wood-panel flex items-center gap-3 px-4 py-2.5 text-amber-50">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border-2 border-[#f0c96d] bg-gradient-to-b from-sky-300 to-sky-500 text-2xl shadow-[0_2px_0_#1c0f05]">
              🧑‍🎓
            </div>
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

              {editing ? (
                <form onSubmit={handleSaveName} className="mt-1 flex items-center gap-1.5">
                  <input
                    type="text"
                    value={draftName}
                    onChange={(e) => setDraftName(e.target.value)}
                    maxLength={16}
                    className="w-36 rounded-lg border-2 border-[#f0c96d] bg-[#fffaf0] px-2 py-0.5 text-xs font-black text-[#2d1807] outline-none"
                    autoFocus
                  />
                  <button
                    type="submit"
                    className="rpg-btn-gold flex items-center gap-0.5 px-2 py-0.5 text-[11px] font-black"
                  >
                    <Check className="h-3 w-3" />
                    保存
                  </button>
                </form>
              ) : (
                <div className="mt-0.5 flex items-center gap-2">
                  <h1 className="truncate text-lg font-black text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">
                    {profile.nickname}
                  </h1>
                  <button
                    type="button"
                    onClick={() => {
                      setDraftName(profile.nickname);
                      setEditing(true);
                    }}
                    className="rounded-md border border-[#b9934c] bg-[#4a2c14] px-1.5 py-0.5 text-[10px] font-black text-amber-200 hover:bg-[#613b1c]"
                    title="ニックネーム変更"
                  >
                    <Edit3 className="inline h-3 w-3" />
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* 垂れ幕風戦績ステータス */}
          <div className="flex flex-wrap gap-2">
            <div className="rpg-ribbon-crimson rounded-b-xl rounded-t-sm px-3.5 py-1.5 text-xs font-black text-amber-50">
              <Flame className="mr-1 inline h-3.5 w-3.5 text-amber-300" />
              連続防衛 <span className="text-sm text-amber-300">{profile.streakDays}</span> 日
            </div>
            <div className="rpg-ribbon-crimson rounded-b-xl rounded-t-sm px-3.5 py-1.5 text-xs font-black text-amber-50">
              <Trophy className="mr-1 inline h-3.5 w-3.5 text-amber-300" />
              討伐ボス <span className="text-sm text-amber-300">{profile.totalVictories}</span> 体
            </div>
          </div>
        </div>

        {/* 右上：イベント風バナー（暴走アラート or レイド開催告知） */}
        <div className="flex flex-col items-end gap-2">
          {hasAlert ? (
            <Link
              href="/ranch"
              onClick={() => playSfx('click', soundEnabled)}
              className="rpg-ribbon-crimson flex max-w-md items-center gap-3 rounded-xl px-4 py-2.5 text-white transition-transform hover:-translate-y-0.5"
            >
              <AlertTriangle className="h-6 w-6 shrink-0 animate-pulse text-amber-300" />
              <div className="text-left">
                <div className="text-[11px] font-black text-amber-300">
                  緊急クエスト：牧場モンスター異変！
                </div>
                <div className="text-xs font-black">
                  {rampageMonsters.length > 0 && `暴走 ${rampageMonsters.length}体 `}
                  {goneMonsters.length > 0 && `家出 ${goneMonsters.length}体 `}
                  ── 3問復習で鎮静化しよう →
                </div>
              </div>
            </Link>
          ) : (
            <Link
              href="/raid"
              onClick={() => playSfx('click', soundEnabled)}
              className="rpg-wood-panel flex max-w-md items-center gap-3 px-4 py-2.5 text-amber-50 transition-transform hover:-translate-y-0.5"
            >
              <span className="text-2xl">📜</span>
              <div>
                <div className="text-[11px] font-black text-amber-300">
                  単位防衛レイド開催中！
                </div>
                <div className="text-xs font-bold text-amber-50">
                  講義PDFからボスを召喚して仲間と討伐しよう →
                </div>
              </div>
            </Link>
          )}
        </div>
      </div>

      {/* ========================================= */}
      {/* 中央草原エリア：光の魔法陣に並んだ仲間モンスター */}
      {/* ========================================= */}
      <div className="relative z-10 mx-auto my-auto flex w-full max-w-5xl flex-col items-center justify-center px-4 py-8">
        {monsters.length === 0 ? (
          <div className="rpg-wood-panel w-full max-w-lg p-4">
            <div className="rpg-parchment space-y-3 p-6 text-center">
              <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full border-2 border-[#5c3a21] bg-amber-100 text-3xl shadow-[0_2px_0_#5c3a21]">
                🌱
              </div>
              <h2 className="text-lg font-black text-[#2d1807]">
                まだ仲間のモンスターがいません
              </h2>
              <p className="text-xs font-bold leading-relaxed text-[#5c3a21]">
                講義資料（PDF / PPTX / PNG）から単位ボスを召喚して討伐・浄化すると、ちびモンスターになってこの草原と牧場に集まります！
              </p>
              <Link
                href="/raid"
                onClick={() => playSfx('click', soundEnabled)}
                className="rpg-btn-crimson inline-flex items-center justify-center gap-2 px-6 py-3 text-sm font-black"
              >
                <Swords className="h-4 w-4 text-amber-200" />
                最初のレイドへ出撃する
              </Link>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-3 rounded-full border-2 border-[#f0c96d] bg-[#2a170a]/80 px-4 py-1 text-xs font-black text-amber-200 shadow-[0_3px_0_rgba(0,0,0,0.6)]">
              ✨ 仲間の牧場モンスターたち（クリックで3D牧場へ）
            </div>

            <div className="grid w-full grid-cols-2 gap-4 sm:grid-cols-4 sm:gap-6">
              {monsters.slice(0, 4).map((m, idx) => {
                const isRampage = m.state === 'rampage';
                const isGone = m.state === 'gone';
                return (
                  <Link
                    key={m.id}
                    href="/ranch"
                    onClick={() => playSfx('click', soundEnabled)}
                    className="group flex flex-col items-center text-center"
                  >
                    {/* 浮遊キャラ＋状態バッジ */}
                    <div
                      className="animate-float-slow relative flex flex-col items-center"
                      style={{ animationDelay: `${idx * 0.35}s` }}
                    >
                      <span
                        className={`mb-1 rounded-full border-2 border-[#2d1807] px-2.5 py-0.5 text-[10px] font-black shadow-[0_2px_0_#1c0f05] ${
                          isRampage
                            ? 'bg-rose-500 text-white'
                            : isGone
                            ? 'bg-slate-600 text-slate-100'
                            : m.state === 'happy'
                            ? 'bg-amber-300 text-[#2d1807]'
                            : 'bg-emerald-300 text-[#2d1807]'
                        }`}
                      >
                        {isRampage
                          ? '🔥 暴走中'
                          : isGone
                          ? '👻 家出中'
                          : m.state === 'happy'
                          ? '✨ ごきげん'
                          : '🌿 お散歩'}
                      </span>

                      <div
                        className={`relative flex h-24 w-24 items-center justify-center transition-transform group-hover:scale-110 ${
                          isGone ? 'opacity-45 grayscale' : ''
                        }`}
                      >
                        <Image
                          src={getBossAssetUrls(m.style).chibi}
                          alt={m.name}
                          width={96}
                          height={96}
                          className="h-24 w-24 object-contain drop-shadow-[0_6px_6px_rgba(15,23,42,0.55)]"
                        />
                      </div>
                    </div>

                    {/* 足元の黄金魔法陣リング */}
                    <div className="rpg-magic-ring -mt-3 h-6 w-28" />

                    {/* 名前木札プレート */}
                    <div className="mt-1.5 rounded-lg border-2 border-[#d4a64a] bg-[#2a170a]/90 px-3 py-0.5 text-xs font-black text-amber-100 shadow-[0_2px_0_#140a04]">
                      {m.name}
                    </div>
                  </Link>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* ========================================= */}
      {/* 下段HUD：左下メダリオンボタン ＋ 右下大型エンブレムボタン */}
      {/* ========================================= */}
      <div className="relative z-10 mx-auto flex w-full max-w-7xl flex-wrap items-end justify-between gap-4 px-4 pb-5">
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
            <div className="rpg-medallion flex h-14 w-14 items-center justify-center text-amber-200">
              <Backpack className="h-6 w-6" />
            </div>
            <span className="rounded-md border border-[#d4a64a] bg-[#2a170a]/90 px-2 py-0.5 text-[11px] font-black text-amber-100">
              交換所
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              playSfx('click', soundEnabled);
              setActiveModal('safety');
            }}
            className="flex flex-col items-center gap-1 group"
          >
            <div className="rpg-medallion flex h-14 w-14 items-center justify-center text-sky-200">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <span className="rounded-md border border-[#d4a64a] bg-[#2a170a]/90 px-2 py-0.5 text-[11px] font-black text-amber-100">
              安心ガイド
            </span>
          </button>

          {authMode === 'guest' && (
            <button
              type="button"
              onClick={() => {
                playSfx('click', soundEnabled);
                setActiveModal('save');
              }}
              className="relative flex flex-col items-center gap-1 group"
            >
              <span className="absolute -right-1 -top-1 z-10 flex h-5 w-5 items-center justify-center rounded-full border-2 border-[#2d1807] bg-rose-500 text-[10px] font-black text-white">
                !
              </span>
              <div className="rpg-medallion flex h-14 w-14 items-center justify-center text-emerald-300">
                <Save className="h-6 w-6" />
              </div>
              <span className="rounded-md border border-[#d4a64a] bg-rose-700 px-2 py-0.5 text-[11px] font-black text-white">
                データ保存
              </span>
            </button>
          )}
        </div>

        {/* 右下：2つのメイン冒険エンブレムボタン */}
        <div className="flex flex-wrap items-center gap-3">
          <Link
            href="/ranch"
            onClick={() => playSfx('click', soundEnabled)}
            className="rpg-btn-forest flex items-center gap-2.5 px-6 py-3.5 text-base font-black"
          >
            <Sparkles className="h-5 w-5 text-amber-200" />
            <span>ボス牧場</span>
          </Link>

          <Link
            href="/raid"
            onClick={() => playSfx('click', soundEnabled)}
            className="rpg-btn-crimson flex items-center gap-2.5 px-7 py-3.5 text-lg font-black"
          >
            <Swords className="h-6 w-6 text-amber-200" />
            <span>レイド出撃</span>
          </Link>
        </div>
      </div>

      {/* ========================================= */}
      {/* モーダル1：単位Pt 交換所（お助けアイテム） */}
      {/* ========================================= */}
      {activeModal === 'shop' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="rpg-wood-panel w-full max-w-2xl p-3">
            <div className="rpg-parchment p-5">
              <div className="flex items-center justify-between border-b-2 border-[#c5a467] pb-3">
                <div>
                  <span className="text-[11px] font-black text-[#8f1d1d]">
                    ギルド補給所（サブ機能）
                  </span>
                  <h2 className="text-xl font-black text-[#2d1807]">
                    単位Pt 交換所 ── 所持: {profile.unitPoints.toLocaleString()} Pt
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

              {purchaseToast && (
                <div className="mt-3 rounded-xl border-2 border-[#4a2c14] bg-amber-200 px-3 py-2 text-xs font-black text-[#2d1807]">
                  ✨ {purchaseToast}
                </div>
              )}

              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                {helperItems.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col justify-between rounded-xl border-2 border-[#7c4d21] bg-[#fffaf0] p-3.5"
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-2xl">{item.icon}</span>
                        <span className="rounded border border-[#7c4d21] bg-amber-100 px-2 py-0.5 text-[11px] font-black">
                          所持 {item.owned}
                        </span>
                      </div>
                      <h3 className="mt-2 text-sm font-black">{item.name}</h3>
                      <p className="mt-1 text-[11px] font-bold text-[#694322]">
                        {item.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleBuy(item.id, item.name)}
                      className="rpg-btn-gold mt-3 w-full py-2 text-xs font-black"
                    >
                      {item.cost} Pt で交換
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ========================================= */}
      {/* モーダル2：安心利用ガイド */}
      {/* ========================================= */}
      {activeModal === 'safety' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="rpg-wood-panel w-full max-w-md p-3">
            <div className="rpg-parchment space-y-3 p-5">
              <div className="flex items-center justify-between border-b-2 border-[#c5a467] pb-2">
                <h2 className="flex items-center gap-1.5 text-lg font-black">
                  <ShieldAlert className="h-5 w-5 text-amber-700" />
                  安心利用のお願い
                </h2>
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="rounded-lg border-2 border-[#4a2c14] bg-white p-1"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <ul className="space-y-2 text-xs font-bold leading-relaxed text-[#3a210d]">
                <li>
                  • ニックネーム・合言葉・アップロードPDFに、本名・学籍番号・パスワードなどの個人情報を入れないでください。
                </li>
                <li>
                  • 講義PDFはクイズ・ボス生成完了後に即削除され、サーバーに永続保存されません。
                </li>
                <li>
                  • 現在のモード：
                  <span className="font-black text-[#8f1d1d]">
                    {authMode === 'account' ? 'アカウント保存モード' : 'ゲスト利用中'}
                  </span>
                </li>
              </ul>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="rpg-btn-gold w-full py-2.5 text-xs font-black"
              >
                閉じる
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ========================================= */}
      {/* モーダル3：ゲスト→アカウント保存昇格 */}
      {/* ========================================= */}
      {activeModal === 'save' && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4">
          <div className="rpg-wood-panel w-full max-w-md p-3">
            <div className="rpg-parchment space-y-4 p-5">
              <div className="flex items-center justify-between border-b-2 border-[#c5a467] pb-2">
                <h2 className="flex items-center gap-1.5 text-lg font-black">
                  <Save className="h-5 w-5 text-emerald-700" />
                  牧場データをアカウント保存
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
                ニックネームと合言葉（4文字以上）を決めることで、今の牧場モンスターや単位Ptを引き継いだまま保存アカウントへ切り替えられます。
              </p>
              <form onSubmit={handleUpgradeSubmit} className="space-y-3">
                <input
                  type="text"
                  value={upgradeName}
                  onChange={(e) => setUpgradeName(e.target.value)}
                  maxLength={16}
                  placeholder="ニックネーム（本名NG）"
                  className="w-full rounded-xl border-2 border-[#5c3a21] bg-[#fffaf0] px-3 py-2 text-sm font-black outline-none"
                />
                <div className="flex items-center rounded-xl border-2 border-[#5c3a21] bg-[#fffaf0] px-3 py-2">
                  <KeyRound className="mr-2 h-4 w-4 text-[#694322]" />
                  <input
                    type="password"
                    value={upgradePass}
                    onChange={(e) => setUpgradePass(e.target.value)}
                    maxLength={24}
                    placeholder="合言葉（4文字以上）"
                    className="w-full bg-transparent text-sm font-black outline-none"
                  />
                </div>
                {upgradeMsg && (
                  <p
                    className={`text-xs font-black ${
                      upgradeMsg.ok ? 'text-emerald-800' : 'text-rose-700'
                    }`}
                  >
                    {upgradeMsg.text}
                  </p>
                )}
                <button
                  type="submit"
                  className="rpg-btn-crimson w-full py-3 text-sm font-black"
                >
                  この内容で牧場を保存する
                </button>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
