'use client';

import {
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  GoogleAuthProvider,
  linkWithCredential,
  linkWithPopup,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type Auth,
} from 'firebase/auth';

export interface AuthResult {
  ok: boolean;
  error?: string;
}

export function validateNickname(nickname: string): string {
  const trimmed = nickname.trim();
  if (!trimmed || trimmed.length > 16) {
    throw new Error('ニックネームは1〜16文字で入力してください。');
  }
  return trimmed;
}

function validateEmail(email: string): string {
  const trimmed = email.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
    throw new Error('メールアドレスを確認してください。');
  }
  return trimmed;
}

function validateNewPassword(password: string) {
  // パスワードの空白は意味を持つので、trimせずFirebaseへ渡す。
  if (password.length < 6 || password.length > 4096) {
    throw new Error('パスワードは6〜4096文字で入力してください。');
  }
}

export async function signInEmail(auth: Auth, email: string, password: string) {
  const address = validateEmail(email);
  if (!password) throw new Error('パスワードを入力してください。');
  return (await signInWithEmailAndPassword(auth, address, password)).user;
}

export async function registerEmail(
  auth: Auth,
  email: string,
  password: string,
  nickname: string
) {
  const name = validateNickname(nickname);
  const address = validateEmail(email);
  validateNewPassword(password);
  const { user } = await createUserWithEmailAndPassword(
    auth,
    address,
    password
  );
  try {
    await updateProfile(user, { displayName: name });
  } catch {
    throw new Error(
      'アカウントの作成は完了しましたが、表示名を保存できませんでした。ホームから変更してください。'
    );
  }
  return user;
}

export async function linkGuestEmail(
  auth: Auth,
  email: string,
  password: string,
  nickname: string
) {
  const name = validateNickname(nickname);
  const address = validateEmail(email);
  validateNewPassword(password);
  const guest = auth.currentUser;
  if (!guest?.isAnonymous)
    throw new Error('ゲストでログインしてから登録してください。');
  // 新規ユーザーへログインし直すとUIDが変わるため、現在の匿名ユーザーに連携する。
  const { user } = await linkWithCredential(
    guest,
    EmailAuthProvider.credential(address, password)
  );
  try {
    await updateProfile(user, { displayName: name });
  } catch {
    throw new Error(
      'アカウントの連携は完了しましたが、表示名を保存できませんでした。ホームから変更してください。'
    );
  }
  return user;
}

export async function signInGoogle(auth: Auth, upgradeGuest = false) {
  const provider = new GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  if (upgradeGuest) {
    if (!auth.currentUser?.isAnonymous)
      throw new Error('ゲストでログインしてから連携してください。');
    return (await linkWithPopup(auth.currentUser, provider)).user;
  }
  return (await signInWithPopup(auth, provider)).user;
}

export async function signInGuest(auth: Auth) {
  // SDKは既存の匿名ユーザーをそのまま返す。Emulator再起動で消えたUIDか先に確認する。
  if (isDemoAuth(auth) && auth.currentUser?.isAnonymous) {
    try { await auth.currentUser.getIdToken(true); }
    catch (error) {
      if (!isExpiredSession(error)) throw error;
      await signOut(auth);
    }
  }
  return (await signInAnonymously(auth)).user;
}

function isExpiredSession(error: unknown): boolean {
  const code = typeof error === 'object' && error !== null && 'code' in error ? String(error.code) : '';
  return ['auth/invalid-refresh-token', 'auth/user-token-expired', 'auth/invalid-user-token', 'auth/user-not-found'].includes(code);
}

export function isDemoAuth(auth: Auth): boolean {
  return auth.emulatorConfig !== null && auth.app.options.projectId?.startsWith('demo-') === true;
}

/** 確認環境の古いログインだけを解除する。ゲーム保存領域は削除しない。 */
export async function resetDemoSession(auth: Auth): Promise<boolean> {
  if (!isDemoAuth(auth)) return false;
  await signOut(auth);
  return true;
}

export async function getSessionIdToken(auth: Auth, forceRefresh = false): Promise<string> {
  if (!auth.currentUser) throw new Error('ログインしてから操作してください。');
  try { return await auth.currentUser.getIdToken(forceRefresh); }
  catch (error) {
    if (isExpiredSession(error)) {
      await resetDemoSession(auth);
      throw new Error('保存されたログイン情報が無効です。ログインし直してください。');
    }
    throw new Error(getAuthErrorMessage(error));
  }
}

export async function resetEmailPassword(auth: Auth, email: string) {
  await sendPasswordResetEmail(auth, validateEmail(email));
}

export function getAuthErrorMessage(error: unknown): string {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String(error.code)
      : '';
  const messages: Record<string, string> = {
    'auth/invalid-refresh-token': '保存されたログイン情報が無効です。ログインし直してください。',
    'auth/user-token-expired': 'ログイン情報の有効期限が切れています。ログインし直してください。',
    'auth/invalid-user-token': '保存されたログイン情報が無効です。ログインし直してください。',
    'auth/invalid-email': 'メールアドレスを確認してください。',
    'auth/invalid-credential':
      'メールアドレスまたはパスワードを確認してください。',
    'auth/user-not-found': 'メールアドレスまたはパスワードを確認してください。',
    'auth/wrong-password': 'メールアドレスまたはパスワードを確認してください。',
    'auth/email-already-in-use':
      'このメールアドレスは登録済みです。ログイン画面からログインしてください。',
    'auth/credential-already-in-use':
      'このアカウントは使用済みです。ゲストのデータは維持されています。既存アカウントとの自動統合には対応していません。',
    'auth/account-exists-with-different-credential':
      '同じメールアドレスで別のログイン方法が登録されています。登録済みの方法でログインしてください。',
    'auth/weak-password':
      'パスワードが弱すぎます。6文字以上で、プロジェクトのパスワード要件を満たしてください。',
    'auth/password-does-not-meet-requirements':
      'パスワードがプロジェクトの要件を満たしていません。文字種や長さを確認してください。',
    'auth/popup-closed-by-user': 'Googleログインをキャンセルしました。',
    'auth/cancelled-popup-request': '別のログイン処理が進行しています。',
    'auth/popup-blocked':
      'ポップアップがブロックされています。このサイトで許可して再実行してください。',
    'auth/unauthorized-domain':
      'このドメインはFirebaseで許可されていません。Authenticationの承認済みドメインを確認してください。',
    'auth/operation-not-allowed':
      'Firebase Consoleでこのログイン方法を有効にしてください。',
    'auth/network-request-failed':
      '通信に失敗しました。ネットワークを確認して再実行してください。',
    'auth/too-many-requests':
      '試行回数が多いため、一時的に制限されています。時間をおいて再実行してください。',
    'auth/user-disabled': 'このアカウントは無効になっています。',
    'auth/invalid-api-key':
      'Firebase APIキーを確認してください。設定変更後は開発サーバーを再起動してください。',
  };
  if (messages[code]) return messages[code];
  if (code)
    return '認証処理に失敗しました。Firebaseの設定と通信状態を確認してください。';
  return error instanceof Error
    ? error.message
    : '認証処理に失敗しました。再実行してください。';
}
