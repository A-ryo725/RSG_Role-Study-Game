import 'server-only';
import { Timestamp } from 'firebase-admin/firestore';
import { getAdminServices } from './firebaseAdmin';
import { loadMemberRoom } from './turnService';
import { consumeRoomQuota } from './roomService';
import { readSmallJson, requireRoomUser } from './roomApi';
import { RoomError, validateFields, validateRoomId } from '../roomContracts';
import { ONLINE_ITEMS, type OnlineItemId, type OnlineItemEffects } from '../onlineItems';
import type { QuizQuestion } from '@/types';

function itemId(value: unknown): OnlineItemId {
  if (typeof value !== 'string' || !Object.hasOwn(ONLINE_ITEMS, value)) throw new RoomError(400, 'アイテムを確認してください。');
  return value as OnlineItemId;
}

export async function purchaseOnlineItem(uid: string, raw: unknown) {
  const input = validateFields(raw, ['itemId', 'requestId']);
  const id = itemId(input.itemId);
  if (typeof input.requestId !== 'string' || !/^[a-f0-9-]{36}$/.test(input.requestId)) throw new RoomError(400, '購入番号を確認してください。');
  const { db } = getAdminServices();
  const walletRef = db.doc(`onlineWallets/${uid}`);
  const receiptRef = walletRef.collection('purchases').doc(input.requestId);
  return db.runTransaction(async tx => {
    const [wallet, receipt] = await Promise.all([tx.get(walletRef), tx.get(receiptRef)]);
    if (receipt.exists) {
      if (receipt.data()!.itemId !== id) throw new RoomError(409, '同じ購入番号を別の商品には使えません。');
      return { purchased: true, duplicate: true };
    }
    const points = wallet.data()?.points ?? 0;
    const items = wallet.data()?.items ?? {};
    const cost = ONLINE_ITEMS[id].cost;
    if (points < cost) throw new RoomError(409, 'オンラインPtが足りません。');
    if ((items[id] ?? 0) >= 99) throw new RoomError(409, 'このアイテムは99個まで所持できます。');
    tx.set(walletRef, { points: points - cost, items: { ...items, [id]: (items[id] ?? 0) + 1 }, updatedAt: Timestamp.now() }, { merge: true });
    // 同じ要求の再送を、別の購入として処理しない。
    tx.create(receiptRef, { itemId: id, cost, createdAt: Timestamp.now() });
    return { purchased: true, duplicate: false };
  });
}

export async function consumeOnlineItem(uid: string, roomId: string, raw: unknown) {
  validateRoomId(roomId);
  const input = validateFields(raw, ['itemId', 'turnIndex']);
  const id = itemId(input.itemId);
  if (!Number.isSafeInteger(input.turnIndex) || (input.turnIndex as number) < 0) throw new RoomError(400, 'ターンを確認してください。');
  const { db } = getAdminServices();
  return db.runTransaction(async tx => {
    const { roomRef, data } = await loadMemberRoom(tx, uid, roomId);
    if (!data.battle || !data.participantUids?.includes(uid) || data.currentTurn !== input.turnIndex) throw new RoomError(409, '現在のオンラインバトルを確認してください。');
    const turnRef = roomRef.collection('turns').doc(String(input.turnIndex));
    const effectRef = turnRef.collection('items').doc(uid);
    const walletRef = db.doc(`onlineWallets/${uid}`);
    const [turnSnap, effectsSnap, wallet, answer, secret] = await Promise.all([
      tx.get(turnRef), tx.get(effectRef), tx.get(walletRef), tx.get(turnRef.collection('answers').doc(uid)), tx.get(db.doc(`roomSecrets/${roomId}`)),
    ]);
    const effects: OnlineItemEffects = effectsSnap.data() ?? {};
    if ((id === 'item-cut2' && effects.cutIndices) || (id === 'item-hint' && effects.hint !== undefined) || (id === 'item-shield' && effects.shieldUsed)) return { used: true, duplicate: true };
    const turn = turnSnap.data();
    if (!turn || data.status !== 'answering' || turn.status !== 'answering' || turn.deadlineAt.toMillis() <= Date.now() || answer.exists) throw new RoomError(409, 'アイテムは回答する前に使ってください。');
    const items = wallet.data()?.items ?? {};
    if (!(items[id] > 0)) throw new RoomError(409, 'アイテムを所持していません。');
    const question = (secret.data()?.questions as QuizQuestion[] | undefined)?.find(q => q.id === turn.question.id);
    if (!question) throw new RoomError(409, '問題を確認できませんでした。');
    if (id === 'item-cut2') {
      if (question.choices.length <= 2) throw new RoomError(409, '2択問題では使えません。');
      effects.cutIndices = question.choices.map((_, index) => index).filter(index => index !== question.correctIndex).slice(0, 2);
    } else if (id === 'item-hint') {
      effects.hint = `p.${question.pageNumber}: ${question.shortHint}`;
    } else {
      if (turn.shieldActive) throw new RoomError(409, 'このターンはすでにバリアが有効です。');
      effects.shieldUsed = true;
      // 味方HPは全員で共有するため、軽減もチーム全体に一度だけ適用する。
      tx.update(turnRef, { shieldActive: true });
    }
    tx.set(walletRef, { items: { ...items, [id]: items[id] - 1 }, updatedAt: Timestamp.now() }, { merge: true });
    tx.set(effectRef, effects);
    return { used: true, duplicate: false };
  });
}

export async function handleOnlineShop(request: Request, roomId?: string) {
  const headers: Record<string, string> = { 'Cache-Control': 'no-store' };
  try {
    const uid = await requireRoomUser(request);
    if (roomId !== undefined) validateRoomId(roomId);
    const body = await readSmallJson(request);
    await consumeRoomQuota(uid, roomId === undefined ? 'purchase' : 'use-item');
    return Response.json(roomId === undefined ? await purchaseOnlineItem(uid, body) : await consumeOnlineItem(uid, roomId, body), { headers });
  } catch (error) {
    if (error instanceof RoomError) {
      if (error.retryAfter) headers['Retry-After'] = String(error.retryAfter);
      return Response.json({ error: error.message }, { status: error.status, headers });
    }
    return Response.json({ error: '購入・使用を確認できません。同じ操作を再試行してください。' }, { status: 503, headers });
  }
}
