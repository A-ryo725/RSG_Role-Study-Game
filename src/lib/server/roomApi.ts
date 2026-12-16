import 'server-only';
import { getAdminServices } from './firebaseAdmin';
import { consumeRoomQuota, createLobby, joinLobby, rematchLobby } from './roomService';
import { RoomError, type RoomAction, validateRoomId } from '../roomContracts';
import { isSameRoomOrigin } from '../roomOrigin';
import { answerTurn, advanceGame, assertDemoPreparationAllowed, prepareDemoQuiz, startGame, readyForNext, markBattleLoaded } from './turnService';

export async function readSmallJson(request: Request): Promise<unknown> {
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') {
    throw new RoomError(415, 'JSON形式で送信してください。');
  }
  const reader = request.body?.getReader();
  if (!reader) throw new RoomError(400, '入力内容を確認してください。');
  const chunks: Uint8Array[] = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 4096) {
        await reader.cancel();
        throw new RoomError(413, '入力内容が大きすぎます。');
      }
      chunks.push(value);
    }
    try { return JSON.parse(Buffer.concat(chunks).toString('utf8')); }
    catch { throw new RoomError(400, '入力内容を確認してください。'); }
  } finally { reader.releaseLock(); }
}

export async function requireRoomUser(request: Request): Promise<string> {
  if (!isSameRoomOrigin(request)) throw new RoomError(403, '許可されていない送信元です。');
  const token = request.headers.get('authorization')?.match(/^Bearer ([\w.-]{1,8192})$/)?.[1];
  if (!token) throw new RoomError(401, 'ログインしてから操作してください。');
  const { auth } = getAdminServices();
  try { return (await auth.verifyIdToken(token, true)).uid; }
  catch { throw new RoomError(401, 'ログイン状態を確認して再試行してください。'); }
}

export async function handleRoomRequest(request: Request, action: RoomAction, roomId?: string) {
  const headers: Record<string, string> = { 'Cache-Control': 'no-store' };
  try {
    const uid = await requireRoomUser(request);
    if (action !== 'create') validateRoomId(roomId ?? '');
    if (action === 'prepare-demo') assertDemoPreparationAllowed();
    const body = await readSmallJson(request);
    await consumeRoomQuota(uid, action);
    const result = await ({
      create: () => createLobby(uid, body), join: () => joinLobby(uid, roomId!, body),
      rematch: () => rematchLobby(uid, roomId!, body),
      'prepare-demo': () => prepareDemoQuiz(uid, roomId!, body), start: () => startGame(uid, roomId!, body),
      answer: () => answerTurn(uid, roomId!, body), advance: () => advanceGame(uid, roomId!, body),
      ready: () => readyForNext(uid, roomId!, body),
      loaded: () => markBattleLoaded(uid, roomId!, body),
    }[action])();
    return Response.json(result, { status: action === 'create' ? 201 : 200, headers });
  } catch (error) {
    if (error instanceof RoomError) {
      if (error.retryAfter) headers['Retry-After'] = String(error.retryAfter);
      return Response.json({ error: error.message }, { status: error.status, headers });
    }
    // SDK例外には内部パス・資格情報などが含まれ得るため、本文にもログにも出さない。
    return Response.json({ error: 'ルームの操作に失敗しました。設定や接続を確認して再試行してください。' }, { status: 503, headers });
  }
}
