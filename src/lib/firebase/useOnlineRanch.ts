'use client';
import { useEffect, useState } from 'react';
import { collection, limit, onSnapshot, orderBy, query } from 'firebase/firestore';
import { useAppStore } from '@/lib/appStore';
import type { RanchMonster } from '@/types';
import { getFirebaseClient } from './client';

export function useOnlineRanch() {
  const { profile, firebaseEnabled, isLoggedIn } = useAppStore();
  const [state, setState] = useState<{ uid: string; monsters: RanchMonster[]; loading: boolean; error: string }>({ uid: '', monsters: [], loading: true, error: '' });
  useEffect(() => {
    let active = true;
    setState({ uid: profile.uid, monsters: [], loading: true, error: '' });
    if (!firebaseEnabled || !isLoggedIn) {
      setState({ uid: profile.uid, monsters: [], loading: false, error: '' });
      return;
    }
    const ref = collection(getFirebaseClient().db, 'onlineRanches', profile.uid, 'monsters');
    const stop = onSnapshot(query(ref, orderBy('updatedAt', 'desc'), limit(100)), snapshot => {
      if (active) setState({ uid: profile.uid, monsters: snapshot.docs.map(doc => doc.data().monster as RanchMonster), loading: false, error: '' });
    }, () => {
      if (active) setState({ uid: profile.uid, monsters: [], loading: false, error: 'オンライン牧場を読み取れません。接続とFirestoreルールを確認してください。' });
    });
    return () => { active = false; stop(); };
  }, [profile.uid, firebaseEnabled, isLoggedIn]);
  return state.uid === profile.uid ? state : { uid: profile.uid, monsters: [], loading: true, error: '' };
}
