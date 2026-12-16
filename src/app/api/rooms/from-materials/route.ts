import { handleMaterialRoom } from '@/lib/server/materialRoom';

export const runtime = 'nodejs';
export const maxDuration = 300;
export async function POST(request: Request) { return handleMaterialRoom(request); }
