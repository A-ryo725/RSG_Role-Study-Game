import { handleMaterialRoom } from '@/lib/server/materialRoom';

export const runtime = 'nodejs';
export const maxDuration = 60;
export async function POST(request: Request) { return handleMaterialRoom(request); }
