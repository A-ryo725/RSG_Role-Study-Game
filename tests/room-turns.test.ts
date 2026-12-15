import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously } from 'firebase/auth';
import { connectFirestoreEmulator, doc, getDoc, getFirestore, onSnapshot, terminate } from 'firebase/firestore';
import { Timestamp } from 'firebase-admin/firestore';
import { getAdminServices } from '../src/lib/server/firebaseAdmin';
import { handleRoomRequest } from '../src/lib/server/roomApi';
import { prepareDemoQuiz } from '../src/lib/server/turnService';
import { handleMaterialRoom } from '../src/lib/server/materialRoom';
import { parseRoomInvite } from '../src/lib/roomInvite';
import { validatePreparedQuiz } from '../src/lib/server/preparedQuiz';
import { handleRoomGeneration } from '../src/lib/server/roomGeneration';
import type { RoomAction } from '../src/lib/roomContracts';

const projectId = 'demo-slide-raid-room-test';
before(() => {
  assert.equal(process.env.GCLOUD_PROJECT, projectId);
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099');
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
  process.env.FIREBASE_ADMIN_PROJECT_ID = projectId;
});
type Actor = { uid: string; token: string };
async function actor(): Promise<Actor> {
  const response = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ returnSecureToken: true }),
  });
  assert.equal(response.status, 200);
  const value = await response.json(); return { uid: value.localId, token: value.idToken };
}
async function api(user: Actor, action: RoomAction, body: unknown, roomId?: string) {
  return handleRoomRequest(new Request('http://localhost:3000/api/rooms', {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user.token}` },
    body: JSON.stringify(body),
  }), action, roomId);
}
async function game(count = 2, start = true) {
  const host = await actor();
  const created = await api(host, 'create', { lectureTitle: 'ターン検証', nickname: 'ホスト' });
  assert.equal(created.status, 201);
  const { roomId, inviteToken } = await created.json();
  const players = [host];
  for (let i = 1; i < count; i++) {
    const guest = await actor(); players.push(guest);
    assert.equal((await api(guest, 'join', { nickname: `参加者${i}`, inviteToken }, roomId)).status, 200);
  }
  assert.equal((await api(host, 'prepare-demo', { timeLimitSec: 20 }, roomId)).status, 200);
  if (start) assert.equal((await api(host, 'start', {}, roomId)).status, 200);
  return { host, players, roomId, inviteToken };
}
const roomRef = (id: string) => getAdminServices().db.doc(`rooms/${id}`);

async function onlineGame(existingHost?: Actor) {
  const host = existingHost ?? await actor(), guest = await actor();
  const created = await handleMaterialRoom(materialRequest(host, { difficulty: 'hard' }), async () => generated);
  assert.equal(created.status, 201);
  const body = await created.json();
  assert.equal((await api(guest, 'join', { nickname: 'ゲスト', inviteToken: body.inviteToken }, body.roomId)).status, 200);
  return { host, guest, roomId: body.roomId };
}

const batchGenerator = async (form: FormData) => ({ ...generated,
  questions: Array.from({ length: Number(form.get('count')) }, (_, i) => ({ ...generated.questions[0],
    id: String(i), prompt: `${form.get('stage')}-${String(form.get('excludePrompts')).length}-${i}`,
    stage: form.get('stage') as 'mob' | 'boss' })) });

test('オンライン鬼ルームは最新計画の20問になり、ホスト以外や同時生成を拒否する', async () => {
  const game = await onlineGame();
  assert.equal((await handleRoomGeneration(materialRequest(game.guest), game.roomId, batchGenerator)).status, 403);
  let entered!: () => void, release!: () => void;
  const waiting = new Promise<void>(resolve => { entered = resolve; });
  const gate = new Promise<void>(resolve => { release = resolve; });
  const first = handleRoomGeneration(materialRequest(game.host), game.roomId, async form => { entered(); await gate; return batchGenerator(form); });
  await waiting;
  assert.equal((await handleRoomGeneration(materialRequest(game.host), game.roomId, batchGenerator)).status, 409);
  release();
  assert.equal((await first).status, 200);
  for (let i = 0; i < 2; i++) {
    const response = await handleRoomGeneration(materialRequest(game.host), game.roomId, batchGenerator);
    assert.equal(response.status, 200);
    const value = await response.json();
    assert.equal('questions' in value, false);
  }
  const secret = (await getAdminServices().db.doc(`roomSecrets/${game.roomId}`).get()).data()!;
  assert.equal(secret.questions.length, 20);
  assert.equal(secret.questions.filter((q: { stage: string }) => q.stage === 'boss').length, 5);
  assert.equal((await roomRef(game.roomId).get()).data()!.generationComplete, true);
  assert.equal((await handleRoomGeneration(materialRequest(game.host), game.roomId, batchGenerator)).status, 200);
  assert.equal((await getAdminServices().db.doc(`roomSecrets/${game.roomId}`).get()).data()!.questions.length, 20);
});

test('新ルールは個人コンボと敵体力を同期し、全員の次へで進み、ボス用生成を待つ', async () => {
  const game = await onlineGame();
  assert.equal((await api(game.host, 'start', {}, game.roomId)).status, 200);
  assert.equal((await api(game.host, 'answer', { turnIndex: 0, choiceIndex: 0 }, game.roomId)).status, 200);
  assert.equal((await api(game.guest, 'answer', { turnIndex: 0, choiceIndex: 0 }, game.roomId)).status, 200);
  const room = (await roomRef(game.roomId).get()).data()!;
  // 鬼の雑魚の体力は3（BATTLE_PLANS.hard.mobHp）。全員正解で1減る
  assert.equal(room.battle.enemy.hp, 2);
  assert.equal(room.battle.players[game.host.uid].maxCombo, 1);
  assert.equal(room.battle.teamHp, 1000);
  assert.equal((await turnRef(game.roomId).get()).data()!.battleAtStart.enemy.hp, 3);
  assert.equal((await api(game.host, 'advance', { turnIndex: 0 }, game.roomId)).status, 409);
  for (const user of [game.host, game.guest]) assert.equal((await api(user, 'ready', { turnIndex: 0 }, game.roomId)).status, 200);
  // 次の敵がボスで、ボス問題が未生成なら雑魚用を流用しない。
  await roomRef(game.roomId).update({ 'battle.enemy': { kind: 'boss', floor: 10, hp: 5, maxHp: 5 } });
  assert.equal((await api(game.host, 'advance', { turnIndex: 0 }, game.roomId)).status, 409);
  assert.equal((await roomRef(game.roomId).get()).data()!.currentTurn, 0);
});

test('新規ルームの初回生成数は最新の難易度別計画に従う', async () => {
  for (const [difficulty, count] of [['easy', 5], ['normal', 10], ['hard', 10]] as const) {
    const host = await actor();
    const response = await handleMaterialRoom(materialRequest(host, { difficulty }), async form => {
      assert.equal(Number(form.get('count')), count);
      assert.equal(form.get('stage'), 'mob');
      return { ...generated, questions: generated.questions.slice(0, count) };
    });
    assert.equal(response.status, 201);
    assert.equal((await response.json()).questionCount, count);
  }
});

async function finalBattle(outcome: 'victory' | 'defeat', existingHost?: Actor) {
  const game = await onlineGame(existingHost);
  assert.equal((await api(game.host, 'start', {}, game.roomId)).status, 200);
  const room = (await roomRef(game.roomId).get()).data()!;
  const battle = room.battle;
  battle.enemy = { kind: 'boss', floor: 10, hp: 1, maxHp: 5 };
  battle.teamHp = outcome === 'defeat' ? 100 : 1000;
  for (const user of [game.host, game.guest]) battle.players[user.uid] = { combo: 4, maxCombo: 4, correctCount: 4, earnedPoints: 0 };
  // 終端境界の検証用に、Admin SDKでボス最終一撃の状態を用意する。
  await roomRef(game.roomId).update({ battle });
  const secretRef = getAdminServices().db.doc(`roomSecrets/${game.roomId}`);
  const secret = (await secretRef.get()).data()!;
  secret.questions[0].stage = 'boss';
  await secretRef.update({ questions: secret.questions });
  await turnRef(game.roomId).update({ 'question.stage': 'boss' });
  const choiceIndex = outcome === 'victory' ? 0 : 1;
  const answers = await Promise.all([game.host, game.guest].map(user => api(user, 'answer', { turnIndex: 0, choiceIndex }, game.roomId)));
  assert.ok(answers.every(response => response.status === 200));
  return { ...game, choiceIndex };
}

test('勝利時の最高コンボ報酬は一度だけ加算し、再送・再接続相当の操作で重複しない', async () => {
  const game = await finalBattle('victory');
  const db = getAdminServices().db;
  const ref = db.doc(`onlineWallets/${game.host.uid}`);
  const receipt = ref.collection('rewards').doc(game.roomId);
  assert.equal((await ref.get()).data()!.points, 375); // 150 + 5正解×35 + 最大5コンボ×10
  assert.equal((await receipt.get()).data()!.maxCombo, 5);
  // EXPはステージクリア時、獲得単位Ptと同じ量。付与前の値も記録する
  assert.equal((await ref.get()).data()!.exp, 375);
  assert.equal((await receipt.get()).data()!.expGained, 375);
  assert.equal((await receipt.get()).data()!.expBefore, 0);
  for (let i = 0; i < 3; i++) {
    await api(game.host, 'answer', { turnIndex: 0, choiceIndex: game.choiceIndex }, game.roomId);
    await api(game.guest, 'advance', { turnIndex: 0 }, game.roomId);
  }
  assert.equal((await ref.get()).data()!.points, 375);
  assert.equal((await ref.get()).data()!.exp, 375);
  assert.equal((await ref.collection('rewards').get()).size, 1);
  assert.equal((await clientRead(`onlineWallets/${game.host.uid}`, game.host)).status, 200);
  assert.equal((await clientRead(`onlineWallets/${game.host.uid}`, game.guest)).status, 403);
  const write = await fetch(`http://127.0.0.1:8080/v1/projects/${projectId}/databases/(default)/documents/onlineWallets/${game.host.uid}`, {
    method: 'PATCH', headers: { Authorization: `Bearer ${game.host.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields: { points: { integerValue: '999999' } } }),
  });
  assert.equal(write.status, 403);
});

test('敗北時はコンボ追加報酬を付与しない', async () => {
  const game = await finalBattle('defeat');
  const battle = (await roomRef(game.roomId).get()).data()!.battle;
  assert.equal(battle.outcome, 'defeat');
  assert.equal(battle.players[game.host.uid].maxCombo, 4);
  assert.equal((await getAdminServices().db.doc(`onlineWallets/${game.host.uid}`).get()).data()!.points, 40);
  // 敗北ではEXPは入らない
  assert.equal((await getAdminServices().db.doc(`onlineWallets/${game.host.uid}`).get()).data()!.exp, 0);
  assert.equal((await getAdminServices().db.doc(`onlineWallets/${game.host.uid}/rewards/${game.roomId}`).get()).data()!.expGained, 0);
});

test('同じ参加者が別ルームで同時クリアしても残高の加算を失わない', async () => {
  const host = await actor();
  await Promise.all([finalBattle('victory', host), finalBattle('victory', host)]);
  const wallet = getAdminServices().db.doc(`onlineWallets/${host.uid}`);
  assert.equal((await wallet.get()).data()!.points, 750);
  assert.equal((await wallet.get()).data()!.exp, 750);
  assert.equal((await wallet.collection('rewards').get()).size, 2);
});

test('不完全な追加生成は保存せず、生成ロックを解除して再試行できる', async () => {
  const game = await onlineGame();
  const failed = await handleRoomGeneration(materialRequest(game.host), game.roomId, async form => {
    const result = await batchGenerator(form);
    return { ...result, questions: result.questions.slice(0, 1) };
  });
  assert.equal(failed.status, 502);
  const ref = getAdminServices().db.doc(`roomSecrets/${game.roomId}`);
  assert.equal((await ref.get()).data()!.questions.length, 10);
  assert.equal((await ref.get()).data()!.generationLease, null);
  assert.equal((await handleRoomGeneration(materialRequest(game.host), game.roomId, batchGenerator)).status, 200);
  assert.equal((await ref.get()).data()!.questions.length, 15);
});
const generated = { questions: Array.from({ length: 10 }, (_, i) => ({ id: String(i), pageNumber: 1, prompt: `生成した検証問題${i}`,
  choices: ['正しい', '誤り'], correctIndex: 0, shortHint: '検証用ヒント', evidence: '非公開の検証用根拠', stage: 'mob' as const })), keyPoints: [], model: 'test-double' };
function materialRequest(user?: Actor, changes: Record<string, string> = {}) {
  const form = new FormData();
  const fields = { lectureTitle: '生成問題の同期', nickname: 'ホスト', difficulty: 'normal', format: 'ox',
    timeLimitSec: '20', materialText: 'テスト資料', ...changes };
  for (const [key, value] of Object.entries(fields)) form.set(key, value);
  return new Request('http://localhost:3000/api/rooms/from-materials', { method: 'POST', body: form,
    headers: user ? { Authorization: `Bearer ${user.token}` } : {} });
}

test('資料生成の結果は非公開保存し、招待参加から同期問題の回答まで進む', async () => {
  const host = await actor(), guest = await actor();
  const response = await handleMaterialRoom(materialRequest(host), async () => generated);
  assert.equal(response.status, 201);
  const body = await response.json();
  assert.deepEqual(Object.keys(body).sort(), ['inviteToken', 'questionCount', 'roomId']);
  const secret = (await getAdminServices().db.doc(`roomSecrets/${body.roomId}`).get()).data()!;
  assert.equal(secret.questions[0].correctIndex, 0);
  assert.equal(secret.timeLimitSec, 20);
  assert.equal(JSON.stringify((await roomRef(body.roomId).get()).data()).includes('correctIndex'), false);
  assert.equal((await clientRead(`roomSecrets/${body.roomId}`, host)).status, 403);
  assert.equal((await api(guest, 'join', { nickname: 'ゲスト', inviteToken: body.inviteToken }, body.roomId)).status, 200);
  assert.equal((await api(host, 'start', {}, body.roomId)).status, 200);
  const current = (await turnRef(body.roomId).get()).data()!;
  assert.equal(current.question.prompt, generated.questions[0].prompt);
  assert.equal('correctIndex' in current.question, false);
  assert.equal((await api(host, 'answer', { turnIndex: 0, choiceIndex: 0 }, body.roomId)).status, 200);
  assert.equal((await api(guest, 'answer', { turnIndex: 0, choiceIndex: 1 }, body.roomId)).status, 200);
  assert.equal((await turnRef(body.roomId).get()).data()!.result.correctCount, 1);
  assert.equal((await roomRef(body.roomId).get()).data()!.status, 'result');
});

test('未認証・不正設定・上限超過ではAIを呼ばない', async () => {
  let calls = 0;
  const generate = async () => { calls++; return generated; };
  assert.equal((await handleMaterialRoom(materialRequest(), generate)).status, 401);
  const host = await actor();
  assert.equal((await handleMaterialRoom(materialRequest(host, { timeLimitSec: '1' }), generate)).status, 400);
  assert.equal((await handleMaterialRoom(materialRequest(host, { materialText: 'x'.repeat(4 * 1024 * 1024) }), generate)).status, 413);
  assert.equal(calls, 0);
});

test('AI失敗・不正な生成問題ではルームを作らず内部情報を返さない', async () => {
  const host = await actor();
  const before = (await getAdminServices().db.collection('rooms').where('hostUid', '==', host.uid).get()).size;
  const failed = await handleMaterialRoom(materialRequest(host), async () => { throw new Error('private-token-and-document'); });
  assert.equal(failed.status, 500);
  assert.equal((await failed.text()).includes('private-token-and-document'), false);
  const invalid = await handleMaterialRoom(materialRequest(host), async () => ({ ...generated, questions: [{ ...generated.questions[0], correctIndex: 9 }] }));
  assert.equal(invalid.status, 502);
  assert.equal((await getAdminServices().db.collection('rooms').where('hostUid', '==', host.uid).get()).size, before);
});

test('資料生成は既存作成と共通のUID制限をAI実行前に適用する', async () => {
  const host = await actor();
  let calls = 0;
  const generate = async () => { calls++; return Response.json({ error: 'test-failure' }, { status: 502 }); };
  for (let i = 0; i < 5; i++) assert.equal((await handleMaterialRoom(materialRequest(host), generate)).status, 502);
  assert.equal((await handleMaterialRoom(materialRequest(host), generate)).status, 429);
  assert.equal(calls, 5);
});

test('招待は秘密情報つきコードと同一サイトリンクのみを受け入れる', () => {
  const id = 'a'.repeat(32), token = 'b'.repeat(43), origin = 'http://localhost:3001';
  const path = `/lobby/${id}#invite=${token}`;
  assert.equal(parseRoomInvite(`${id}.${token}`, origin), path);
  assert.equal(parseRoomInvite(origin + path, origin), path);
  assert.equal(parseRoomInvite(`${origin}/raid#room=${id}&invite=${token}`, origin), path);
  for (const invalid of ['ABC123', id, `https://external.example${path}`, `${origin}/raid`, `${origin}/lobby/${id}?invite=${token}`]) {
    assert.throws(() => parseRoomInvite(invalid, origin));
  }
});

test('生成出力を選別し、4択とサイズ・正解位置を検証する', () => {
  const q = { ...generated.questions[0], choices: ['a', 'b', 'c', 'd'], correctIndex: 3, injected: 'discard' };
  const saved = validatePreparedQuiz([q], 15);
  assert.equal('injected' in saved.questions[0], false);
  assert.equal(saved.questions[0].correctIndex, 3);
  assert.throws(() => validatePreparedQuiz([{ ...q, prompt: 'x'.repeat(4001) }], 15));
  assert.throws(() => validatePreparedQuiz([], 15));
});
const turnRef = (id: string, index = 0) => roomRef(id).collection('turns').doc(String(index));
async function clientRead(path: string, user: Actor) {
  return fetch(`http://127.0.0.1:8080/v1/projects/${projectId}/databases/(default)/documents/${path}`, { headers: { Authorization: `Bearer ${user.token}` } });
}

test('サンプルの準備を実環境相当・本番モードで拒否する', async () => {
  const originalHost = process.env.FIRESTORE_EMULATOR_HOST;
  const originalMode = process.env.NODE_ENV;
  try {
    Reflect.deleteProperty(process.env, 'FIRESTORE_EMULATOR_HOST');
    await assert.rejects(() => prepareDemoQuiz('nobody', '0'.repeat(32), {}), (err: unknown) => (err as { status: number }).status === 403);
    process.env.FIRESTORE_EMULATOR_HOST = originalHost;
    Object.assign(process.env, { NODE_ENV: 'production' });
    await assert.rejects(() => prepareDemoQuiz('nobody', '0'.repeat(32), {}), (err: unknown) => (err as { status: number }).status === 403);
  } finally {
    process.env.FIRESTORE_EMULATOR_HOST = originalHost;
    if (originalMode === undefined) Reflect.deleteProperty(process.env, 'NODE_ENV');
    else Object.assign(process.env, { NODE_ENV: originalMode });
  }
});

test('準備・開始はホストだけ。非参加者の全ゲーム操作を拒否する', async () => {
  const created = await game(2, false); const outsider = await actor();
  assert.equal((await api(created.players[1], 'prepare-demo', {}, created.roomId)).status, 403);
  assert.equal((await api(created.players[1], 'start', {}, created.roomId)).status, 403);
  for (const action of ['prepare-demo', 'start', 'answer', 'advance'] as const) {
    const body = action === 'answer' ? { turnIndex: 0, choiceIndex: 1 } : action === 'advance' ? { turnIndex: 0 } : {};
    assert.equal((await api(outsider, action, body, created.roomId)).status, 403);
  }
});

test('問題がなければ開始できず、準備APIは問題や正解を応答しない', async () => {
  const host = await actor();
  const { roomId } = await (await api(host, 'create', { lectureTitle: '未準備', nickname: 'ホスト' })).json();
  assert.equal((await api(host, 'start', {}, roomId)).status, 409);
  const prepared = await api(host, 'prepare-demo', {}, roomId);
  assert.deepEqual(await prepared.json(), { questionCount: 3, timeLimitSec: 10 });
  const room = (await roomRef(roomId).get()).data()!;
  assert.equal('questions' in room, false);
  assert.equal((await clientRead(`roomSecrets/${roomId}`, host)).status, 403);
});

test('開始の同時送信でも最初のターンは一度だけ作成し、参加者を固定する', async () => {
  const created = await game(2, false);
  const starts = await Promise.all(Array.from({ length: 3 }, () => api(created.host, 'start', {}, created.roomId)));
  const values = await Promise.all(starts.map((response) => response.json()));
  assert.equal(values.filter((value) => value.changed).length, 1);
  const data = (await roomRef(created.roomId).get()).data()!;
  assert.deepEqual([...data.participantUids].sort(), created.players.map((user) => user.uid).sort());
  assert.equal((await roomRef(created.roomId).collection('turns').get()).size, 1);
  assert.equal((await api(await actor(), 'join', { nickname: '途中参加', inviteToken: created.inviteToken }, created.roomId)).status, 409);
  assert.equal((await api(created.players[1], 'join', { nickname: '復帰' }, created.roomId)).status, 200);
});

test('回答中は正解も根拠も配信せず、本人の回答だけ復元できる', async () => {
  const created = await game();
  assert.equal((await api(created.host, 'answer', { turnIndex: 0, choiceIndex: 1 }, created.roomId)).status, 200);
  const turn = (await turnRef(created.roomId).get()).data()!;
  assert.equal(turn.status, 'answering');
  assert.equal(/correctIndex|evidence/.test(JSON.stringify(turn)), false);
  assert.deepEqual(turn.answeredUids, [created.host.uid]);
  const ownPath = `rooms/${created.roomId}/turns/0/answers/${created.host.uid}`;
  assert.equal((await clientRead(ownPath, created.host)).status, 200);
  assert.equal((await clientRead(ownPath, created.players[1])).status, 403);
  const own = (await turnRef(created.roomId).collection('answers').doc(created.host.uid).get()).data()!;
  assert.equal(own.choiceIndex, 1);
  assert.equal('correct' in own, false);
  assert.ok(own.elapsedMs >= 0 && own.elapsedMs < 20_000);
});

test('二重回答は同じ選択なら受領済み扱い、選択の書き換えは拒否する', async () => {
  const created = await game();
  const responses = await Promise.all(Array.from({ length: 3 }, () => api(created.host, 'answer', { turnIndex: 0, choiceIndex: 1 }, created.roomId)));
  assert.ok(responses.every((response) => response.status === 200));
  assert.equal((await turnRef(created.roomId).collection('answers').get()).size, 1);
  assert.equal((await api(created.host, 'answer', { turnIndex: 0, choiceIndex: 0 }, created.roomId)).status, 409);
});

test('全員の同時回答で一度だけ集計し、再送しても結果・締切を変えない', async () => {
  const created = await game();
  const responses = await Promise.all(created.players.map((user, index) => api(user, 'answer', { turnIndex: 0, choiceIndex: index === 0 ? 1 : 0 }, created.roomId)));
  assert.ok(responses.every((response) => response.status === 200));
  const first = (await turnRef(created.roomId).get()).data()!;
  assert.equal(first.status, 'result');
  assert.equal(first.result.correctCount, 1);
  assert.equal(first.result.totalCount, 2);
  assert.equal(first.result.correctIndex, 1);
  assert.equal((await roomRef(created.roomId).get()).data()!.status, 'result');
  assert.equal((await api(created.host, 'answer', { turnIndex: 0, choiceIndex: 1 }, created.roomId)).status, 200);
  const repeated = (await turnRef(created.roomId).get()).data()!;
  assert.deepEqual(repeated.result, first.result);
  assert.equal(repeated.closedAt.toMillis(), first.closedAt.toMillis());
});

test('時間切れでは未回答を不正解として確定し、遅れた回答を拒否する', async () => {
  const created = await game();
  assert.equal((await api(created.host, 'answer', { turnIndex: 0, choiceIndex: 1 }, created.roomId)).status, 200);
  await turnRef(created.roomId).update({ deadlineAt: Timestamp.fromMillis(Date.now() - 1000) });
  assert.equal((await api(created.players[1], 'answer', { turnIndex: 0, choiceIndex: 2 }, created.roomId)).status, 409);
  const closes = await Promise.all(created.players.map((user) => api(user, 'advance', { turnIndex: 0 }, created.roomId)));
  assert.ok(closes.every((response) => response.status === 200 || response.status === 409));
  const results = await Promise.all(closes.map((response) => response.json()));
  // DB再試行が結果表示の3秒を超えると、別の要求が次問へ進めても正常。
  // HTTP成功数ではなく、この問の集計が一度だけ確定したことを確認する。
  assert.equal(results.filter((result) => result.changed && result.status === 'result' && result.currentTurn === 0).length, 1);
  const turn = (await turnRef(created.roomId).get()).data()!;
  assert.equal(turn.result.correctCount, 1);
  const missing = turn.result.answers.find((answer: { uid: string }) => answer.uid === created.players[1].uid);
  assert.equal(missing.choiceIndex, null); assert.equal(missing.correct, false);
});

test('早すぎる締切・時刻の自己申告・不正な選択・未来のターンを拒否する', async () => {
  const created = await game();
  assert.equal((await api(created.host, 'advance', { turnIndex: 0 }, created.roomId)).status, 409);
  assert.equal((await api(created.host, 'answer', { turnIndex: 0, choiceIndex: 1, elapsedMs: 1 }, created.roomId)).status, 400);
  assert.equal((await api(created.host, 'answer', { turnIndex: 0, choiceIndex: 99 }, created.roomId)).status, 400);
  assert.equal((await api(created.host, 'answer', { turnIndex: 1, choiceIndex: 1 }, created.roomId)).status, 409);
  assert.equal((await api(created.host, 'answer', { turnIndex: 0, choiceIndex: 1.5 }, created.roomId)).status, 400);
});

test('結果表示期間を守り、同時進行・古い進行リクエストで問題を飛ばさない', async () => {
  const created = await game(1);
  assert.equal((await api(created.host, 'answer', { turnIndex: 0, choiceIndex: 1 }, created.roomId)).status, 200);
  assert.equal((await api(created.host, 'advance', { turnIndex: 0 }, created.roomId)).status, 409);
  await turnRef(created.roomId).update({ advanceAt: Timestamp.fromMillis(Date.now() - 1) });
  const responses = await Promise.all(Array.from({ length: 3 }, () => api(created.host, 'advance', { turnIndex: 0 }, created.roomId)));
  assert.ok(responses.every((response) => response.status === 200));
  assert.equal((await Promise.all(responses.map((response) => response.json()))).filter((value) => value.changed).length, 1);
  assert.equal((await roomRef(created.roomId).get()).data()!.currentTurn, 1);
  assert.equal((await roomRef(created.roomId).collection('turns').get()).size, 2);
  assert.equal((await api(created.host, 'answer', { turnIndex: 0, choiceIndex: 1 }, created.roomId)).status, 409);
  await api(created.host, 'advance', { turnIndex: 0 }, created.roomId);
  assert.equal((await roomRef(created.roomId).get()).data()!.currentTurn, 1);
});

test('最後の問題で終了し、再送や開始リクエストで再開しない', async () => {
  const created = await game(1);
  for (let index = 0; index < 3; index++) {
    assert.equal((await api(created.host, 'answer', { turnIndex: index, choiceIndex: [1, 2, 0][index] }, created.roomId)).status, 200);
    if (index < 2) {
      await turnRef(created.roomId, index).update({ advanceAt: Timestamp.fromMillis(Date.now() - 1) });
      assert.equal((await api(created.host, 'advance', { turnIndex: index }, created.roomId)).status, 200);
    }
  }
  assert.equal((await roomRef(created.roomId).get()).data()!.status, 'finished');
  assert.equal((await api(created.host, 'start', {}, created.roomId)).status, 200);
  assert.equal((await api(created.host, 'advance', { turnIndex: 2 }, created.roomId)).status, 200);
  assert.equal((await roomRef(created.roomId).collection('turns').get()).size, 3);
});

test('クライアントは未来の問題・他人の回答・直接のターン書き換えを読書きできない', async () => {
  const created = await game(); const outsider = await actor();
  const path = `rooms/${created.roomId}/turns`;
  assert.equal((await clientRead(`${path}/0`, created.host)).status, 200);
  assert.equal((await clientRead(`${path}/0`, outsider)).status, 403);
  assert.equal((await clientRead(path, created.host)).status, 403);
  await turnRef(created.roomId, 9).set({ index: 9, question: { prompt: '未来の問題' } });
  assert.equal((await clientRead(`${path}/9`, created.host)).status, 403);
  const update = await fetch(`http://127.0.0.1:8080/v1/projects/${projectId}/databases/(default)/documents/${path}/0`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${created.host.token}` },
    body: JSON.stringify({ fields: { status: { stringValue: 'result' } } }),
  });
  assert.equal(update.status, 403);
});

test('ルーム期限を過ぎると回答・進行・開始を拒否する', async () => {
  const created = await game();
  await roomRef(created.roomId).update({ expiresAt: Timestamp.fromMillis(Date.now() - 1000) });
  for (const action of ['answer', 'advance', 'start'] as const) {
    const body = action === 'answer' ? { turnIndex: 0, choiceIndex: 1 } : action === 'advance' ? { turnIndex: 0 } : {};
    assert.equal((await api(created.host, action, body, created.roomId)).status, 410);
  }
});

test('実クライアントSDKが回答を復元し、全員回答後の結果を購読する', async () => {
  const created = await game(1, false);
  const app = initializeApp({ projectId, apiKey: 'fake-api-key', authDomain: `${projectId}.firebaseapp.com` }, randomUUID());
  const auth = getAuth(app); connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  const db = getFirestore(app); connectFirestoreEmulator(db, '127.0.0.1', 8080);
  let stop: (() => void) | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const { user } = await signInAnonymously(auth);
    const guest = { uid: user.uid, token: await user.getIdToken() };
    assert.equal((await api(guest, 'join', { nickname: 'SDK参加者', inviteToken: created.inviteToken }, created.roomId)).status, 200);
    assert.equal((await api(created.host, 'start', {}, created.roomId)).status, 200);
    const ref = doc(db, 'rooms', created.roomId, 'turns', '0');
    const beforeAnswer = await getDoc(ref);
    assert.equal(/correctIndex|evidence/.test(JSON.stringify(beforeAnswer.data())), false);
    assert.equal((await api(guest, 'answer', { turnIndex: 0, choiceIndex: 1 }, created.roomId)).status, 200);
    assert.equal((await getDoc(doc(ref, 'answers', guest.uid))).data()!.choiceIndex, 1);
    await assert.rejects(() => getDoc(doc(ref, 'answers', created.host.uid)), (err: unknown) => (err as { code: string }).code === 'permission-denied');
    const reveal = new Promise<void>((resolve, reject) => {
      timer = setTimeout(() => reject(new Error('結果の同期がタイムアウトしました')), 10_000);
      stop = onSnapshot(ref, (snapshot) => {
        if (snapshot.data()?.status === 'result') {
          try { assert.equal(snapshot.data()!.result.correctCount, 1); resolve(); }
          catch (error) { reject(error); }
        }
      }, reject);
    });
    await Promise.all([reveal, api(created.host, 'answer', { turnIndex: 0, choiceIndex: 0 }, created.roomId).then((response) => assert.equal(response.status, 200))]);
  } finally {
    if (timer) clearTimeout(timer);
    stop?.(); await terminate(db); await deleteApp(app);
  }
});

test('終了したルームから同じ問題の新しい集合ルームを作り、元メンバーは同じルームへ入る', async () => {
  const game = await onlineGame();
  const outsider = await actor();
  // 終了前・メンバー以外・余分な入力は拒否する
  assert.equal((await api(game.host, 'rematch', { nickname: 'ホスト' }, game.roomId)).status, 409);
  await roomRef(game.roomId).update({ status: 'finished' });
  assert.equal((await api(outsider, 'rematch', { nickname: '部外者' }, game.roomId)).status, 403);
  assert.equal((await api(game.host, 'rematch', { nickname: 'ホスト', extra: 1 }, game.roomId)).status, 400);

  // 最初に押した人（ゲスト）がホストの新ルームができる
  const first = await api(game.guest, 'rematch', { nickname: 'ゲスト' }, game.roomId);
  assert.equal(first.status, 200);
  const next = await first.json() as { roomId: string; inviteToken: string };
  assert.match(next.roomId, /^[a-f0-9]{32}$/);
  assert.match(next.inviteToken, /^[\w-]{43}$/);
  assert.notEqual(next.roomId, game.roomId);
  const [oldRoom, newRoom] = await Promise.all([roomRef(game.roomId).get(), roomRef(next.roomId).get()]);
  const created = newRoom.data()!;
  assert.equal(created.status, 'waiting');
  assert.equal(created.hostUid, game.guest.uid);
  assert.equal(created.memberCount, 1);
  assert.equal(created.currentTurn, -1);
  assert.equal(created.quizReady, true);
  assert.equal(created.lectureTitle, oldRoom.data()!.lectureTitle);
  assert.equal(created.difficulty, oldRoom.data()!.difficulty);
  assert.equal(created.battleVersion, 2);
  assert.equal('battle' in created, false);
  const [oldSecret, newSecret] = await Promise.all([
    getAdminServices().db.doc(`roomSecrets/${game.roomId}`).get(),
    getAdminServices().db.doc(`roomSecrets/${next.roomId}`).get(),
  ]);
  assert.deepEqual(newSecret.data()!.questions, oldSecret.data()!.questions);
  assert.equal(created.questionCount, oldSecret.data()!.questions.length);
  assert.equal(newSecret.data()!.timeLimitSec, oldSecret.data()!.timeLimitSec);
  assert.equal('rematchInviteToken' in created, false);

  // 2人目以降は同じ新ルームに招待なしで入り、押し直しても人数は増えない
  for (let i = 0; i < 2; i++) {
    const again = await api(game.host, 'rematch', { nickname: 'ホスト' }, game.roomId);
    assert.equal(again.status, 200);
    assert.deepEqual(await again.json(), next);
  }
  assert.equal((await roomRef(next.roomId).get()).data()!.memberCount, 2);
  assert.equal((await roomRef(next.roomId).collection('members').doc(game.host.uid).get()).exists, true);

  // 新ルームはホストが開始でき、開始後に元メンバー以外は同じ操作で入れない
  assert.equal((await api(game.host, 'start', {}, next.roomId)).status, 403);
  assert.equal((await api(game.guest, 'start', {}, next.roomId)).status, 200);
  const late = await actor();
  await roomRef(game.roomId).collection('members').doc(late.uid).set({ nickname: '遅刻', joinedAt: Timestamp.now() });
  assert.equal((await api(late, 'rematch', { nickname: '遅刻' }, game.roomId)).status, 409);
});
