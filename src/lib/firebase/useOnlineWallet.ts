'use client';
import { useEffect, useState } from 'react';
import { useAppStore } from '@/lib/appStore';
import type { OnlineWallet } from '../onlineItems';
import { subscribeOnlineInventory } from './rooms';

type WalletSnap = { wallet: OnlineWallet | null; error: string };
type WalletListener = (snap: WalletSnap) => void;

interface SharedWalletChannel {
  snapshot: WalletSnap | null;
  listeners: Set<WalletListener>;
  stop: () => void;
}

const walletChannels = new Map<string, SharedWalletChannel>();

function subscribeSharedWallet(uid: string, listener: WalletListener): () => void {
  let channel = walletChannels.get(uid);
  if (!channel) {
    const created: SharedWalletChannel = {
      snapshot: null,
      listeners: new Set(),
      stop: () => {},
    };
    const emit = (next: WalletSnap) => {
      created.snapshot = next;
      created.listeners.forEach((cb) => cb(next));
    };
    created.stop = subscribeOnlineInventory(
      uid,
      (wallet) => emit({ wallet, error: '' }),
      () => emit({ wallet: null, error: 'オンラインの残高・所持数を読み取れません。' })
    );
    walletChannels.set(uid, created);
    channel = created;
  }

  channel.listeners.add(listener);
  if (channel.snapshot) listener(channel.snapshot);

  return () => {
    const current = walletChannels.get(uid);
    if (!current) return;
    current.listeners.delete(listener);
    if (current.listeners.size === 0) {
      current.stop();
      walletChannels.delete(uid);
    }
  };
}

export function useOnlineWallet() {
  const { profile, firebaseEnabled, isLoggedIn } = useAppStore();
  const [state, setState] = useState<{ uid: string; wallet: OnlineWallet | null; error: string }>({ uid: '', wallet: null, error: '' });
  useEffect(() => {
    if (!firebaseEnabled || !isLoggedIn || !profile.uid) {
      setState({ uid: profile.uid, wallet: null, error: '' });
      return;
    }
    return subscribeSharedWallet(profile.uid, (snap) => {
      setState({ uid: profile.uid, ...snap });
    });
  }, [profile.uid, firebaseEnabled, isLoggedIn]);
  return state.uid === profile.uid ? state : { uid: profile.uid, wallet: null, error: '' };
}
