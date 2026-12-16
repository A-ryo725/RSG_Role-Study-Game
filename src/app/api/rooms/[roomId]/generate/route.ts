import { handleRoomGeneration } from '@/lib/server/roomGeneration';
export const runtime = 'nodejs';
export const maxDuration = 300;
export async function POST(request: Request, context: { params: Promise<{ roomId: string }> }) {
  return handleRoomGeneration(request, (await context.params).roomId);
}
