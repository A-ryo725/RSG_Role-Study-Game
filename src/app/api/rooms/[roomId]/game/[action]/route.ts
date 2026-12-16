import { handleRoomRequest } from '@/lib/server/roomApi';
import type { GameAction } from '@/lib/roomContracts';

export const runtime = 'nodejs';

export async function POST(request: Request, context: { params: Promise<{ roomId: string; action: string }> }) {
  const { roomId, action } = await context.params;
  if (!['prepare-demo', 'start', 'answer', 'advance', 'ready', 'loaded'].includes(action)) {
    return Response.json({ error: '操作が見つかりません。' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  }
  return handleRoomRequest(request, action as GameAction, roomId);
}
