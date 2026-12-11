'use client';

import { getApp, getApps, initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, type Auth } from 'firebase/auth';
import {
  connectFirestoreEmulator,
  getFirestore,
  type Firestore,
} from 'firebase/firestore';

// Next.js がブラウザ用コードに埋め込めるよう、環境変数は個別に参照する。
const config = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export const isFirebaseConfigured = Object.values(config).every(
  (value) => typeof value === 'string' && value.trim().length > 0
);

// 一部だけ設定された場合に、誤ってデモ認証へ切り替えないために区別する。
export const hasFirebaseConfiguration = Object.values(config).some(
  (value) => typeof value === 'string' && value.trim().length > 0
);

interface FirebaseClient {
  auth: Auth;
  db: Firestore;
}

let client: FirebaseClient | undefined;

/** ブラウザから明示的に呼ぶ。未設定のまま既存デモを開いても初期化しない。 */
export function getFirebaseClient(): FirebaseClient {
  if (typeof window === 'undefined') {
    throw new Error('Firebaseクライアントはブラウザから呼び出してください。');
  }
  if (!isFirebaseConfigured) {
    throw new Error('.env.local に Firebase の設定値4項目を入力してください。');
  }
  if (client) return client;

  const useEmulators =
    process.env.NEXT_PUBLIC_FIREBASE_USE_EMULATORS === 'true';
  if (
    useEmulators &&
    !['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname)
  ) {
    throw new Error('Firebase Emulatorはlocalhostで使用してください。');
  }

  // 開発中の再読み込みでも同じアプリを再利用し、二重初期化を防ぐ。
  const app = getApps().length ? getApp() : initializeApp(config);
  const auth = getAuth(app);
  const db = getFirestore(app);

  // SDKインスタンスに接続済み状態を持たせ、Fast Refresh時の再接続を避ける。
  const emulatorState = app as typeof app & {
    slideRaidEmulatorsConnected?: boolean;
  };
  if (useEmulators && !emulatorState.slideRaidEmulatorsConnected) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099');
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
    emulatorState.slideRaidEmulatorsConnected = true;
  }

  client = { auth, db };
  return client;
}
