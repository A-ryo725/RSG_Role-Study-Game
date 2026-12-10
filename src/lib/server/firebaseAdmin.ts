import 'server-only';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { getFirestore } from 'firebase-admin/firestore';
import { RoomError } from '../roomContracts';

export function getAdminServices() {
  const projectId = process.env.FIREBASE_ADMIN_PROJECT_ID;
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  const firestoreHost = process.env.FIRESTORE_EMULATOR_HOST;
  const emulated = Boolean(authHost || firestoreHost);
  // Emulator環境変数は署名検証を緩めるため、本番・外部ホスト・実プロジェクトでは禁止。
  if (emulated && (process.env.NODE_ENV === 'production' || !projectId?.startsWith('demo-') ||
      authHost !== '127.0.0.1:9099' || firestoreHost !== '127.0.0.1:8080')) {
    throw new RoomError(503, 'ルームのサーバー設定を確認してください。');
  }
  if (!projectId || (!emulated && (
      !process.env.FIREBASE_ADMIN_CLIENT_EMAIL || !process.env.FIREBASE_ADMIN_PRIVATE_KEY ||
      projectId !== process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID))) {
    throw new RoomError(503, 'ルームのサーバー設定が未完了です。');
  }
  const name = 'slide-raid-server';
  let app = getApps().find((value) => value.name === name);
  if (!app) {
    app = initializeApp({
      projectId,
      ...(emulated ? {} : { credential: cert({
        projectId,
        clientEmail: process.env.FIREBASE_ADMIN_CLIENT_EMAIL!,
        privateKey: process.env.FIREBASE_ADMIN_PRIVATE_KEY!.replace(/\\n/g, '\n'),
      }) }),
    }, name);
  }
  return { auth: getAuth(app), db: getFirestore(app) };
}
