export function isSameRoomOrigin(
  request: Pick<Request, 'url' | 'headers'>,
): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return true;

  let parsedOrigin: URL;
  try {
    parsedOrigin = new URL(origin);
  } catch {
    return false;
  }

  let requestUrl: URL;
  try {
    requestUrl = new URL(request.url);
  } catch {
    return false;
  }

  const proto = (
    request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim().replace(/:$/, '') ||
    requestUrl.protocol.replace(/:$/, '')
  ).toLowerCase();
  if (proto !== 'http' && proto !== 'https') {
    return false;
  }

  const host =
    request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    request.headers.get('host')?.trim() ||
    requestUrl.host;
  if (!host) {
    return false;
  }

  try {
    const expectedOrigin = new URL(`${proto}://${host}`).origin;
    return parsedOrigin.origin === expectedOrigin;
  } catch {
    return false;
  }
}
