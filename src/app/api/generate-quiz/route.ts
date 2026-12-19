import { NextResponse } from 'next/server';
import { checkMaterialAuth } from '@/lib/server/materialAuth';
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
    maxRequests: 16,
    windowMs: 60_000,
  });
  if (rateError) return rateError;
  const authError = await checkMaterialAuth(request);
  if (authError) return authError;

  try {
    // 1人用バトルは段階(stage)・問題数(count)・出題済み問題(excludePrompts)を指定して分割生成する
    const result = await generateMaterialQuiz(await request.formData(), { allowBatchOptions: true });
    if (result instanceof Response) return result;
    return NextResponse.json(result);
  } catch (err) {
    console.error('[generate-quiz] 処理に失敗しました');
    const classified = classifyGeminiError(err);
    return NextResponse.json({ error: classified.message }, { status: classified.status });
  }
}
