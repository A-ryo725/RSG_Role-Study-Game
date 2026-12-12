import { handleOnlineShop } from '@/lib/server/onlineShop';
export const runtime = 'nodejs';
export async function POST(request: Request, context: { params: Promise<{ roomId: string }> }) {
  return handleOnlineShop(request, (await context.params).roomId);
}
