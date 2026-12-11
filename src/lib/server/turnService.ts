import 'server-only';
import { Timestamp, type DocumentData, type Transaction } from 'firebase-admin/firestore';
import { getAdminServices } from './firebaseAdmin';
import { ROOM_CAPACITY, RoomError, type TurnResult, validateFields, validateRoomId } from '../roomContracts';

// サーバー内の問題型。正解・根拠を含むのでクライアントの型と分離する。
interface PrivateQuestion {
  id: string; prompt: string; choices: string[]; shortHint: string;
  stage: 'mob' | 'boss'; correctIndex: number; evidence: string;
}
const DEMO_QUESTIONS: PrivateQuestion[] = [
  { id: 'sync-1', prompt: '複数の更新を一まとまりとして確定する仕組みは？', choices: ['画像圧縮', 'トランザクション', 'スタイルシート', '音声合成'], shortHint: '途中までだけ成功するのを避けます。', stage: 'mob', correctIndex: 1, evidence: 'トランザクションは関連する読み書きを一まとまりとして確定します。' },
  { id: 'sync-2', prompt: 'APIが操作した本人を確定する方法は？', choices: ['入力された名前を使う', '本文のUIDを信用する', 'IDトークンを検証する', '画面の色で決める'], shortHint: 'サーバー側で確認します。', stage: 'boss', correctIndex: 2, evidence: 'APIは検証済みIDトークンからUIDを取得し、自己申告を信用しません。' },
  { id: 'sync-3', prompt: '参加前の人にルームの閲覧を許可してよい？', choices: ['いいえ', 'いつでもよい', 'URLが短ければよい', '名前が同じならよい'], shortHint: '本人確認と参加権限は別です。', stage: 'boss', correctIndex: 0, evidence: '認証済みでもルームの参加権限を確認する必要があります。' },
];
const REVEAL_MS = 3000;

export function assertDemoPreparationAllowed() {
  if (process.env.NODE_ENV === 'production' ||
      !process.env.FIREBASE_ADMIN_PROJECT_ID?.startsWith('demo-') ||
      process.env.FIREBASE_AUTH_EMULATOR_HOST !== '127.0.0.1:9099' ||
      process.env.FIRESTORE_EMULATOR_HOST !== '127.0.0.1:8080') {
    throw new RoomError(403, 'サンプル問題はローカルEmulatorでのみ準備できます。');
  }
}

async function loadMemberRoom(tx: Transaction, uid: string, roomId: string) {
  const { db } = getAdminServices();
  const roomRef = db.doc(`rooms/${validateRoomId(roomId)}`);
  const [room, member] = await Promise.all([tx.get(roomRef), tx.get(roomRef.collection('members').doc(uid))]);
  if (!room.exists || !member.exists) throw new RoomError(403, 'ルームの参加権限がありません。');
  const data = room.data()!;
  if (data.expiresAt.toMillis() <= Date.now()) throw new RoomError(410, 'ルームの有効期限が切れています。');
  return { roomRef, data };
}

function publicTurn(question: PrivateQuestion, index: number, now: Timestamp, timeLimitSec: number) {
  // プロパティを明示して、correctIndexやevidenceの混入を防ぐ。
  return { index, status: 'answering', question: {
    id: question.id, prompt: question.prompt, choices: question.choices,
    shortHint: question.shortHint, stage: question.stage,
  }, startedAt: now, deadlineAt: Timestamp.fromMillis(now.toMillis() + timeLimitSec * 1000), answeredUids: [] };
}

function summarize(question: PrivateQuestion, uids: string[], answers: Map<string, DocumentData>): TurnResult {
  const rows = uids.map((uid) => {
    const answer = answers.get(uid);
    return { uid, choiceIndex: answer?.choiceIndex ?? null,
      correct: answer?.choiceIndex === question.correctIndex, elapsedMs: answer?.elapsedMs ?? null };
  });
  return { correctIndex: question.correctIndex, evidence: question.evidence,
    correctCount: rows.filter((row) => row.correct).length, totalCount: uids.length, answers: rows };
}

function turnIndex(raw: unknown) {
  if (!Number.isInteger(raw) || (raw as number) < 0 || (raw as number) > 99) throw new RoomError(400, 'ターン番号を確認してください。');
  return raw as number;
}

export async function prepareDemoQuiz(uid: string, roomId: string, raw: unknown) {
  assertDemoPreparationAllowed();
  const input = validateFields(raw, ['timeLimitSec']);
  const limit = input.timeLimitSec ?? 10;
  if (![10, 15, 20].includes(limit as number)) throw new RoomError(400, '制限時間を確認してください。');
  const { db } = getAdminServices();
  return db.runTransaction(async (tx) => {
    const { roomRef, data } = await loadMemberRoom(tx, uid, roomId);
    if (data.hostUid !== uid) throw new RoomError(403, 'ホストだけが問題を準備できます。');
    if (data.status !== 'waiting') throw new RoomError(409, '開始後は問題を変更できません。');
    const secretRef = db.doc(`roomSecrets/${roomId}`);
    await tx.get(secretRef);
    tx.update(secretRef, { questions: DEMO_QUESTIONS, timeLimitSec: limit });
    tx.update(roomRef, { quizReady: true, questionCount: DEMO_QUESTIONS.length });
    return { questionCount: DEMO_QUESTIONS.length, timeLimitSec: limit };
  });
}

export async function startGame(uid: string, roomId: string, raw: unknown) {
  validateFields(raw, []);
  const { db } = getAdminServices();
  return db.runTransaction(async (tx) => {
    const { roomRef, data } = await loadMemberRoom(tx, uid, roomId);
    if (data.hostUid !== uid) throw new RoomError(403, 'ホストだけが開始できます。');
    if (data.status !== 'waiting') return { changed: false, status: data.status };
    const [secret, members] = await Promise.all([tx.get(db.doc(`roomSecrets/${roomId}`)), tx.get(roomRef.collection('members'))]);
    const questions = secret.data()?.questions as PrivateQuestion[] | undefined;
    if (!data.quizReady || !questions?.length) throw new RoomError(409, '先に問題を準備してください。');
    if (!members.size || members.size > ROOM_CAPACITY) throw new RoomError(409, '参加人数を確認してください。');
    const now = Timestamp.now();
    tx.create(roomRef.collection('turns').doc('0'), publicTurn(questions[0], 0, now, secret.data()!.timeLimitSec));
    tx.update(roomRef, { status: 'answering', currentTurn: 0,
      participantUids: members.docs.map((member) => member.id), questionCount: questions.length });
    return { changed: true, status: 'answering', currentTurn: 0 };
  });
}

async function loadTurn(tx: Transaction, roomRef: FirebaseFirestore.DocumentReference,
  data: DocumentData, index: number) {
  const { db } = getAdminServices();
  const ref = roomRef.collection('turns').doc(String(index));
  const uids = data.participantUids as string[];
  const [turn, secret, ...answers] = await Promise.all([
    tx.get(ref), tx.get(db.doc(`roomSecrets/${roomRef.id}`)),
    ...uids.map((uid) => tx.get(ref.collection('answers').doc(uid))),
  ]);
  if (!turn.exists) throw new RoomError(409, 'このターンはまだ始まっていません。');
  const answerMap = new Map<string, DocumentData>();
  answers.forEach((answer, i) => { if (answer.exists) answerMap.set(uids[i], answer.data()!); });
  return { ref, turn: turn.data()!, secret: secret.data()!, uids, answers: answerMap };
}

function finishTurn(tx: Transaction, roomRef: FirebaseFirestore.DocumentReference, data: DocumentData,
  state: Awaited<ReturnType<typeof loadTurn>>, now: Timestamp) {
  const question = state.secret.questions[state.turn.index] as PrivateQuestion;
  const final = state.turn.index === state.secret.questions.length - 1;
  tx.update(state.ref, { status: 'result', closedAt: now,
    advanceAt: Timestamp.fromMillis(now.toMillis() + REVEAL_MS), answeredUids: [...state.answers.keys()],
    result: summarize(question, state.uids, state.answers) });
  tx.update(roomRef, { status: final ? 'finished' : 'result' });
  return { changed: true, status: final ? 'finished' : 'result', currentTurn: data.currentTurn };
}

export async function answerTurn(uid: string, roomId: string, raw: unknown) {
  const input = validateFields(raw, ['turnIndex', 'choiceIndex']);
  const index = turnIndex(input.turnIndex);
  if (!Number.isInteger(input.choiceIndex)) throw new RoomError(400, '回答を確認してください。');
  const choiceIndex = input.choiceIndex as number;
  const { db } = getAdminServices();
  return db.runTransaction(async (tx) => {
    const { roomRef, data } = await loadMemberRoom(tx, uid, roomId);
    if (data.currentTurn !== index || !data.participantUids?.includes(uid)) throw new RoomError(409, '現在のターンを確認してください。');
    const state = await loadTurn(tx, roomRef, data, index);
    const existing = state.answers.get(uid);
    if (existing) {
      if (existing.choiceIndex !== choiceIndex) throw new RoomError(409, '送信済みの回答は変更できません。');
      return { accepted: true, duplicate: true };
    }
    const now = Timestamp.now();
    if (data.status !== 'answering' || state.turn.status !== 'answering' ||
        now.toMillis() >= state.turn.deadlineAt.toMillis()) throw new RoomError(409, '回答の受付は終了しています。');
    if (choiceIndex < 0 || choiceIndex >= state.turn.question.choices.length) throw new RoomError(400, '選択肢を確認してください。');
    const answer = { choiceIndex, answeredAt: now, elapsedMs: Math.max(0, now.toMillis() - state.turn.startedAt.toMillis()) };
    state.answers.set(uid, answer);
    tx.create(state.ref.collection('answers').doc(uid), answer);
    if (state.answers.size === state.uids.length) finishTurn(tx, roomRef, data, state, now);
    else tx.update(state.ref, { answeredUids: [...state.answers.keys()] });
    return { accepted: true, duplicate: false };
  });
}

export async function advanceGame(uid: string, roomId: string, raw: unknown) {
  const input = validateFields(raw, ['turnIndex']);
  const index = turnIndex(input.turnIndex);
  const { db } = getAdminServices();
  return db.runTransaction(async (tx) => {
    const { roomRef, data } = await loadMemberRoom(tx, uid, roomId);
    if (!data.participantUids?.includes(uid)) throw new RoomError(403, '開始時の参加権限がありません。');
    if (index < data.currentTurn || data.status === 'finished') return { changed: false, currentTurn: data.currentTurn, status: data.status };
    if (index !== data.currentTurn) throw new RoomError(409, '現在のターンを確認してください。');
    const state = await loadTurn(tx, roomRef, data, index);
    const now = Timestamp.now();
    if (data.status === 'answering') {
      if (now.toMillis() < state.turn.deadlineAt.toMillis()) throw new RoomError(409, '回答の受付中です。');
      return finishTurn(tx, roomRef, data, state, now);
    }
    if (data.status !== 'result' || now.toMillis() < state.turn.advanceAt.toMillis()) throw new RoomError(409, '結果の表示中です。');
    const nextIndex = index + 1;
    tx.create(roomRef.collection('turns').doc(String(nextIndex)), publicTurn(state.secret.questions[nextIndex], nextIndex, now, state.secret.timeLimitSec));
    tx.update(roomRef, { status: 'answering', currentTurn: nextIndex });
    return { changed: true, status: 'answering', currentTurn: nextIndex };
  });
}
