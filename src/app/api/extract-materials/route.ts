import { NextResponse } from 'next/server';
import { checkMaterialAuth } from '@/lib/server/materialAuth';
import { checkRateLimit, verifySameOrigin } from '@/lib/apiSecurity';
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

export const runtime = 'nodejs';

export async function POST(request: Request) {
  const originError = verifySameOrigin(request);
  if (originError) return originError;

  const rateError = checkRateLimit(request, {
    bucket: 'extract-materials',
    maxRequests: 15,
    windowMs: 60_000,
  });
  if (rateError) return rateError;
  const authError = await checkMaterialAuth(request);
  if (authError) return authError;

  try {
    const formData = await request.formData();
    const rawFiles = formData.getAll('files');
    const fallbackSingle = formData.get('file');
    const fileEntries = (rawFiles.length > 0 ? rawFiles : fallbackSingle ? [fallbackSingle] : [])
      .filter((item): item is File => item instanceof File);

    if (fileEntries.length === 0) {
      return NextResponse.json({ error: 'ファイルが添付されていません' }, { status: 400 });
    }
    if (fileEntries.length > MAX_FILES_COUNT) {
      return NextResponse.json(
        { error: `一度に読み込めるファイルは最大 ${MAX_FILES_COUNT} 件までです` },
        { status: 400 }
      );
    }

    const validatedFiles: { file: File; mimeType: NonNullable<ReturnType<typeof resolveSupportedMimeType>> }[] = [];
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
          { error: `ファイル「${file.name}」のサイズは 1 バイト以上 25MB 以下にしてください` },
          { status: 400 }
        );
      }
      validatedFiles.push({ file, mimeType });
    }

    const processed = await Promise.all(
      validatedFiles.map(async ({ file, mimeType }) => {
        const buffer = Buffer.from(await file.arrayBuffer());
        if (!hasValidMagicBytes(buffer, mimeType)) {
          return {
            errorResponse: NextResponse.json(
              {
                error: `ファイル「${file.name}」の中身が拡張子と一致しません。正しい PDF・PPTX・PNG ファイルを選択してください`,
              },
              { status: 400 }
            ),
          };
        }
        const extracted = await extractMaterialFromBuffer({
          fileName: file.name,
          mimeType,
          buffer,
        });
        if (extracted.garbledDetected && mimeType === PPTX_MIME_TYPE) {
          return {
            errorResponse: NextResponse.json(
              { error: `「${file.name}」: ${PPTX_GARBLED_ERROR_MESSAGE}` },
              { status: 400 }
            ),
          };
        }
        return { fileSize: file.size, extracted };
      })
    );

    const items = [];
    const textChunks: string[] = [];
    const visionFileNames: string[] = [];
    let totalOriginalBytes = 0;

    for (const entry of processed) {
      if ('errorResponse' in entry && entry.errorResponse) {
        return entry.errorResponse;
      }
      totalOriginalBytes += entry.fileSize;
      const { extracted } = entry;
      items.push({
        fileName: extracted.fileName,
        mimeType: extracted.mimeType,
        originalBytes: extracted.originalBytes,
        extractedText: extracted.extractedText,
        extractedChars: extracted.extractedChars,
        pageCount: extracted.pageCount,
        needsVision: extracted.needsVision,
      });

      if (extracted.needsVision) {
        visionFileNames.push(extracted.fileName);
      } else if (extracted.extractedText) {
        textChunks.push(extracted.extractedText);
      }
    }

    const combinedText = combineExtractedTexts(textChunks);
    const totalExtractedBytes = Buffer.byteLength(combinedText, 'utf8');

    return NextResponse.json({
      items,
      combinedText,
      totalOriginalBytes,
      totalExtractedBytes,
      visionFileNames,
    });
  } catch (err) {
    console.error('[extract-materials] 処理に失敗しました');
    return NextResponse.json(
      {
        error:
          process.env.NODE_ENV === 'production'
            ? '資料の読み込み中にエラーが発生しました'
            : err instanceof Error
            ? err.message
            : '資料のローカル抽出中にエラーが発生しました',
      },
      { status: 500 }
    );
  }
}
