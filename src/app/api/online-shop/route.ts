import { handleOnlineShop } from '@/lib/server/onlineShop';
export const runtime = 'nodejs';
export async function POST(request: Request) { return handleOnlineShop(request); }
