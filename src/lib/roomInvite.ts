/** 招待の秘密部分をクエリやAPIログへ載せず、フラグメントで渡す。 */
export function parseRoomInvite(input: string, origin: string): string {
  const value = input.trim();
  const code = value.match(/^([a-f0-9]{32})\.([\w-]{43})$/);
  if (code) return `/lobby/${code[1]}#invite=${code[2]}`;
  const url = new URL(value, origin);
  const token = new URLSearchParams(url.hash.slice(1)).get('invite');
  const room = new URLSearchParams(url.hash.slice(1)).get('room');
  if (url.origin === origin && url.pathname === '/raid' && !url.search &&
      /^[a-f0-9]{32}$/.test(room ?? '') && /^[\w-]{43}$/.test(token ?? '')) {
    return `/lobby/${room}#invite=${token}`;
  }
  if (url.origin !== origin || !/^\/lobby\/[a-f0-9]{32}$/.test(url.pathname) ||
      url.search || !/^[\w-]{43}$/.test(token ?? '')) {
    throw new Error('このサイトの招待リンク、または参加コードを入力してください。');
  }
  return `${url.pathname}#invite=${token}`;
}
