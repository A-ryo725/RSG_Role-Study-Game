import { NextResponse } from 'next/server';
import {
  checkRateLimit,
  sanitizeLectureTitle,
  verifySameOrigin,
} from '@/lib/apiSecurity';
import {
  combineExtractedTexts,
  extractMaterialFromBuffer,
  hasValidMagicBytes,
  MAX_FILE_BYTES,
  MAX_FILES_COUNT,
  resolveSupportedMimeType,
} from '@/lib/extractMaterials';
import {
  classifyGeminiError,
  generateQuizFromMaterials,
  VisionFileInput,
} from '@/lib/geminiQuiz';
import { AnswerFormat, Difficulty } from '@/types';

// Buffer を使うため Node.js ランタイムを明示
export const runtime = 'nodejs';

/** excludePrompts（JSON文字列の配列）を最大60件・各200文字に整える。壊れていれば空配列 */
function parseExcludePrompts(value: FormDataEntryValue | null): string[] {
  if (typeof value !== 'string' || !value) return [];
  try {
    const parsed: unknown = JSON.parse(value);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p): p is string => typeof p === 'string')
      .map((p) => p.trim().slice(0, 200))
      .filter(Boolean)
      .slice(0, 60);
  } catch {
    return [];
  }
}

export async function POST(request: Request) {
  const originError = verifySameOrigin(request);
  if (originError) return originError;

  const rateError = checkRateLimit(request, {
    bucket: 'generate-quiz',
    maxRequests: 12,
    windowMs: 60_000,
  });
  if (rateError) return rateError;

  try {
    const formData = await request.formData();
    const rawMaterialText = String(formData.get('materialText') || '').trim();
    const lectureTitle = sanitizeLectureTitle(formData.get('lectureTitle'));
    const difficulty = (formData.get('difficulty') as Difficulty) || 'normal';
    const format = (formData.get('format') as AnswerFormat) || '4choice';

    const stage: 'mob' | 'boss' = formData.get('stage') === 'boss' ? 'boss' : 'mob';
    const countField = formData.get('count');
    const parsedCount =
      typeof countField === 'string' && countField.trim() !== ''
        ? Math.round(Number(countField))
        : NaN;
    const count = Number.isFinite(parsedCount)
      ? Math.min(10, Math.max(1, parsedCount))
      : 10;
    const excludePrompts = parseExcludePrompts(formData.get('excludePrompts'));

    const rawFiles = formData.getAll('files');
    const fallbackSingle = formData.get('file');
    const fileEntries = (rawFiles.length > 0 ? rawFiles : fallbackSingle ? [fallbackSingle] : [])
      .filter((item): item is File => item instanceof File);

    if (fileEntries.length > MAX_FILES_COUNT) {
      return NextResponse.json(
        { error: `一度に処理できるファイルは最大 ${MAX_FILES_COUNT} 件までです` },
        { status: 400 }
      );
    }

    const textChunks: string[] = rawMaterialText ? [rawMaterialText] : [];
    const visionFiles: VisionFileInput[] = [];

    for (const file of fileEntries) {
      const mimeType = resolveSupportedMimeType(file.name);
      if (!mimeType) {
        return NextResponse.json(
          { error: `未対応の形式です（${file.name}）。PDF（.pdf）・PowerPoint（.pptx）・画像（.png）のみ対応しています` },
          { status: 400 }
        );
      }
      if (file.size === 0 || file.size > MAX_FILE_BYTES) {
        return NextResponse.json(
          { error: `ファイル「${file.name}」のサイズは 25MB 以下にしてください` },
          { status: 400 }
        );
      }

      // ディスクには一切保存せず、メモリ上で検証・抽出または Base64 変換
      const buffer = Buffer.from(await file.arrayBuffer());
      if (!hasValidMagicBytes(buffer, mimeType)) {
        return NextResponse.json(
          {
            error: `ファイル「${file.name}」の中身が拡張子と一致しません。正しい PDF・PPTX・PNG ファイルを選択してください`,
          },
          { status: 400 }
        );
      }

      const extracted = await extractMaterialFromBuffer({
        fileName: file.name,
        mimeType,
        buffer,
      });

      if (extracted.needsVision) {
        visionFiles.push({
          fileBase64: buffer.toString('base64'),
          mimeType,
          fileName: file.name,
        });
      } else if (extracted.extractedText) {
        textChunks.push(extracted.extractedText);
      }
    }

    const combinedText = combineExtractedTexts(textChunks);
    if (!combinedText && visionFiles.length === 0) {
      return NextResponse.json(
        { error: '講義資料（PDF / PPTX / PNG）を添付するか、まとめテキストを入力してください' },
        { status: 400 }
      );
    }

    const result = await generateQuizFromMaterials({
      materialText: combinedText,
      visionFiles,
      lectureTitle,
      difficulty,
      format,
      stage,
      count,
      excludePrompts,
    });

    return NextResponse.json(result);
  } catch (err) {
    console.error('[generate-quiz error]', err);
    const classified = classifyGeminiError(err);
    return NextResponse.json({ error: classified.message }, { status: classified.status });
  }
}
