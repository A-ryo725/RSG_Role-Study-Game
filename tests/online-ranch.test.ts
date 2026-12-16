import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { Timestamp } from 'firebase-admin/firestore';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, signInAnonymously, signOut } from 'firebase/auth';
import { getFirestore, connectFirestoreEmulator, collection, doc, getDocs, getDoc, setDoc, query, orderBy, limit, terminate, onSnapshot } from 'firebase/firestore';
import { getAdminServices } from '../src/lib/server/firebaseAdmin';
import { createLobby, joinLobby } from '../src/lib/server/roomService';
import { startGame, answerTurn, advanceGame, readyForNext } from '../src/lib/server/turnService';
import { buildOnlineMonster, onlineMonsterId } from '../src/lib/server/onlineRanch';
import type { QuizQuestion, RanchMonster } from '../src/types';

const projectId = 'demo-slide-raid-room-test';
before(() => {
  assert.equal(process.env.GCLOUD_PROJECT, projectId);
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099');
  process.env.FIREBASE_ADMIN_PROJECT_ID = projectId;
});
const room = (id: string) => getAdminServices().db.doc(`rooms/${id}`);
const turn = (id: string, index = 0) => room(id).collection('turns').doc(String(index));
// 牧場の仲間のIDは「講義名＋ボスの種類」。ボスの種類はルームIDから決まるので、ルームIDも渡す
const monster = (uid: string, roomId: string, lecture = 'データベース検証') =>
  getAdminServices().db.doc(`onlineRanches/${uid}/monsters/${onlineMonsterId(lecture, roomId)}`);
const questions: QuizQuestion[] = Array.from({ length: 6 }, (_, i) => ({ id: String(i), prompt: `問題${i}`, choices: ['正解', '誤答1', '誤答2', '誤答3'], correctIndex: 0,
  shortHint: `ヒント${i}`, evidence: `根拠${i}`, pageNumber: i + 1, stage: i < 4 ? 'mob' : 'boss' }));
async function fixture(host: string = randomUUID(), lecture = 'データベース検証') {
  const guest = randomUUID();
  const { roomId, inviteToken } = await createLobby(host, { lectureTitle: lecture, nickname: 'ホスト' }, { difficulty: 'normal', timeLimitSec: 20, questions });
  await joinLobby(guest, roomId, { nickname: 'ゲスト', inviteToken });
  await startGame(host, roomId, {});
  return { host, guest, roomId, lecture };
}
async function bossLastHit(id: string) {
  await room(id).update({ 'battle.enemy': { kind: 'boss', floor: 5, hp: 1, maxHp: 4 } });
}
async function answerBoth(f: Awaited<ReturnType<typeof fixture>>, hostChoice = 0, guestChoice = 0, index = 0) {
  await Promise.all([answerTurn(f.host, f.roomId, { turnIndex: index, choiceIndex: hostChoice }), answerTurn(f.guest, f.roomId, { turnIndex: index, choiceIndex: guestChoice })]);
}
async function next(f: Awaited<ReturnType<typeof fixture>>, index = 0) {
  for (const uid of [f.host, f.guest]) await readyForNext(uid, f.roomId, { turnIndex: index });
  await advanceGame(f.host, f.roomId, { turnIndex: index });
}

test('勝利時は全参加者へ仲間を保存し、公開済みの問題だけを復習カードにする', async () => {
  const f = await fixture(); await bossLastHit(f.roomId); await answerBoth(f);
  for (const uid of [f.host, f.guest]) {
    const saved = (await monster(uid, f.roomId).get()).data()!;
    assert.equal(saved.monster.defeatCount, 1); assert.equal(saved.sourceRoomId, f.roomId);
    assert.deepEqual(saved.monster.weakQuestions.map((q: { questionId: string }) => q.questionId), ['0']);
    assert.equal(saved.monster.weakQuestions[0].evidence, '根拠0');
    assert.equal((await getAdminServices().db.doc(`onlineWallets/${uid}/rewards/${f.roomId}`).get()).exists, true);
  }
});
test('勝利の再送・再接続相当の進行確認では討伐数を増やさない', async () => {
  const f = await fixture(); await bossLastHit(f.roomId); await answerBoth(f);
  await answerBoth(f);
  await advanceGame(f.host, f.roomId, { turnIndex: 0 });
  assert.equal((await monster(f.host, f.roomId).get()).data()!.monster.defeatCount, 1);
  assert.equal((await monster(f.host, f.roomId).parent.get()).size, 1);
});
// 同じ講義で、ボスの種類が同じ（＝仲間のIDが同じ）か違うかの2つ目のルームを作る（ボスは4種類なので数回で見つかる）
async function secondRoom(host: string, first: Awaited<ReturnType<typeof fixture>>, sameBoss: boolean) {
  const firstId = onlineMonsterId(first.lecture, first.roomId);
  for (let i = 0; i < 40; i++) {
    const f = await fixture(host);
    if ((onlineMonsterId(f.lecture, f.roomId) === firstId) === sameBoss) return f;
  }
  throw new Error('条件に合うルームを作れませんでした。');
}
test('同じ講義・同じボスの別ルームを同時クリアしても討伐数と報酬を失わない', async () => {
  const host = randomUUID(); const a = await fixture(host); const b = await secondRoom(host, a, true);
  for (const f of [a, b]) await bossLastHit(f.roomId);
  await Promise.all([answerBoth(a), answerBoth(b)]);
  assert.equal((await monster(host, a.roomId).get()).data()!.monster.defeatCount, 2);
  assert.equal((await monster(host, a.roomId).parent.get()).size, 1);
  assert.equal((await getAdminServices().db.doc(`onlineWallets/${host}`).get()).data()!.points, 390);
});
test('同じ講義でもボスの種類が違えば、別の仲間として保存する', async () => {
  const host = randomUUID(); const a = await fixture(host); const b = await secondRoom(host, a, false);
  for (const f of [a, b]) { await bossLastHit(f.roomId); await answerBoth(f); }
  assert.equal((await monster(host, a.roomId).get()).data()!.monster.defeatCount, 1);
  assert.equal((await monster(host, b.roomId).get()).data()!.monster.defeatCount, 1);
  assert.equal((await monster(host, a.roomId).parent.get()).size, 2);
});
test('同じ講義でも別の利用者の牧場を更新しない', async () => {
  const a = await fixture(), b = await fixture();
  await bossLastHit(a.roomId); await answerBoth(a);
  assert.equal((await monster(b.host, b.roomId).get()).exists, false);
  await bossLastHit(b.roomId); await answerBoth(b);
  assert.equal((await monster(a.host, a.roomId).get()).data()!.monster.defeatCount, 1);
  assert.equal((await monster(b.host, b.roomId).get()).data()!.monster.defeatCount, 1);
});
test('敗北や進行中は仲間を追加しない', async () => {
  const f = await fixture();
  assert.equal((await monster(f.host, f.roomId).get()).exists, false);
  await room(f.roomId).update({ 'battle.teamHp': 100 });
  await answerBoth(f, 1, 1);
  assert.equal((await room(f.roomId).get()).data()!.battle.outcome, 'defeat');
  assert.equal((await monster(f.host, f.roomId).get()).exists, false);
});
test('個人の誤答を優先し、他人だけの誤答や未出題を混ぜない', async () => {
  const f = await fixture();
  await answerBoth(f, 1, 0); await next(f);
  await answerBoth(f, 0, 1, 1); await next(f, 1);
  await bossLastHit(f.roomId); await answerBoth(f, 0, 0, 2);
  const own = (await monster(f.host, f.roomId).get()).data()!.monster as RanchMonster;
  const other = (await monster(f.guest, f.roomId).get()).data()!.monster as RanchMonster;
  assert.deepEqual(own.weakQuestions.map(q => q.questionId), ['0']);
  assert.deepEqual(other.weakQuestions.map(q => q.questionId), ['1']);
});
test('タイムアウトも本人の復習候補へ保存する', async () => {
  const f = await fixture();
  await answerTurn(f.guest, f.roomId, { turnIndex: 0, choiceIndex: 0 });
  await turn(f.roomId).update({ deadlineAt: Timestamp.fromMillis(Date.now() - 1) });
  await advanceGame(f.guest, f.roomId, { turnIndex: 0 }); await next(f);
  await bossLastHit(f.roomId); await answerBoth(f, 0, 0, 1);
  assert.deepEqual((await monster(f.host, f.roomId).get()).data()!.monster.weakQuestions.map((q: { questionId: string }) => q.questionId), ['0']);
});
test('作成する復習カードは重複なく最大3問で、講義名は安全な固定長IDに変換する', () => {
  const created = buildOnlineMonster('講義/../タイトル', questions, ['0', '0', '1', '2', '3', 'missing']);
  assert.deepEqual(created.weakQuestions.map(q => q.questionId), ['0', '1', '2']);
  assert.match(onlineMonsterId('講義/../タイトル', 'room-1'), /^[a-f0-9]{64}$/);
  assert.equal(new Set(created.weakQuestions.map(q => q.monsterId)).size, 1);
});
test('Firestoreは本人の一覧・単件だけ許可し、他人・未認証・直接改変を拒否する', async () => {
  const app = initializeApp({ projectId, apiKey: 'fake' }, randomUUID());
  const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8080);
  try {
    const { user } = await signInAnonymously(auth);
    const f = await fixture(user.uid); await bossLastHit(f.roomId); await answerBoth(f);
    const path = `onlineRanches/${user.uid}/monsters`;
    const ownRef = doc(db, path, onlineMonsterId(f.lecture, f.roomId));
    assert.equal((await getDoc(ownRef)).data()!.monster.defeatCount, 1);
    assert.equal((await getDocs(query(collection(db, path), orderBy('updatedAt', 'desc'), limit(100)))).size, 1);
    await assert.rejects(getDoc(doc(db, `onlineRanches/${f.guest}/monsters/${onlineMonsterId(f.lecture, f.roomId)}`)));
    await assert.rejects(getDocs(collection(db, `onlineRanches/${f.guest}/monsters`)));
    await assert.rejects(setDoc(ownRef, { monster: { defeatCount: 99 } }));
    await signOut(auth);
    await assert.rejects(getDoc(ownRef));
  } finally { await terminate(db); await deleteApp(app); }
});
test('実クライアントの購読へ勝利後の仲間が配信される', async () => {
  const app = initializeApp({ projectId, apiKey: 'fake' }, randomUUID());
  const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8080);
  let stop: (() => void) | undefined;
  try {
    const { user } = await signInAnonymously(auth);
    const f = await fixture(user.uid); await bossLastHit(f.roomId);
    const received = new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => reject(Error('Snapshot timeout')), 10000);
      stop = onSnapshot(collection(db, `onlineRanches/${user.uid}/monsters`), snapshot => {
        if (snapshot.size === 1) { clearTimeout(timer); resolve(); }
      }, error => { clearTimeout(timer); reject(error); });
    });
    await answerBoth(f); await received;
  } finally { stop?.(); await terminate(db); await deleteApp(app); }
});
