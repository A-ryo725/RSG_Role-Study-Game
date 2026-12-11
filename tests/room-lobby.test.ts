import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { collection, connectFirestoreEmulator, doc, getFirestore, onSnapshot, terminate } from 'firebase/firestore';
import { Timestamp } from 'firebase-admin/firestore';
import { getAdminServices } from '../src/lib/server/firebaseAdmin';
import { handleRoomRequest } from '../src/lib/server/roomApi';

const projectId = 'demo-slide-raid-room-test';
before(() => {
  // CLIのdemoプロジェクトと固定のローカル接続先以外では一切テストしない。
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099');
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
  assert.equal(process.env.GCLOUD_PROJECT, projectId);
  process.env.FIREBASE_ADMIN_PROJECT_ID = projectId;
});

type Actor = { uid: string; token: string };
async function actor(): Promise<Actor> {
  const response = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }),
  });
  assert.equal(response.status, 200);
  const data = await response.json();
  return { uid: data.localId, token: data.idToken };
}

async function api(user: Actor | null, action: 'create' | 'join', body: unknown, roomId?: string) {
  const request = new Request(`http://localhost:3000/api/rooms${roomId ? `/${roomId}/join` : ''}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${user.token}` } : {}) },
    body: JSON.stringify(body),
  });
  return handleRoomRequest(request, action, roomId);
}

async function room() {
  const host = await actor();
  const response = await api(host, 'create', { lectureTitle: 'アルゴリズム', nickname: 'ホスト' });
  assert.equal(response.status, 201);
  assert.equal(response.headers.get('cache-control'), 'no-store');
  return { host, ...await response.json() } as { host: Actor; roomId: string; inviteToken: string };
}

async function rest(path: string, user?: Actor, method = 'GET', body?: unknown) {
  return fetch(`http://127.0.0.1:8080/v1/projects/${projectId}/databases/(default)/documents/${path}`, {
    method, headers: { 'Content-Type': 'application/json', ...(user ? { Authorization: `Bearer ${user.token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

test('未認証・偽トークン・別Originを拒否する', async () => {
  assert.equal((await api(null, 'create', {})).status, 401);
  assert.equal((await api({ uid: 'fake', token: 'not.a.token' }, 'create', {})).status, 401);
  const response = await handleRoomRequest(new Request('http://localhost:3000/api/rooms', {
    method: 'POST', headers: { Origin: 'https://attacker.example' },
  }), 'create');
  assert.equal(response.status, 403);
});

test('作成者は検証済みUIDで決まり、公開ドキュメントに招待ハッシュがない', async () => {
  const created = await room();
  const data = (await getAdminServices().db.doc(`rooms/${created.roomId}`).get()).data()!;
  assert.equal(data.hostUid, created.host.uid);
  assert.equal(data.memberCount, 1);
  assert.equal(data.capacity, 4);
  assert.equal('inviteHash' in data, false);
  const secret = (await getAdminServices().db.doc(`roomSecrets/${created.roomId}`).get()).data()!;
  assert.notEqual(secret.inviteHash, created.inviteToken);
  assert.equal(secret.inviteHash.length, 64);
});

test('招待なし・改ざん招待を拒否し、有効招待と既存メンバーの復帰を許可する', async () => {
  const created = await room();
  const guest = await actor();
  assert.equal((await api(guest, 'join', { nickname: '参加者' }, created.roomId)).status, 403);
  assert.equal((await api(guest, 'join', { nickname: '参加者', inviteToken: 'x'.repeat(43) }, created.roomId)).status, 403);
  assert.equal((await api(guest, 'join', { nickname: '参加者', inviteToken: created.inviteToken }, created.roomId)).status, 200);
  assert.equal((await api(guest, 'join', { nickname: '参加者' }, created.roomId)).status, 200);
});

test('同じUIDの同時参加でも人数を二重計上しない', async () => {
  const created = await room(); const guest = await actor();
  const result = await Promise.all(Array.from({ length: 3 }, () => api(guest, 'join', {
    nickname: '参加者', inviteToken: created.inviteToken,
  }, created.roomId)));
  assert.deepEqual(result.map((r) => r.status), [200, 200, 200]);
  assert.equal((await getAdminServices().db.doc(`rooms/${created.roomId}`).get()).data()!.memberCount, 2);
});

test('最後の参加枠への同時参加でも定員を超えない', async () => {
  const created = await room();
  for (let i = 0; i < 2; i++) {
    assert.equal((await api(await actor(), 'join', { nickname: '先着', inviteToken: created.inviteToken }, created.roomId)).status, 200);
  }
  const guests = await Promise.all(Array.from({ length: 3 }, () => actor()));
  const responses = await Promise.all(guests.map((guest) => api(guest, 'join', { nickname: '最後の枠', inviteToken: created.inviteToken }, created.roomId)));
  assert.equal(responses.filter((r) => r.status === 200).length, 1);
  assert.equal(responses.filter((r) => r.status === 409).length, 2);
  assert.equal((await getAdminServices().db.doc(`rooms/${created.roomId}`).get()).data()!.memberCount, 4);
});

test('旧設定で定員8が保存されたルームでも5人目の参加を拒否する', async () => {
  const created = await room();
  const ref = getAdminServices().db.doc(`rooms/${created.roomId}`);
  await ref.update({ capacity: 8 });
  for (let i = 0; i < 3; i++) {
    assert.equal((await api(await actor(), 'join', { nickname: '参加者', inviteToken: created.inviteToken }, created.roomId)).status, 200);
  }
  assert.equal((await api(await actor(), 'join', { nickname: '5人目', inviteToken: created.inviteToken }, created.roomId)).status, 409);
  assert.equal((await ref.get()).data()!.memberCount, 4);
});

test('存在しないルーム・不正ID・期限切れ・受付終了を区別する', async () => {
  const created = await room(); const guest = await actor();
  assert.equal((await api(guest, 'join', { nickname: '参加者' }, '0'.repeat(32))).status, 404);
  assert.equal((await api(guest, 'join', { nickname: '参加者' }, '../bad')).status, 400);
  const ref = getAdminServices().db.doc(`rooms/${created.roomId}`);
  await ref.update({ status: 'answering' });
  assert.equal((await api(guest, 'join', { nickname: '参加者', inviteToken: created.inviteToken }, created.roomId)).status, 409);
  await ref.update({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) });
  assert.equal((await api(created.host, 'join', { nickname: 'ホスト' }, created.roomId)).status, 410);
});

test('UID等の余分な項目・空文字・長すぎる入力・大きな本文を拒否する', async () => {
  const user = await actor();
  assert.equal((await api(user, 'create', { nickname: '参加者', lectureTitle: '講義', hostUid: 'other' })).status, 400);
  assert.equal((await api(user, 'create', { nickname: '参加者', lectureTitle: ' ' })).status, 400);
  assert.equal((await api(user, 'create', { nickname: 'x'.repeat(17), lectureTitle: '講義' })).status, 400);
  assert.equal((await api(user, 'create', { nickname: '参加者', lectureTitle: 'x'.repeat(5000) })).status, 413);
});

test('作成はUIDごとに1時間5回まで、Retry-Afterを返す', async () => {
  const user = await actor();
  for (let i = 0; i < 5; i++) assert.equal((await api(user, 'create', { nickname: '参加者', lectureTitle: '講義' })).status, 201);
  const response = await api(user, 'create', { nickname: '参加者', lectureTitle: '講義' });
  assert.equal(response.status, 429);
  assert.ok(Number(response.headers.get('retry-after')) > 0);
});

test('無効な招待の参加試行も永続的な頻度制限に数える', async () => {
  const created = await room(); const guest = await actor();
  for (let i = 0; i < 30; i++) assert.equal((await api(guest, 'join', { nickname: '参加者' }, created.roomId)).status, 403);
  assert.equal((await api(guest, 'join', { nickname: '参加者', inviteToken: created.inviteToken }, created.roomId)).status, 429);
});

test('Firestoreルールは参加者だけの閲覧を許可し、直接の書き込み・非公開領域・一覧取得を拒否する', async () => {
  const created = await room(); const outsider = await actor();
  assert.equal((await rest(`rooms/${created.roomId}`, created.host)).status, 200);
  assert.equal((await rest(`rooms/${created.roomId}/members`, created.host)).status, 200);
  assert.equal((await rest(`rooms/${created.roomId}`, outsider)).status, 403);
  assert.equal((await rest(`rooms/${created.roomId}`)).status, 403);
  assert.equal((await rest(`rooms/${created.roomId}/members`, outsider)).status, 403);
  assert.equal((await rest(`rooms/${created.roomId}`, created.host, 'PATCH', { fields: { memberCount: { integerValue: '99' } } })).status, 403);
  assert.equal((await rest(`rooms/${created.roomId}/members/${outsider.uid}`, outsider, 'PATCH', { fields: { nickname: { stringValue: '不正参加' } } })).status, 403);
  assert.equal((await rest(`roomSecrets/${created.roomId}`, created.host)).status, 403);
  assert.equal((await rest('roomApiLimits/anything', created.host)).status, 403);
  assert.equal((await rest('rooms', created.host)).status, 403);
  await getAdminServices().db.doc(`rooms/${created.roomId}`).update({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) });
  assert.equal((await rest(`rooms/${created.roomId}`, created.host)).status, 403);
});

test('Emulator設定を本番で有効にすると、キャッシュ済みでも失敗する', () => {
  const original = process.env.NODE_ENV;
  Object.assign(process.env, { NODE_ENV: 'production' });
  try { assert.throws(() => getAdminServices(), /サーバー設定/); }
  finally {
    if (original === undefined) Reflect.deleteProperty(process.env, 'NODE_ENV');
    else Object.assign(process.env, { NODE_ENV: original });
  }
});

test('認証済みクライアントのonSnapshotへ参加人数と一覧が配信される', async () => {
  const app = initializeApp({ projectId, apiKey: 'fake-api-key', authDomain: `${projectId}.firebaseapp.com` }, randomUUID());
  const auth = getAuth(app);
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  const stops: (() => void)[] = [];
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { user } = await signInAnonymously(auth);
    const response = await api({ uid: user.uid, token: await user.getIdToken() }, 'create', { lectureTitle: '購読テスト', nickname: 'ホスト' });
    assert.equal(response.status, 201);
    const created = await response.json();
    const updates = new Promise<void>((resolve, reject) => {
      let count = 0, memberCount = 0;
      const check = () => { if (count === 2 && memberCount === 2) resolve(); };
      timer = setTimeout(() => reject(new Error('参加者の同期がタイムアウトしました')), 10_000);
      stops.push(onSnapshot(doc(db, 'rooms', created.roomId), (snapshot) => { count = snapshot.data()?.memberCount; check(); }, reject));
      stops.push(onSnapshot(collection(db, 'rooms', created.roomId, 'members'), (snapshot) => { memberCount = snapshot.size; check(); }, reject));
    });
    const guest = await actor();
    await Promise.all([updates, api(guest, 'join', { nickname: '参加者', inviteToken: created.inviteToken }, created.roomId).then((joined) => assert.equal(joined.status, 200))]);
  } finally {
    if (timer) clearTimeout(timer);
    stops.forEach((stop) => stop());
    await terminate(db);
    await deleteApp(app);
  }
});
