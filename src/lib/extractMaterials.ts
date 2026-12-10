import { strFromU8, unzipSync } from 'fflate';
import { extractText } from 'unpdf';

export const MAX_FILE_BYTES = 25 * 1024 * 1024; // 1ファイルあたり 25MB
export const MAX_FILES_COUNT = 10; // 1回の読み込みあたり最大 10ファイル
export const MAX_EXTRACTED_TEXT_CHARS = 36_000; // トークン節約のための安全上限
export const MIN_TEXT_CHARS_FOR_LOCAL_PDF = 80; // これ未満はスキャン画像PDFとして視覚解析へ回す
const MAX_PPTX_SLIDES = 300;
const MAX_SINGLE_SLIDE_XML_BYTES = 2 * 1024 * 1024; // 1スライド XML 上限 2MB
const MAX_TOTAL_PPTX_UNZIPPED_BYTES = 10 * 1024 * 1024; // 展開後テキストXML合計上限 10MB

export type SupportedMimeType =
  | 'application/pdf'
  | 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
  | 'image/png';

export interface ExtractedMaterialResult {
  fileName: string;
  mimeType: SupportedMimeType;
  originalBytes: number;
  extractedText: string;
  extractedChars: number;
  pageCount: number;
  needsVision: boolean;
}

export function resolveSupportedMimeType(fileName: string): SupportedMimeType | null {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.pdf')) return 'application/pdf';
  if (lower.endsWith('.pptx')) {
    return 'application/vnd.openxmlformats-officedocument.presentationml.presentation';
  }
  if (lower.endsWith('.png')) return 'image/png';
  return null;
}

/** 拡張子偽装を防ぐためファイル先頭バイト（マジックバイト）を検証する */
export function hasValidMagicBytes(buffer: Buffer, mimeType: SupportedMimeType): boolean {
  if (mimeType === 'application/pdf') {
    // "%PDF-"
    return (
      buffer.length >= 5 &&
      buffer[0] === 0x25 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x44 &&
      buffer[3] === 0x46 &&
      buffer[4] === 0x2d
    );
  }
  if (mimeType === 'image/png') {
    // 89 50 4E 47 0D 0A 1A 0A
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47 &&
      buffer[4] === 0x0d &&
      buffer[5] === 0x0a &&
      buffer[6] === 0x1a &&
      buffer[7] === 0x0a
    );
  }
  // PPTX (ZIP): "PK\x03\x04"
  return (
    buffer.length >= 4 &&
    buffer[0] === 0x50 &&
    buffer[1] === 0x4b &&
    buffer[2] === 0x03 &&
    buffer[3] === 0x04
  );
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => {
      const code = Number.parseInt(hex, 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&#(\d+);/g, (_, dec) => {
      const code = Number.parseInt(dec, 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : '';
    })
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

/** 改行・空白・孤立ページ番号・連続重複行を圧縮しトークン消費を抑える */
export function compactSlideText(raw: string): string {
  const lines = raw
    .replace(/\r\n?/g, '\n')
    .split('\n')
    .map((line) => line.replace(/[ \t\u3000]+/g, ' ').trim())
    .filter((line) => {
      if (!line) return false;
      if (/^\d{1,4}$/.test(line)) return false; // 孤立したページ番号
      if (/^(?:page|p\.?|slide)\s*\d{1,4}$/i.test(line)) return false;
      return true;
    });

  const deduped: string[] = [];
  for (const line of lines) {
    if (deduped.length === 0 || deduped[deduped.length - 1] !== line) {
      deduped.push(line);
    }
  }
  return deduped.join(' / ');
}

function extractPptxText(buffer: Buffer): {
  pageBlocks: string[];
  pageCount: number;
  rawChars: number;
} {
  // ZIP Bomb 対策：slide*.xml のみをフィルタ展開し、枚数と展開後サイズに上限を設ける
  let slideCount = 0;
  let totalProjectedBytes = 0;
  const entries = unzipSync(new Uint8Array(buffer), {
    filter(file) {
      if (!/^ppt\/slides\/slide\d+\.xml$/i.test(file.name)) {
        return false;
      }
      slideCount += 1;
      if (slideCount > MAX_PPTX_SLIDES) {
        throw new Error('スライド枚数が上限を超えています');
      }
      if (file.originalSize > MAX_SINGLE_SLIDE_XML_BYTES) {
        throw new Error('1スライドあたりのXMLサイズが上限を超えています');
      }
      totalProjectedBytes += file.originalSize;
      if (totalProjectedBytes > MAX_TOTAL_PPTX_UNZIPPED_BYTES) {
        throw new Error('展開後のPPTXデータサイズが上限を超えています');
      }
      return true;
    },
  });

  let actualUnzippedBytes = 0;
  const slideEntries = Object.keys(entries)
    .map((path) => {
      actualUnzippedBytes += entries[path].byteLength;
      const match = path.match(/^ppt\/slides\/slide(\d+)\.xml$/i);
      return match ? { path, pageNum: Number(match[1]) } : null;
    })
    .filter((item): item is { path: string; pageNum: number } => item !== null)
    .sort((a, b) => a.pageNum - b.pageNum);

  if (actualUnzippedBytes > MAX_TOTAL_PPTX_UNZIPPED_BYTES) {
    throw new Error('展開後のPPTXデータサイズが上限を超えています');
  }

  const pageBlocks: string[] = [];
  let rawChars = 0;

  for (const slide of slideEntries) {
    const xml = strFromU8(entries[slide.path]);
    const withParagraphBreaks = xml.replace(/<\/a:p>/gi, '\n');
    const runs: string[] = [];
    const regex = /<a:t[^>]*>([\s\S]*?)<\/a:t>/gi;
    let m: RegExpExecArray | null;
    while ((m = regex.exec(withParagraphBreaks)) !== null) {
      runs.push(decodeXmlEntities(m[1]));
    }
    const joined = runs.join('').replace(/\n+/g, '\n');
    const compacted = compactSlideText(joined);
    if (compacted) {
      rawChars += compacted.length;
      pageBlocks.push(`[p.${slide.pageNum}] ${compacted}`);
    }
  }

  return {
    pageBlocks,
    pageCount: slideEntries.length || 1,
    rawChars,
  };
}

async function extractPdfText(buffer: Buffer): Promise<{
  pageBlocks: string[];
  pageCount: number;
  rawChars: number;
}> {
  const { totalPages, text } = await extractText(new Uint8Array(buffer), {
    mergePages: false,
  });

  const pageBlocks: string[] = [];
  let rawChars = 0;

  text.forEach((pageText, idx) => {
    const compacted = compactSlideText(pageText || '');
    if (compacted) {
      rawChars += compacted.length;
      pageBlocks.push(`[p.${idx + 1}] ${compacted}`);
    }
  });

  return {
    pageBlocks,
    pageCount: Math.max(1, totalPages || text.length || 1),
    rawChars,
  };
}

/** 1ファイル分の軽量テキストをローカル抽出する（PNG やスキャンPDFは needsVision=true を返す） */
export async function extractMaterialFromBuffer(params: {
  fileName: string;
  mimeType: SupportedMimeType;
  buffer: Buffer;
}): Promise<ExtractedMaterialResult> {
  const { fileName, mimeType, buffer } = params;
  const originalBytes = buffer.byteLength;

  if (mimeType === 'image/png') {
    return {
      fileName,
      mimeType,
      originalBytes,
      extractedText: '',
      extractedChars: 0,
      pageCount: 1,
      needsVision: true,
    };
  }

  try {
    const result =
      mimeType === 'application/pdf'
        ? await extractPdfText(buffer)
        : extractPptxText(buffer);

    if (result.rawChars < MIN_TEXT_CHARS_FOR_LOCAL_PDF || result.pageBlocks.length === 0) {
      return {
        fileName,
        mimeType,
        originalBytes,
        extractedText: '',
        extractedChars: 0,
        pageCount: result.pageCount,
        needsVision: true,
      };
    }

    const formatted = `=== 資料: ${fileName} (${result.pageCount}ページ) ===\n${result.pageBlocks.join('\n')}`;
    return {
      fileName,
      mimeType,
      originalBytes,
      extractedText: formatted,
      extractedChars: formatted.length,
      pageCount: result.pageCount,
      needsVision: false,
    };
  } catch (err) {
    console.warn(`[extractMaterialFromBuffer] ローカル抽出に失敗したため視覚解析へフォールバック (${fileName})`, err);
    return {
      fileName,
      mimeType,
      originalBytes,
      extractedText: '',
      extractedChars: 0,
      pageCount: 1,
      needsVision: true,
    };
  }
}

/** 複数資料のテキストを上限文字数以内で安全に連結する */
export function combineExtractedTexts(chunks: string[], maxChars = MAX_EXTRACTED_TEXT_CHARS): string {
  const cleaned = chunks.map((c) => c.trim()).filter(Boolean);
  if (cleaned.length === 0) return '';
  const joined = cleaned.join('\n\n');
  if (joined.length <= maxChars) return joined;
  return `${joined.slice(0, maxChars)}\n...(以降文字数上限により省略)`;
}
