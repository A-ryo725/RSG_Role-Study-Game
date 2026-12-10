import { NextResponse } from 'next/server';

interface RateLimitEntry {
  count: number;
  resetAt: number;
}

const rateLimitStore = new Map<string, RateLimitEntry>();
const MAX_RATE_LIMIT_ENTRIES = 2000;

function extractClientIp(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  return realIp || 'local';
}

function pruneExpiredRateLimits(now: number) {
  for (const [key, entry] of rateLimitStore.entries()) {
    if (entry.resetAt <= now) {
      rateLimitStore.delete(key);
    }
  }
  // 極端なメモリ増加を防ぐため上限超過時は古いものから間引く
  while (rateLimitStore.size > MAX_RATE_LIMIT_ENTRIES) {
    const oldestKey = rateLimitStore.keys().next().value;
    if (!oldestKey) break;
    rateLimitStore.delete(oldestKey);
  }
}

/** 外部サイトからの不正なクロスオリジン API 呼び出しを拒否する */
export function verifySameOrigin(request: Request): NextResponse | null {
  const origin = request.headers.get('origin');
  if (!origin) return null;

  const hostHeader =
    request.headers.get('x-forwarded-host')?.split(',')[0]?.trim() ||
    request.headers.get('host')?.trim();
  if (!hostHeader) return null;

  try {
    const originHost = new URL(origin).host;
    if (originHost !== hostHeader) {
      return NextResponse.json(
        { error: '許可されていない送信元からのリクエストです' },
        { status: 403 }
      );
    }
    return null;
  } catch {
    return NextResponse.json(
      { error: '許可されていない送信元からのリクエストです' },
      { status: 403 }
    );
  }
}

/** IP ごとのアクセス頻度制限（API クォータ枯渇・連打攻撃の抑止） */
export function checkRateLimit(
  request: Request,
  options: { bucket: string; maxRequests: number; windowMs: number }
): NextResponse | null {
  const now = Date.now();
  if (rateLimitStore.size > 500) {
    pruneExpiredRateLimits(now);
  }

  const key = `${options.bucket}:${extractClientIp(request)}`;
  const existing = rateLimitStore.get(key);

  if (!existing || existing.resetAt <= now) {
    rateLimitStore.set(key, { count: 1, resetAt: now + options.windowMs });
    return null;
  }

  if (existing.count >= options.maxRequests) {
    const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return NextResponse.json(
      { error: '短時間にリクエストが集中しています。少し待ってから再度お試しください。' },
      {
        status: 429,
        headers: { 'Retry-After': String(retryAfterSec) },
      }
    );
  }

  existing.count += 1;
  return null;
}

/** 講義タイトル入力から制御文字・改行を取り除き長さを制限する */
export function sanitizeLectureTitle(raw: unknown): string {
  const cleaned = String(raw || '')
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return cleaned || '講義資料';
}
