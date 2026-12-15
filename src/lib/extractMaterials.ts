import { strFromU8, unzipSync } from 'fflate';
import { extractText } from 'unpdf';

export const MAX_FILE_BYTES = 25 * 1024 * 1024; // 1ファイルあたり 25MB
export const MAX_FILES_COUNT = 10; // 1回の読み込みあたり最大 10ファイル
export const MAX_EXTRACTED_TEXT_CHARS = 36_000; // トークン節約のための安全上限
export const MIN_TEXT_CHARS_FOR_LOCAL_PDF = 80; // これ未満はスキャン画像PDFとして視覚解析へ回す
const MAX_PPTX_SLIDES = 300;
const MAX_SINGLE_SLIDE_XML_BYTES = 2 * 1024 * 1024; // 1スライド XML 上限 2MB
const MAX_TOTAL_PPTX_UNZIPPED_BYTES = 10 * 1024 * 1024; // 展開後テキストXML合計上限 10MB

// 文字化け検知のしきい値
const GARBLED_MIN_CHARS_FOR_RATIO = 30;
const GARBLED_SUSPICIOUS_MIN_COUNT = 2;
const GARBLED_SUSPICIOUS_RATIO_THRESHOLD = 0.03; // 置換文字・私用領域・制御文字が3%以上
const GARBLED_CID_MIN_COUNT = 3; // (cid:123) 形式が3回以上
const GARBLED_UNUSUAL_CHAR_RATIO_THRESHOLD = 0.2; // 通常の日本語・英数・一般記号以外が20%以上
const GARBLED_ASCII_SYMBOL_RATIO_THRESHOLD = 0.45; // 日本語がほぼなくASCII記号が45%以上
const GARBLED_ASCII_SYMBOL_MIN_CHARS = 40;
const GARBLED_JAPANESE_GUARD_RATIO = 0.1;
// 漢字だけが無意味に並ぶ文字化け（フォントの文字対応が壊れたPDF）の検知。
// 日本語の文章なら、かな（助詞・送り仮名・カタカナ語）が必ずある程度含まれる
const GARBLED_KANJI_SOUP_MIN_JAPANESE = 50;
const GARBLED_KANJI_SOUP_KANA_RATIO_THRESHOLD = 0.05; // 日本語文字のうち、かなが5%未満

export const PPTX_MIME_TYPE =
  'application/vnd.openxmlformats-officedocument.presentationml.presentation' as const;

export const PPTX_GARBLED_ERROR_MESSAGE =
  'PowerPointファイル内で文字化けが検出されました。PowerPointからPDFまたはPNG画像に書き出してからアップロードしてください。';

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
  garbledDetected?: boolean;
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

const SLIDE_XML_PATH = /^ppt\/slides\/slide(\d+)\.xml$/i;
const PRESENTATION_XML_PATH = 'ppt/presentation.xml';
const PRESENTATION_RELS_PATH = 'ppt/_rels/presentation.xml.rels';

/** スライドXMLから段落（<a:p>）ごとに文字を集め、段落の区切りを改行として残す */
export function extractSlideParagraphs(xml: string): string {
  const paragraphs = [...xml.matchAll(/<a:p[\s>][\s\S]*?<\/a:p>/gi)].map(([p]) =>
    [...p.matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>|<a:br\b[^>]*\/?>/gi)]
      .map((m) => (m[1] !== undefined ? decodeXmlEntities(m[1]) : '\n'))
      .join('')
  );
  return paragraphs.filter((text) => text.trim()).join('\n');
}

/** 非表示に設定されたスライド（<p:sld show="0">）か */
export function isHiddenSlide(xml: string): boolean {
  const root = xml.match(/<p:sld\b[^>]*>/i)?.[0] ?? '';
  return /\sshow\s*=\s*["'](?:0|false)["']/i.test(root);
}

/**
 * presentation.xml の <p:sldIdLst> と presentation.xml.rels から、実際の表示順のスライドパスを返す。
 * 読めないときは null（呼び出し側でファイル名の番号順にする）。
 */
export function resolveSlideOrder(presentationXml: string, relsXml: string): string[] | null {
  const idList = presentationXml.match(/<p:sldIdLst\b[^>]*>([\s\S]*?)<\/p:sldIdLst>/i)?.[1];
  if (!idList) return null;
  const relIds = [...idList.matchAll(/<p:sldId\b[^>]*\br:id\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]);
  if (relIds.length === 0) return null;

  const targets = new Map<string, string>();
  for (const [tag] of relsXml.matchAll(/<Relationship\b[^>]*>/gi)) {
    const id = tag.match(/\bId\s*=\s*["']([^"']+)["']/i)?.[1];
    const target = tag.match(/\bTarget\s*=\s*["']([^"']+)["']/i)?.[1];
    if (!id || !target) continue;
    // Target は "slides/slide3.xml" か "/ppt/slides/slide3.xml" の形
    const path = target.startsWith('/') ? target.slice(1) : `ppt/${target.replace(/^\.\//, '')}`;
    targets.set(id, path);
  }

  const ordered = relIds
    .map((id) => targets.get(id))
    .filter((path): path is string => typeof path === 'string' && SLIDE_XML_PATH.test(path));
  return ordered.length > 0 ? ordered : null;
}

function extractPptxText(buffer: Buffer): {
  pageBlocks: string[];
  pageCount: number;
  rawChars: number;
} {
  // ZIP Bomb 対策：slide*.xml と並び順の情報だけをフィルタ展開し、枚数と展開後サイズに上限を設ける
  let slideCount = 0;
  let totalProjectedBytes = 0;
  const entries = unzipSync(new Uint8Array(buffer), {
    filter(file) {
      const isSlide = SLIDE_XML_PATH.test(file.name);
      const isOrderInfo = file.name === PRESENTATION_XML_PATH || file.name === PRESENTATION_RELS_PATH;
      if (!isSlide && !isOrderInfo) return false;
      if (isSlide) {
        slideCount += 1;
        if (slideCount > MAX_PPTX_SLIDES) {
          throw new Error('スライド枚数が上限を超えています');
        }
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
  for (const path of Object.keys(entries)) actualUnzippedBytes += entries[path].byteLength;
  if (actualUnzippedBytes > MAX_TOTAL_PPTX_UNZIPPED_BYTES) {
    throw new Error('展開後のPPTXデータサイズが上限を超えています');
  }

  const slidePaths = Object.keys(entries).filter((path) => SLIDE_XML_PATH.test(path));
  const fileNameOrder = [...slidePaths].sort(
    (a, b) => Number(a.match(SLIDE_XML_PATH)?.[1]) - Number(b.match(SLIDE_XML_PATH)?.[1])
  );

  // 実際の表示順。読めなければファイル名の番号順
  const presentationXml = entries[PRESENTATION_XML_PATH];
  const relsXml = entries[PRESENTATION_RELS_PATH];
  const declaredOrder =
    presentationXml && relsXml
      ? resolveSlideOrder(strFromU8(presentationXml), strFromU8(relsXml))
      : null;
  const orderedPaths = declaredOrder
    ? declaredOrder.filter((path) => entries[path])
    : fileNameOrder;

  const pageBlocks: string[] = [];
  let rawChars = 0;
  let pageNum = 0;

  for (const path of orderedPaths) {
    const xml = strFromU8(entries[path]);
    if (isHiddenSlide(xml)) continue;
    pageNum += 1;
    const compacted = compactSlideText(extractSlideParagraphs(xml));
    if (compacted) {
      rawChars += compacted.length;
      pageBlocks.push(`[p.${pageNum}] ${compacted}`);
    }
  }

  return {
    pageBlocks,
    pageCount: pageNum || 1,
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

function isSuspiciousCodePoint(cp: number): boolean {
  return (
    cp === 0xfffd || // Replacement Character ()
    (cp >= 0xe000 && cp <= 0xf8ff) || // BMP 私用領域 (PUA)
    (cp >= 0xf0000 && cp <= 0x10ffff) || // 補助私用領域
    cp <= 0x001f || // C0 制御文字
    (cp >= 0x007f && cp <= 0x009f) // DEL / C1 制御文字
  );
}

function isJapaneseCodePoint(cp: number): boolean {
  return (
    (cp >= 0x3040 && cp <= 0x309f) || // ひらがな
    (cp >= 0x30a0 && cp <= 0x30ff) || // カタカナ
    (cp >= 0x4e00 && cp <= 0x9fff) || // CJK統合漢字
    (cp >= 0x3400 && cp <= 0x4dbf) // CJK拡張A
  );
}

function isKanaCodePoint(cp: number): boolean {
  return (cp >= 0x3040 && cp <= 0x30ff) || (cp >= 0x31f0 && cp <= 0x31ff);
}

function isAsciiAlnumCodePoint(cp: number): boolean {
  return (
    (cp >= 0x30 && cp <= 0x39) ||
    (cp >= 0x41 && cp <= 0x5a) ||
    (cp >= 0x61 && cp <= 0x7a)
  );
}

function isAsciiSymbolCodePoint(cp: number): boolean {
  return (
    (cp >= 0x21 && cp <= 0x2f) ||
    (cp >= 0x3a && cp <= 0x40) ||
    (cp >= 0x5b && cp <= 0x60) ||
    (cp >= 0x7b && cp <= 0x7e)
  );
}

function isCommonExtraCodePoint(cp: number): boolean {
  return (
    (cp >= 0x3000 && cp <= 0x303f) || // CJK句読点・記号
    (cp >= 0xff01 && cp <= 0xff60) || // 全角英数・全角記号
    (cp >= 0x2000 && cp <= 0x27bf) || // 一般句読点・矢印・数学記号・装飾記号
    (cp >= 0x0370 && cp <= 0x03ff) || // ギリシャ文字（数式用）
    (cp >= 0x00b0 && cp <= 0x00b7) || // ° ± ² ³ µ · など
    cp === 0x00d7 || // ×
    cp === 0x00f7 || // ÷
    (cp >= 0x2460 && cp <= 0x24ff) || // 丸数字
    (cp >= 0x31f0 && cp <= 0x31ff) || // 小書きカタカナ
    (cp >= 0x1f300 && cp <= 0x1faff) // 絵文字
  );
}

/**
 * 抽出したテキストがフォント文字コード破損（ToUnicode CMap 欠損など）により
 * 文字化けしている可能性が高いかを判定する。
 */
export function isLikelyGarbledText(text: string): boolean {
  if (!text) return false;

  const cidMatches = text.match(/\(cid:\d+\)/gi);
  if ((cidMatches?.length ?? 0) >= GARBLED_CID_MIN_COUNT) {
    return true;
  }

  const cleaned = text
    .replace(/\[p\.\d+\]/g, ' ')
    .replace(/\s+\/\s+/g, ' ')
    .replace(/\s+/g, '');

  let total = 0;
  let suspiciousCount = 0;
  let unusualCount = 0;
  let japaneseCount = 0;
  let kanaCount = 0;
  let asciiSymbolCount = 0;

  for (const ch of cleaned) {
    const cp = ch.codePointAt(0);
    if (cp === undefined) continue;
    total += 1;

    if (isSuspiciousCodePoint(cp)) {
      suspiciousCount += 1;
      unusualCount += 1;
      continue;
    }
    if (isJapaneseCodePoint(cp)) {
      japaneseCount += 1;
      if (isKanaCodePoint(cp)) kanaCount += 1;
      continue;
    }
    if (isAsciiAlnumCodePoint(cp)) {
      continue;
    }
    if (isAsciiSymbolCodePoint(cp)) {
      asciiSymbolCount += 1;
      continue;
    }
    if (isCommonExtraCodePoint(cp)) {
      continue;
    }
    unusualCount += 1;
  }

  if (total === 0) return false;

  if (
    suspiciousCount >= GARBLED_SUSPICIOUS_MIN_COUNT &&
    suspiciousCount / total >= GARBLED_SUSPICIOUS_RATIO_THRESHOLD
  ) {
    return true;
  }

  if (
    total >= GARBLED_MIN_CHARS_FOR_RATIO &&
    unusualCount / total >= GARBLED_UNUSUAL_CHAR_RATIO_THRESHOLD
  ) {
    return true;
  }

  if (
    japaneseCount >= GARBLED_KANJI_SOUP_MIN_JAPANESE &&
    kanaCount / japaneseCount < GARBLED_KANJI_SOUP_KANA_RATIO_THRESHOLD
  ) {
    return true;
  }

  if (
    total >= GARBLED_ASCII_SYMBOL_MIN_CHARS &&
    japaneseCount / total < GARBLED_JAPANESE_GUARD_RATIO &&
    asciiSymbolCount / total >= GARBLED_ASCII_SYMBOL_RATIO_THRESHOLD
  ) {
    return true;
  }

  return false;
}

/** 1ファイル分の軽量テキストをローカル抽出する（PNG・スキャンPDF・文字化けPDFは needsVision=true を返す） */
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

    const joinedBlocks = result.pageBlocks.join('\n');
    if (isLikelyGarbledText(joinedBlocks)) {
      if (mimeType === 'application/pdf') {
        console.warn(
          `[extractMaterialFromBuffer] PDFの文字化けを検知したため視覚解析へフォールバック (${fileName})`
        );
        return {
          fileName,
          mimeType,
          originalBytes,
          extractedText: '',
          extractedChars: 0,
          pageCount: result.pageCount,
          needsVision: true,
          garbledDetected: true,
        };
      }
      console.warn(
        `[extractMaterialFromBuffer] PPTXの文字化けを検知 (${fileName})`
      );
      return {
        fileName,
        mimeType,
        originalBytes,
        extractedText: '',
        extractedChars: 0,
        pageCount: result.pageCount,
        needsVision: false,
        garbledDetected: true,
      };
    }

    const formatted = `=== 資料: ${fileName} (${result.pageCount}ページ) ===\n${joinedBlocks}`;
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

const TRUNCATION_MARK = '\n...(以降文字数上限により省略)';
const CHUNK_SEPARATOR = '\n\n';

/**
 * 複数資料のテキストを上限文字数以内で安全に連結する。
 * 超えるときは後ろから切り捨てず、資料ごとに文字数に比例して削る（後半の資料が出題されなくなるのを防ぐ）。
 */
export function combineExtractedTexts(chunks: string[], maxChars = MAX_EXTRACTED_TEXT_CHARS): string {
  const cleaned = chunks.map((c) => c.trim()).filter(Boolean);
  if (cleaned.length === 0) return '';
  const joined = cleaned.join(CHUNK_SEPARATOR);
  if (joined.length <= maxChars) return joined;

  const overhead = CHUNK_SEPARATOR.length * (cleaned.length - 1);
  const budget = maxChars - overhead;
  const totalChars = cleaned.reduce((sum, c) => sum + c.length, 0);
  // 1資料あたりの枠が省略表示より小さくなるほど資料が多いときは、従来どおり後ろから切る
  if (budget <= TRUNCATION_MARK.length * cleaned.length) {
    return `${joined.slice(0, Math.max(0, maxChars - TRUNCATION_MARK.length))}${TRUNCATION_MARK}`;
  }

  return cleaned
    .map((chunk) => {
      const share = Math.floor((budget * chunk.length) / totalChars);
      if (chunk.length <= share) return chunk;
      return `${chunk.slice(0, Math.max(0, share - TRUNCATION_MARK.length))}${TRUNCATION_MARK}`;
    })
    .join(CHUNK_SEPARATOR);
}
