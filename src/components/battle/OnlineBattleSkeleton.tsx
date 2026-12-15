/**
 * オンラインバトル画面の読み込み・接続中に出す枠だけの画面。
 * 白い画面を挟まないよう、バトル画面と同じ配置（左にステージ・下に味方HPの帯、右に問題の列）を先に出す。
 */
export function OnlineBattleSkeleton() {
  return (
    <div className="fixed inset-0 z-[5] flex flex-col bg-slate-900 p-2 sm:p-3 pl:p-1" role="status" aria-label="バトル画面を読み込んでいます">
      <div className="rpg-wood-panel mx-auto flex min-h-0 w-full max-w-6xl flex-1 flex-col overflow-hidden bg-[#1b120b] two:max-w-7xl two:flex-row">
        <div className="flex min-h-0 flex-1 flex-col two:min-w-0">
          <div className="flex flex-1 items-center justify-center bg-[#121423] text-xs font-black text-slate-300">
            バトルの準備中…
          </div>
          <div className="h-12 shrink-0 bg-[#0d0f1a] sm:h-[4.5rem]" />
          <div className="h-14 shrink-0 border-y-[3px] border-[#d4a64a] bg-gradient-to-b from-[#432815] to-[#2b180b]" />
        </div>
        <div className="stone-checker min-h-[40%] shrink-0 two:w-[46%] two:border-l-[3px] two:border-[#d4a64a] pl:w-[57%]" />
      </div>
    </div>
  );
}
