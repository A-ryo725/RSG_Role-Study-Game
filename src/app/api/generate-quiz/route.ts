import { NextResponse } from 'next/server';
import {
  checkRateLimit,
  verifySameOrigin,
} from '@/lib/apiSecurity';
import { classifyGeminiError } from '@/lib/geminiQuiz';
import { generateMaterialQuiz } from '@/lib/server/materialQuiz';

// Buffer を使うため Node.js ランタイムを明示
export const runtime = 'nodejs';

export async function POST(request: Request) {
  const originError = verifySameOrigin(request);
  if (originError) return originError;

  const rateError = checkRateLimit(request, {
    bucket: 'generate-quiz',
    maxRequests: 6,
    windowMs: 60_000,
  });
  if (rateError) return rateError;

  try {
    const result = await generateMaterialQuiz(await request.formData());
    if (result instanceof Response) return result;
    return NextResponse.json(result);
  } catch (err) {
    console.error('[generate-quiz error]', err);
    const classified = classifyGeminiError(err);
    return NextResponse.json({ error: classified.message }, { status: classified.status });
  }
}
