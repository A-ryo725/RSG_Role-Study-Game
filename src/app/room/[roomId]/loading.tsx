import { OnlineBattleSkeleton } from '@/components/battle/OnlineBattleSkeleton';

// バトル画面へ移る間に白い画面を挟まないよう、バトル画面の枠を先に出す
export default function Loading() {
  return <OnlineBattleSkeleton />;
}
