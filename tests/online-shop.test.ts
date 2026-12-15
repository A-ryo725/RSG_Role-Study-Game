import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInAnonymously } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, doc, getDoc, setDoc, terminate } from 'firebase/firestore';
import { getAdminServices } from '../src/lib/server/firebaseAdmin';
import { createLobby, joinLobby } from '../src/lib/server/roomService';
import { startGame, answerTurn, advanceGame, readyForNext } from '../src/lib/server/turnService';
import { handleOnlineShop, purchaseOnlineItem, consumeOnlineItem } from '../src/lib/server/onlineShop';
import type { OnlineItemId } from '../src/lib/onlineItems';

const projectId = 'demo-slide-raid-room-test';
before(() => {
  assert.equal(process.env.GCLOUD_PROJECT, projectId);
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099');
  process.env.FIREBASE_ADMIN_PROJECT_ID = projectId;
});
const wallet = (uid: string) => getAdminServices().db.doc(`onlineWallets/${uid}`);
const room = (id: string) => getAdminServices().db.doc(`rooms/${id}`);
const turn = (id: string) => room(id).collection('turns').doc('0');
const purchase = (uid: string, id: OnlineItemId, requestId = randomUUID()) => purchaseOnlineItem(uid, { itemId: id, requestId });
const use = (uid: string, roomId: string, id: OnlineItemId, index = 0) => consumeOnlineItem(uid, roomId, { itemId: id, turnIndex: index });
const status = (code: number) => (error: unknown) => (error as { status: number }).status === code;

async function fixture(count = 2, choiceCount = 4) {
  const host = randomUUID(), guest = randomUUID();
  const questions = Array.from({ length: 10 }, (_, i) => ({ id: String(i), prompt: `設問${i}`, pageNumber: 7,
    choices: ['正解', '誤答1', '誤答2', '誤答3'].slice(0, choiceCount), correctIndex: 0,
    shortHint: '本人だけのヒント', evidence: '解説', stage: 'mob' as const }));
  const created = await createLobby(host, { lectureTitle: '道具検証', nickname: 'ホスト' }, { difficulty: 'normal', timeLimitSec: 20, questions });
  if (count === 2) await joinLobby(guest, created.roomId, { nickname: 'ゲスト', inviteToken: created.inviteToken });
  for (const uid of [host, guest]) await wallet(uid).set({ points: 1000, items: { 'item-hint': 2, 'item-cut2': 2, 'item-shield': 2 } });
  await startGame(host, created.roomId, {});
  return { host, guest, roomId: created.roomId };
}

test('購入はサーバー価格で残高と所持数を一緒に更新する', async () => {
  const uid = randomUUID(); await wallet(uid).set({ points: 500 });
  await purchase(uid, 'item-hint');
  const saved = (await wallet(uid).get()).data()!;
  assert.equal(saved.points, 420); assert.equal(saved.items['item-hint'], 1);
  assert.equal((await wallet(uid).collection('purchases').get()).size, 1);
});
test('同じ購入番号の同時再送は一度だけ課金する', async () => {
  const uid = randomUUID(), id = randomUUID(); await wallet(uid).set({ points: 500 });
  await Promise.all(Array.from({ length: 5 }, () => purchase(uid, 'item-hint', id)));
  assert.equal((await wallet(uid).get()).data()!.points, 420);
  assert.equal((await wallet(uid).get()).data()!.items['item-hint'], 1);
  await assert.rejects(purchase(uid, 'item-cut2', id), status(409));
});
test('別の購入が同時に走っても残高不足と所持数を正しく扱う', async () => {
  const uid = randomUUID(); await wallet(uid).set({ points: 120 });
  const results = await Promise.allSettled([purchase(uid, 'item-hint'), purchase(uid, 'item-hint')]);
  assert.equal(results.filter(r => r.status === 'fulfilled').length, 1);
  assert.equal((await wallet(uid).get()).data()!.points, 40);
});
test('報酬付与と購入が同時でもPtと所持数を失わない', async () => {
  const f = await fixture(1);
  await room(f.roomId).update({ 'battle.enemy': { kind: 'boss', floor: 1, hp: 1, maxHp: 4 } });
  await Promise.all([
    purchase(f.host, 'item-hint'),
    answerTurn(f.host, f.roomId, { turnIndex: 0, choiceIndex: 0 }),
  ]);
  const saved = (await wallet(f.host).get()).data()!;
  assert.equal(saved.points, 1000 - 80 + 195);
  assert.equal(saved.items['item-hint'], 3);
  assert.equal((await wallet(f.host).collection('rewards').doc(f.roomId).get()).data()!.points, 195);
});
test('未作成財布・所持上限・不正商品・価格の自己申告を拒否する', async () => {
  const uid = randomUUID();
  await assert.rejects(purchase(uid, 'item-hint'), status(409));
  await wallet(uid).set({ points: 500, items: { 'item-hint': 99 } });
  await assert.rejects(purchase(uid, 'item-hint'), status(409));
  for (const itemId of ['__proto__', 'constructor', 'bad']) await assert.rejects(purchaseOnlineItem(uid, { itemId, requestId: randomUUID() }), status(400));
  await assert.rejects(purchaseOnlineItem(uid, { itemId: 'item-hint', requestId: randomUUID(), cost: 0 }), status(400));
  assert.equal((await wallet(uid).get()).data()!.points, 500);
});
test('通常ターンはヒントを公開せず、ルーペ使用者だけに保存する', async () => {
  const f = await fixture();
  assert.equal((await turn(f.roomId).get()).data()!.question.shortHint, '');
  await use(f.host, f.roomId, 'item-hint');
  const effects = (await turn(f.roomId).collection('items').doc(f.host).get()).data()!;
  assert.equal(effects.hint, 'p.7: 本人だけのヒント');
  assert.equal((await turn(f.roomId).collection('items').doc(f.guest).get()).exists, false);
  assert.equal((await wallet(f.host).get()).data()!.items['item-hint'], 1);
});
test('使用の同時再送でも一個だけ消費し、リロード用の効果を保持する', async () => {
  const f = await fixture();
  await Promise.all([use(f.host, f.roomId, 'item-cut2'), use(f.host, f.roomId, 'item-cut2')]);
  const effects = (await turn(f.roomId).collection('items').doc(f.host).get()).data()!;
  assert.equal(effects.cutIndices.length, 2); assert.ok(!effects.cutIndices.includes(0));
  assert.equal((await wallet(f.host).get()).data()!.items['item-cut2'], 1);
});
test('2択への鋏・持っていない道具・回答後の使用は消費しない', async () => {
  const f = await fixture(2, 2);
  await assert.rejects(use(f.host, f.roomId, 'item-cut2'), status(409));
  await wallet(f.host).update({ 'items.item-hint': 0 });
  await assert.rejects(use(f.host, f.roomId, 'item-hint'), status(409));
  await answerTurn(f.host, f.roomId, { turnIndex: 0, choiceIndex: 0 });
  await assert.rejects(use(f.host, f.roomId, 'item-shield'), status(409));
  assert.equal((await wallet(f.host).get()).data()!.items['item-shield'], 2);
});
test('非参加者・期限切れ・別ターン・終了後の使用を拒否する', async () => {
  const f = await fixture();
  await assert.rejects(use(randomUUID(), f.roomId, 'item-hint'), status(403));
  await assert.rejects(use(f.host, f.roomId, 'item-hint', 1), status(409));
  await turn(f.roomId).update({ deadlineAt: Timestamp.fromMillis(Date.now() - 1) });
  await assert.rejects(use(f.host, f.roomId, 'item-hint'), status(409));
  await room(f.roomId).update({ status: 'finished' });
  await assert.rejects(use(f.host, f.roomId, 'item-shield'), status(409));
  await room(f.roomId).update({ expiresAt: Timestamp.fromMillis(Date.now() - 1) });
  await assert.rejects(use(f.host, f.roomId, 'item-hint'), status(410));
});
test('チームバリアの同時使用は一人だけ消費し、全員誤答のダメージを半減する', async () => {
  const f = await fixture();
  const result = await Promise.allSettled([use(f.host, f.roomId, 'item-shield'), use(f.guest, f.roomId, 'item-shield')]);
  assert.equal(result.filter(r => r.status === 'fulfilled').length, 1);
  const remaining = await Promise.all([f.host, f.guest].map(async uid => (await wallet(uid).get()).data()!.items['item-shield']));
  assert.equal(remaining.reduce((a, b) => a + b), 3);
  for (const uid of [f.host, f.guest]) await answerTurn(uid, f.roomId, { turnIndex: 0, choiceIndex: 1 });
  assert.equal((await room(f.roomId).get()).data()!.battle.teamHp, 900);
  for (const uid of [f.host, f.guest]) await readyForNext(uid, f.roomId, { turnIndex: 0 });
  await advanceGame(f.host, f.roomId, { turnIndex: 0 });
  assert.equal((await room(f.roomId).collection('turns').doc('1').get()).data()!.shieldActive, undefined);
});
test('購入APIは認証・送信元・サイズ・サーバー利用上限を検証する', async () => {
  const signup = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }) });
  const actor = await signup.json();
  const request = (token = actor.idToken, origin = 'http://localhost:3000', body = JSON.stringify({ itemId: 'item-hint', requestId: randomUUID() })) => new Request('http://localhost:3000/api/online-shop', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin, Authorization: `Bearer ${token}` }, body });
  assert.equal((await handleOnlineShop(request(''))).status, 401);
  assert.equal((await handleOnlineShop(request(actor.idToken, 'https://evil.example'))).status, 403);
  assert.equal((await handleOnlineShop(request(actor.idToken, undefined, JSON.stringify({ long: 'x'.repeat(5000) })))).status, 413);
  await wallet(actor.localId).set({ points: 500 });
  assert.equal((await handleOnlineShop(request())).status, 200);
  const { createHash } = await import('node:crypto');
  await getAdminServices().db.doc(`roomApiLimits/${createHash('sha256').update(actor.localId).digest('hex')}_purchase`).set({ count: 30, resetAt: Timestamp.fromMillis(Date.now() + 60000) });
  assert.equal((await handleOnlineShop(request())).status, 429);
});
test('アイテム効果・財布のルールは本人だけ閲覧可能で、直接書き込みは拒否する', async () => {
  const app = initializeApp({ projectId, apiKey: 'fake' }, randomUUID());
  const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8080);
  try {
    const { user } = await signInAnonymously(auth);
    const f = await fixture();
    await getAdminServices().db.doc(`rooms/${f.roomId}/members/${user.uid}`).set({ nickname: 'ルール検証' });
    await wallet(user.uid).set({ points: 200, items: { 'item-hint': 1 } });
    const ownPath = `rooms/${f.roomId}/turns/0/items/${user.uid}`;
    await getAdminServices().db.doc(ownPath).set({ hint: '本人用' });
    assert.equal((await getDoc(doc(db, ownPath))).data()!.hint, '本人用');
    await assert.rejects(getDoc(doc(db, `rooms/${f.roomId}/turns/0/items/${f.host}`)));
    await getAdminServices().db.doc(`rooms/${f.roomId}/turns/1`).set({ index: 1 });
    await getAdminServices().db.doc(`rooms/${f.roomId}/turns/1/items/${user.uid}`).set({ hint: '未来' });
    await assert.rejects(getDoc(doc(db, `rooms/${f.roomId}/turns/1/items/${user.uid}`)));
    await assert.rejects(setDoc(doc(db, ownPath), { hint: '改変' }));
    await assert.rejects(setDoc(doc(db, `onlineWallets/${user.uid}`), { points: 9999 }));
    await assert.rejects(getDoc(doc(db, `onlineWallets/${f.host}`)));
    await assert.rejects(getDoc(doc(db, `onlineWallets/${user.uid}/purchases/${randomUUID()}`)));
    assert.equal((await getDoc(doc(db, `onlineWallets/${user.uid}`))).data()!.points, 200);
  } finally { await terminate(db); await deleteApp(app); }
});
