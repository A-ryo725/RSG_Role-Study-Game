'use client';
import { useEffect, useState } from 'react';
import { useAppStore } from '@/lib/appStore';
import type { OnlineWallet } from '../onlineItems';
import { subscribeOnlineInventory } from './rooms';

export function useOnlineWallet() {
  const { profile, firebaseEnabled, isLoggedIn } = useAppStore();
  const [state, setState] = useState<{ uid: string; wallet: OnlineWallet | null; error: string }>({ uid: '', wallet: null, error: '' });
  useEffect(() => {
    setState({ uid: profile.uid, wallet: null, error: '' });
    if (!firebaseEnabled || !isLoggedIn) return;
    return subscribeOnlineInventory(profile.uid,
      wallet => setState({ uid: profile.uid, wallet, error: '' }),
      () => setState({ uid: profile.uid, wallet: null, error: 'オンラインの残高・所持数を読み取れません。' }));
  }, [profile.uid, firebaseEnabled, isLoggedIn]);
  return state.uid === profile.uid ? state : { uid: profile.uid, wallet: null, error: '' };
}
