import 'server-only';
import { RoomError } from '../roomContracts';
import { requireRoomUser } from './roomApi';

// ルーム参加前の処理なので、匿名を含む本人確認だけを共通の検証処理に委ねる。
export async function checkMaterialAuth(request: Request): Promise<Response | null> {
  try {
    await requireRoomUser(request);
    return null;
  } catch (error) {
    const status = error instanceof RoomError ? error.status : 503;
    const message = status === 401 ? 'ログインし直してから資料を送信してください。'
      : status === 403 ? '許可されていない送信元です。'
      : '認証サービスを利用できません。時間をおいて再度お試しください。';
    return Response.json({ error: message }, { status, headers: { 'Cache-Control': 'no-store' } });
  }
}
