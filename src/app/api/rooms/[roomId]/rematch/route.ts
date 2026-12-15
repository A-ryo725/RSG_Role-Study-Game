import { handleRoomRequest } from '@/lib/server/roomApi';

export const runtime = 'nodejs';

export async function POST(request: Request, context: { params: Promise<{ roomId: string }> }) {
  return handleRoomRequest(request, 'rematch', (await context.params).roomId);
}
