import { NextResponse } from 'next/server';
import { checkMaterialAuth } from '@/lib/server/materialAuth';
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
  PPTX_GARBLED_ERROR_MESSAGE,
  PPTX_MIME_TYPE,
  resolveSupportedMimeType,
} from '@/lib/extractMaterials';
import {
  classifyGeminiError,
  summarizeMaterialsWithGemini,
  VisionFileInput,
} from '@/lib/geminiQuiz';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const originError = verifySameOrigin(request);
  if (originError) return originError;

  const rateError = checkRateLimit(request, {
    bucket: 'summarize-materials',
    maxRequests: 6,
    windowMs: 60_000,
  });
  if (rateError) return rateError;
  const authError = await checkMaterialAuth(request);
  if (authError) return authError;

  try {
    const formData = await request.formData();
    const rawMaterialText = String(formData.get('materialText') || '').trim();
    const lectureTitle = sanitizeLectureTitle(formData.get('lectureTitle'));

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
          { error: `未対応の形式です（${file.name}）。PDF・PPTX・PNG のみ対応しています` },
          { status: 400 }
        );
      }
      if (file.size === 0 || file.size > MAX_FILE_BYTES) {
        return NextResponse.json(
          { error: `ファイル「${file.name}」のサイズは 25MB 以下にしてください` },
          { status: 400 }
        );
      }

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

      if (extracted.garbledDetected && mimeType === PPTX_MIME_TYPE) {
        return NextResponse.json(
          { error: `「${file.name}」: ${PPTX_GARBLED_ERROR_MESSAGE}` },
          { status: 400 }
        );
      }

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
        { error: 'まとめる資料またはテキストがありません' },
        { status: 400 }
      );
    }

    const result = await summarizeMaterialsWithGemini({
      materialText: combinedText,
      visionFiles,
      lectureTitle,
    });

    return NextResponse.json({
      summaryText: result.summaryText,
      model: result.model,
      summaryBytes: Buffer.byteLength(result.summaryText, 'utf8'),
    });
  } catch (err) {
    console.error('[summarize-materials] 処理に失敗しました');
    const classified = classifyGeminiError(err);
    return NextResponse.json({ error: classified.message }, { status: classified.status });
  }
}
