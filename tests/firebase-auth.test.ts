import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { afterEach, before, test } from 'node:test';
import { deleteApp, initializeApp, type FirebaseApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signOut } from 'firebase/auth';
import {
  getAuthErrorMessage, linkGuestEmail, registerEmail, resetEmailPassword,
  getSessionIdToken, resetDemoSession, signInEmail, signInGuest, validateNickname,
} from '../src/lib/firebase/auth';

// 接続先を固定する。実プロジェクトの設定や.env.localは読み込まない。
const projectId = 'demo-slide-raid-auth-test';
const emulatorUrl = 'http://127.0.0.1:9099';
const apps: FirebaseApp[] = [];

before(async () => {
  const response = await fetch(`${emulatorUrl}/emulator/v1/projects/${projectId}/config`);
  assert.equal(response.ok, true, 'npm run test:auth:emulator で実行してください。');
});

afterEach(async () => {
  await Promise.all(apps.splice(0).map((app) => deleteApp(app)));
});

function createTestAuth() {
  const app = initializeApp({ projectId, apiKey: 'fake-api-key', authDomain: `${projectId}.firebaseapp.com` }, randomUUID());
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, emulatorUrl, { disableWarnings: true });
  return auth;
}

function email() { return `test-${randomUUID()}@example.com`; }

test('メール登録→ログアウト→ログインで同じUIDと表示名になる', async () => {
  const auth = createTestAuth();
  const address = email();
  const password = ' password with spaces ';
  const registered = await registerEmail(auth, address, password, '  テスト隊員  ');
  assert.equal(registered.displayName, 'テスト隊員');
  assert.equal(registered.isAnonymous, false);
  const uid = registered.uid;
  await signOut(auth);
  assert.equal(auth.currentUser, null);
  const restored = await signInEmail(auth, address, password);
  assert.equal(restored.uid, uid);
  assert.equal(restored.displayName, 'テスト隊員');
});

test('誤ったパスワードではログインできない', async () => {
  const auth = createTestAuth();
  const address = email();
  await registerEmail(auth, address, 'correct-password', '隊員');
  await signOut(auth);
  await assert.rejects(signInEmail(auth, address, 'wrong-password'));
  assert.equal(auth.currentUser, null);
});

test('匿名→メール連携でUIDを維持し、正式アカウントで再ログインできる', async () => {
  const auth = createTestAuth();
  const guest = await signInGuest(auth);
  assert.equal(guest.isAnonymous, true);
  const uid = guest.uid;
  const address = email();
  const linked = await linkGuestEmail(auth, address, 'guest-password', '引継ぎ隊員');
  assert.equal(linked.uid, uid);
  assert.equal(linked.isAnonymous, false);
  await signOut(auth);
  assert.equal((await signInEmail(auth, address, 'guest-password')).uid, uid);
});

test('登録済みメールとの連携失敗時に匿名UIDを失わない', async () => {
  const accountAuth = createTestAuth();
  const address = email();
  await registerEmail(accountAuth, address, 'existing-password', '先輩');
  const guestAuth = createTestAuth();
  const guest = await signInGuest(guestAuth);
  const uid = guest.uid;
  await assert.rejects(linkGuestEmail(guestAuth, address, 'existing-password', '後輩'));
  assert.equal(guestAuth.currentUser?.uid, uid);
  assert.equal(guestAuth.currentUser?.isAnonymous, true);
});

test('不正な入力はユーザーを作成せず拒否する', async () => {
  const auth = createTestAuth();
  await assert.rejects(registerEmail(auth, 'not-email', 'long-password', '隊員'));
  await assert.rejects(registerEmail(auth, email(), 'short', '隊員'));
  await assert.rejects(registerEmail(auth, email(), 'long-password', '   '));
  await assert.rejects(registerEmail(auth, email(), 'long-password', 'あ'.repeat(17)));
  assert.equal(auth.currentUser, null);
  assert.equal(validateNickname('あ'.repeat(16)).length, 16);
});

test('メールのパスワード再設定を受け付け、不正アドレスは拒否する', async () => {
  const auth = createTestAuth();
  const address = email();
  await registerEmail(auth, address, 'reset-password', '隊員');
  await signOut(auth);
  await resetEmailPassword(auth, address);
  await assert.rejects(resetEmailPassword(auth, 'invalid'));
});

test('匿名でないユーザーからのゲスト連携を拒否する', async () => {
  const auth = createTestAuth();
  await assert.rejects(linkGuestEmail(auth, email(), 'valid-password', '隊員'));
  assert.equal(auth.currentUser, null);
});

test('公開するエラー文にFirebaseの内部エラー本文を含めない', () => {
  assert.match(getAuthErrorMessage({ code: 'auth/popup-closed-by-user' }), /キャンセル/);
  assert.match(getAuthErrorMessage({ code: 'auth/credential-already-in-use' }), /維持/);
  assert.equal(getAuthErrorMessage({ code: 'auth/unknown', message: 'internal details' }).includes('internal details'), false);
  assert.match(getAuthErrorMessage({ code: 'auth/invalid-refresh-token', message: 'internal token details' }), /ログインし直し/);
});

async function removeEmulatorUser(auth: ReturnType<typeof getAuth>) {
  const token = await auth.currentUser!.getIdToken();
  const response = await fetch(`${emulatorUrl}/identitytoolkit.googleapis.com/v1/accounts:delete?key=fake-api-key`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: token }),
  });
  assert.equal(response.status, 200);
}

test('消失したEmulatorゲストを再利用せず、新しいゲストで入り直せる', async () => {
  const auth = createTestAuth();
  const previous = await signInGuest(auth);
  await removeEmulatorUser(auth);
  assert.equal(auth.currentUser?.uid, previous.uid);
  const fresh = await signInGuest(auth);
  assert.notEqual(fresh.uid, previous.uid);
  assert.equal(fresh.isAnonymous, true);
});

test('有効なEmulatorゲストの再ログインではUIDを維持する', async () => {
  const auth = createTestAuth();
  const first = await signInGuest(auth);
  assert.equal((await signInGuest(auth)).uid, first.uid);
});

test('無効な更新トークンではログイン解除と日本語の再ログイン案内に戻る', async () => {
  const auth = createTestAuth();
  await signInGuest(auth);
  await removeEmulatorUser(auth);
  await assert.rejects(() => getSessionIdToken(auth, true), /ログインし直し/);
  assert.equal(auth.currentUser, null);
});

test('通信失敗だけでは有効なゲストのログインを解除しない', async () => {
  const auth = createTestAuth();
  const user = await signInGuest(auth);
  const original = user.getIdToken.bind(user);
  user.getIdToken = async () => { throw Object.assign(new Error('network unavailable'), { code: 'auth/network-request-failed' }); };
  try {
    await assert.rejects(() => signInGuest(auth));
    assert.equal(auth.currentUser?.uid, user.uid);
  } finally { user.getIdToken = original; }
});

test('本番相当のAuthには確認用ログイン解除を適用しない', async () => {
  const app = initializeApp({ projectId: 'production-like-project', apiKey: 'fake-api-key' }, randomUUID());
  apps.push(app);
  assert.equal(await resetDemoSession(getAuth(app)), false);
});
