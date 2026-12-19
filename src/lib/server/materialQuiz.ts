import 'server-only';
import { NextResponse } from 'next/server';
import {
  sanitizeLectureTitle,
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
  generateQuizFromMaterials,
  VisionFileInput,
} from '@/lib/geminiQuiz';
import { AnswerFormat, Difficulty } from '@/types';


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

/** 同時に生成するときの担当範囲（例: 4分割の2番目）。不正な値なら指定なし */
function parsePart(indexField: FormDataEntryValue | null, totalField: FormDataEntryValue | null) {
  const index = Number(indexField);
  const total = Number(totalField);
  if (!Number.isInteger(index) || !Number.isInteger(total)) return undefined;
  if (total < 2 || total > 10 || index < 1 || index > total) return undefined;
  return { index, total };
}

/** 1人用バトルの分割生成用。指定がなければ従来どおり難易度ごとの構成で作る。 */
function parseBatchOptions(formData: FormData) {
  const stageField = formData.get('stage');
  if (stageField !== 'mob' && stageField !== 'boss') return {};
  const countField = formData.get('count');
  const parsedCount =
    typeof countField === 'string' && countField.trim() !== '' ? Math.round(Number(countField)) : NaN;
  const includeExtrasField = formData.get('includeExtras');
  return {
    stage: stageField as 'mob' | 'boss',
    count: Number.isFinite(parsedCount) ? Math.min(10, Math.max(1, parsedCount)) : 10,
    excludePrompts: parseExcludePrompts(formData.get('excludePrompts')),
    part: parsePart(formData.get('partIndex'), formData.get('partTotal')),
    ...(includeExtrasField === 'false' ? { includeExtras: false } : {}),
  };
}

export async function generateMaterialQuiz(
  formData: FormData,
  options: { allowBatchOptions?: boolean } = {}
) {
  const rawMaterialText = String(formData.get('materialText') || '').trim();
  const lectureTitle = sanitizeLectureTitle(formData.get('lectureTitle'));
  const difficulty = (formData.get('difficulty') as Difficulty) || 'normal';
  const format = (formData.get('format') as AnswerFormat) || '4choice';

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

  const validatedFiles: { file: File; mimeType: NonNullable<ReturnType<typeof resolveSupportedMimeType>> }[] = [];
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
    validatedFiles.push({ file, mimeType });
  }

  const processed = await Promise.all(
    validatedFiles.map(async ({ file, mimeType }) => {
      // ディスクには一切保存せず、メモリ上で検証・抽出または Base64 変換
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
      return { file, mimeType, buffer, extracted };
    })
  );

  const textChunks: string[] = rawMaterialText ? [rawMaterialText] : [];
  const visionFiles: VisionFileInput[] = [];

  for (const entry of processed) {
    if ('errorResponse' in entry && entry.errorResponse) {
      return entry.errorResponse;
    }
    if (entry.extracted.needsVision) {
      visionFiles.push({
        fileBase64: entry.buffer.toString('base64'),
        mimeType: entry.mimeType,
        fileName: entry.file.name,
      });
    } else if (entry.extracted.extractedText) {
      textChunks.push(entry.extracted.extractedText);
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
    ...(options.allowBatchOptions ? parseBatchOptions(formData) : {}),
  });

  return result;
}
