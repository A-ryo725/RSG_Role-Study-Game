import 'server-only';
import { Timestamp, type DocumentData, type Transaction } from 'firebase-admin/firestore';
import { getAdminServices } from './firebaseAdmin';
import { BATTLE_INTRO_MS, BATTLE_LOAD_WAIT_MS, BOSS_INTRO_MS, ROOM_CAPACITY, RoomError, type TurnResult, validateFields, validateRoomId } from '../roomContracts';
import { createOnlineBattle, nextOnlineQuestion, settleOnlineBattle } from './onlineBattle';
import type { OnlineBattle } from '../roomContracts';
import type { QuizQuestion } from '@/types';
import { getAdvanceDeadlineMs, shouldAdvance } from '../battle/advance';
import { updateMissedQueue } from '../battle/questionQueue';
import { buildOnlineMonster, onlineMonsterId } from './onlineRanch';
import type { RanchMonster } from '@/types';
import { computeEarnedExp } from '../level';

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

export async function loadMemberRoom(tx: Transaction, uid: string, roomId: string) {
  const { db } = getAdminServices();
  const roomRef = db.doc(`rooms/${validateRoomId(roomId)}`);
  const [room, member] = await Promise.all([tx.get(roomRef), tx.get(roomRef.collection('members').doc(uid))]);
  if (!room.exists || !member.exists) throw new RoomError(403, 'ルームの参加権限がありません。');
  const data = room.data()!;
  if (data.expiresAt.toMillis() <= Date.now()) throw new RoomError(410, 'ルームの有効期限が切れています。');
  return { roomRef, data };
}

function publicTurn(question: PrivateQuestion, index: number, now: Timestamp, timeLimitSec: number, battle?: OnlineBattle | null, introMs = 0) {
  // 開始演出がある問題は、回答の開始（回答時間の起点）と締切を演出の長さだけ遅らせる
  const startedAt = Timestamp.fromMillis(now.toMillis() + introMs);
  // プロパティを明示して、correctIndexやevidenceの混入を防ぐ。
  return { index, status: 'answering', question: {
    id: question.id, prompt: question.prompt, choices: question.choices,
    shortHint: battle ? '' : question.shortHint, stage: question.stage,
  }, startedAt, deadlineAt: Timestamp.fromMillis(startedAt.toMillis() + timeLimitSec * 1000), answeredUids: [],
    ...(battle ? { battleAtStart: { enemy: battle.enemy, teamHp: battle.teamHp } } : {}) };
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
  if (!Number.isInteger(raw) || (raw as number) < 0 || (raw as number) > 9999) throw new RoomError(400, 'ターン番号を確認してください。');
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
    const participantUids = members.docs.map(member => member.id);
    const battle = data.battleVersion === 2 ? createOnlineBattle(data.difficulty, participantUids) : null;
    const first = battle ? questions.find(q => q.stage === 'mob') : questions[0];
    if (!first) throw new RoomError(409, '雑魚戦の問題を準備してください。');
    // バトルの1問目は、全員の読み込み完了（markBattleLoaded）を待ってから回答を始める。
    // 待つ間の回答開始は「最大の待ち時間＋開始演出」の後にしておき、全員がそろったら早める。
    tx.create(roomRef.collection('turns').doc('0'), {
      ...publicTurn(first, 0, now, secret.data()!.timeLimitSec, battle, battle ? BATTLE_LOAD_WAIT_MS + BATTLE_INTRO_MS : 0),
      ...(battle ? { waitingForLoad: true, loadedUids: [] } : {}),
    });
    if (battle) tx.update(secret.ref, { askedIds: [first.id], missedIds: [] });
    tx.update(roomRef, { status: 'answering', currentTurn: 0,
      participantUids, questionCount: questions.length, ...(battle ? { battle } : {}) });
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

/** バトル終了時（final=true）だけ全員分のウォレット・報酬記録・牧場キャラを並列1往復で読み取る */
async function loadBattleWallets(
  tx: Transaction,
  roomId: string,
  lectureTitle: string,
  uids: string[],
) {
  const { db } = getAdminServices();
  const monsterId = onlineMonsterId(lectureTitle, roomId);
  return Promise.all(uids.map(async (uid) => {
    const wallet = db.collection('onlineWallets').doc(uid);
    const receipt = wallet.collection('rewards').doc(roomId);
    const monster = db.doc(`onlineRanches/${uid}/monsters/${monsterId}`);
    const [monsterSnap, walletSnap, receiptSnap] = await Promise.all([
      tx.get(monster),
      tx.get(wallet),
      tx.get(receipt),
    ]);
    const walletData = walletSnap.data();
    return {
      uid,
      wallet,
      receipt,
      monster,
      previousMonster: monsterSnap.data()?.monster as RanchMonster | undefined,
      balance: walletData?.points ?? 0,
      exp: typeof walletData?.exp === 'number' ? walletData.exp : 0,
      granted: receiptSnap.exists,
    };
  }));
}

async function finishTurn(tx: Transaction, roomRef: FirebaseFirestore.DocumentReference, data: DocumentData,
  state: Awaited<ReturnType<typeof loadTurn>>, now: Timestamp,
  pendingAnswerWrite?: { uid: string; answer: DocumentData }) {
  const question = (data.battle ? state.secret.questions.find((q: PrivateQuestion) => q.id === state.turn.question.id)
    : state.secret.questions[state.turn.index]) as PrivateQuestion;
  const result = summarize(question, state.uids, state.answers);
  const battle = data.battle ? settleOnlineBattle(data.battle, result, state.secret.timeLimitSec, state.turn.shieldActive === true) : null;
  const final = battle ? battle.outcome !== null : state.turn.index === state.secret.questions.length - 1;
  // Firestore トランザクション規約に従い、全ての write より前に必要な read を済ませる
  const wallets = battle && final
    ? await loadBattleWallets(tx, roomRef.id, data.lectureTitle, state.uids)
    : [];
  if (pendingAnswerWrite) {
    tx.create(state.ref.collection('answers').doc(pendingAnswerWrite.uid), pendingAnswerWrite.answer);
  }
  if (battle) {
    const missedIds = state.secret.missedIds ?? [];
    const missed = updateMissedQueue(missedIds, question.id, {
      missed: result.correctCount < result.totalCount, fromMissed: missedIds.includes(question.id) });
    const playerMistakes: Record<string, string[]> = { ...(state.secret.playerMistakes ?? {}) };
    for (const answer of result.answers) {
      if (!answer.correct) playerMistakes[answer.uid] = [...new Set([...(playerMistakes[answer.uid] ?? []), question.id])].slice(0, 3);
    }
    tx.update(getAdminServices().db.doc(`roomSecrets/${roomRef.id}`), { missedIds: missed, playerMistakes });
    if (final) for (const wallet of wallets) {
      if (wallet.granted) continue;
      const player = battle.players[wallet.uid];
      // EXPはステージクリア時だけ、獲得単位Ptと同じ量を加算する。付与前の値も残し、リザルトのレベルアップ表示に使う。
      const expGained = computeEarnedExp(battle.outcome === 'victory', player.earnedPoints);
      tx.create(wallet.receipt, { roomId: roomRef.id, points: player.earnedPoints,
        maxCombo: player.maxCombo, outcome: battle.outcome, expGained, expBefore: wallet.exp, grantedAt: now });
      tx.set(wallet.wallet, { points: wallet.balance + player.earnedPoints, exp: wallet.exp + expGained, updatedAt: now }, { merge: true });
      if (battle.outcome === 'victory') {
        const asked = (state.secret.askedIds ?? []) as string[];
        const mistakes = (playerMistakes[wallet.uid] ?? []).filter(id => asked.includes(id));
        const reviewIds = mistakes.length ? mistakes : asked;
        const monster = buildOnlineMonster(data.lectureTitle, state.secret.questions as QuizQuestion[], reviewIds, wallet.previousMonster, roomRef.id);
        // 報酬記録と同じトランザクション・同じ再送判定で、仲間の二重追加も防ぐ。
        tx.set(wallet.monster, { monster, sourceRoomId: roomRef.id, updatedAt: now });
      }
    }
  }
  tx.update(state.ref, { status: 'result', closedAt: now,
    advanceAt: Timestamp.fromMillis(now.toMillis() + (battle ? 30_000 : REVEAL_MS)),
    readyUids: [], firstReadyAt: null, answeredUids: [...state.answers.keys()], result });
  tx.update(roomRef, { status: final ? 'finished' : 'result', ...(battle ? { battle } : {}) });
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
    if (state.answers.size === state.uids.length) {
      await finishTurn(tx, roomRef, data, state, now, { uid, answer });
    } else {
      tx.create(state.ref.collection('answers').doc(uid), answer);
      tx.update(state.ref, { answeredUids: [...state.answers.keys()] });
    }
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
      return await finishTurn(tx, roomRef, data, state, now);
    }
    if (data.battle) {
      if (data.status !== 'result' || !shouldAdvance({ readyCount: state.turn.readyUids?.length ?? 0,
        playerCount: state.uids.length, nowMs: now.toMillis(), revealAtMs: state.turn.closedAt.toMillis(),
        firstReadyAtMs: state.turn.firstReadyAt?.toMillis() ?? null })) throw new RoomError(409, '結果の表示中です。');
    } else if (data.status !== 'result' || now.toMillis() < state.turn.advanceAt.toMillis()) throw new RoomError(409, '結果の表示中です。');
    const nextIndex = index + 1;
    let question = state.secret.questions[nextIndex];
    if (data.battle) {
      question = nextOnlineQuestion(state.secret.questions as QuizQuestion[], (data.battle as OnlineBattle).enemy.kind,
        state.secret.askedIds ?? [], state.secret.missedIds ?? []);
      if (!question) throw new RoomError(409, data.generationComplete ? 'この段階の問題を補充してください。' : '次の問題を生成しています。');
      tx.update(db.doc(`roomSecrets/${roomId}`), { askedIds: [...new Set([...(state.secret.askedIds ?? []), question.id])] });
    }
    // 雑魚からボスへ移る問題は、ボス出現演出の分だけ回答開始と締切を遅らせる
    const toBoss = !!data.battle && state.turn.battleAtStart?.enemy?.kind === 'mob' && (data.battle as OnlineBattle).enemy.kind === 'boss';
    tx.create(roomRef.collection('turns').doc(String(nextIndex)), publicTurn(question, nextIndex, now, state.secret.timeLimitSec, data.battle, toBoss ? BOSS_INTRO_MS : 0));
    tx.update(roomRef, { status: 'answering', currentTurn: nextIndex });
    return { changed: true, status: 'answering', currentTurn: nextIndex };
  });
}

/**
 * バトル画面の読み込み完了を受け付ける（1問目だけ）。
 * 全員がそろったら、開始演出の長さだけ後を回答開始にし、締切もそこから数え直す。
 */
export async function markBattleLoaded(uid: string, roomId: string, raw: unknown) {
  const index = turnIndex(validateFields(raw, ['turnIndex']).turnIndex);
  const { db } = getAdminServices();
  return db.runTransaction(async tx => {
    const { roomRef, data } = await loadMemberRoom(tx, uid, roomId);
    if (!data.participantUids?.includes(uid)) throw new RoomError(403, '参加権限がありません。');
    if (!data.battle || index !== 0 || data.currentTurn !== 0 || data.status !== 'answering') return { changed: false };
    const ref = roomRef.collection('turns').doc('0');
    const [turnSnap, secret] = await Promise.all([tx.get(ref), tx.get(db.doc(`roomSecrets/${roomId}`))]);
    const turn = turnSnap.data();
    if (!turn || turn.status !== 'answering' || turn.waitingForLoad !== true) return { changed: false };
    const loadedUids = [...new Set<string>([...(turn.loadedUids ?? []), uid])];
    const allLoaded = (data.participantUids as string[]).every(id => loadedUids.includes(id));
    if (!allLoaded) {
      tx.update(ref, { loadedUids });
      return { changed: true, allLoaded: false };
    }
    // 最大の待ち時間より後にはしない（すでに待ち時間を過ぎていれば、決まっていた開始時刻のまま）
    const startMs = Math.min(Date.now() + BATTLE_INTRO_MS, turn.startedAt.toMillis());
    const timeLimitSec = secret.data()!.timeLimitSec as number;
    tx.update(ref, { loadedUids, waitingForLoad: false, startedAt: Timestamp.fromMillis(startMs),
      deadlineAt: Timestamp.fromMillis(startMs + timeLimitSec * 1000) });
    return { changed: true, allLoaded: true };
  });
}

export async function readyForNext(uid: string, roomId: string, raw: unknown) {
  const index = turnIndex(validateFields(raw, ['turnIndex']).turnIndex);
  const { db } = getAdminServices();
  return db.runTransaction(async tx => {
    const { roomRef, data } = await loadMemberRoom(tx, uid, roomId);
    if (!data.participantUids?.includes(uid)) throw new RoomError(403, '参加権限がありません。');
    if (!data.battle || data.status !== 'result' || data.currentTurn !== index) throw new RoomError(409, '結果表示中に操作してください。');
    const ref = roomRef.collection('turns').doc(String(index));
    const turn = (await tx.get(ref)).data()!;
    const readyUids = [...new Set<string>([...(turn.readyUids ?? []), uid])];
    const firstReadyAt = turn.firstReadyAt ?? Timestamp.now();
    const deadline = readyUids.length === data.participantUids.length ? Date.now()
      : getAdvanceDeadlineMs(turn.closedAt.toMillis(), firstReadyAt.toMillis());
    tx.update(ref, { readyUids, firstReadyAt, advanceAt: Timestamp.fromMillis(deadline) });
    return { ready: true };
  });
}
