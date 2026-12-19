'use client';
import { useEffect, useState } from 'react';
import { useAppStore } from '@/lib/appStore';
import type { RanchMonster } from '@/types';
import { ONLINE_RANCH_LIMIT, subscribeSharedOnlineRanch } from './rooms';

export function useOnlineRanch() {
  const { profile, firebaseEnabled, isLoggedIn } = useAppStore();
  const [state, setState] = useState<{ uid: string; monsters: RanchMonster[]; loading: boolean; error: string }>({ uid: '', monsters: [], loading: true, error: '' });
  useEffect(() => {
    let active = true;
    if (!firebaseEnabled || !isLoggedIn || !profile.uid) {
      setState({ uid: profile.uid, monsters: [], loading: false, error: '' });
      return;
    }
    try {
      const stop = subscribeSharedOnlineRanch(profile.uid, (snap) => {
        if (active) setState({ uid: profile.uid, ...snap });
      });
      return () => { active = false; stop(); };
    } catch {
      setState({ uid: profile.uid, monsters: [], loading: false, error: 'オンライン牧場を読み取れません。接続とFirestoreルールを確認してください。' });
      return;
    }
  }, [profile.uid, firebaseEnabled, isLoggedIn]);
  return state.uid === profile.uid ? state : { uid: profile.uid, monsters: [], loading: true, error: '' };
}

export function useRanchOverview() {
  const { monsters, loading, error } = useOnlineRanch();
  const notice = loading ? 'オンラインの討伐記録を読み込み中…'
    : error ? 'オンラインの記録を取得できないため、ソロの記録のみ表示しています。'
    : monsters.length === ONLINE_RANCH_LIMIT ? `オンラインは更新の新しい${ONLINE_RANCH_LIMIT}件を集計しています。` : '';
  return { online: monsters, notice };
}

export function ranchHref(id: string) {
  return `/ranch?monster=${encodeURIComponent(id)}`;
}
