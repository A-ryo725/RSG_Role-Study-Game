import { handleRoomRequest } from '@/lib/server/roomApi';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  return handleRoomRequest(request, 'create');
}
