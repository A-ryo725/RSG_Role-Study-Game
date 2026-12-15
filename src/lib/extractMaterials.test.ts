import { test } from 'node:test';
import assert from 'node:assert/strict';
import { strToU8, zipSync } from 'fflate';
import {
  combineExtractedTexts,
  compactSlideText,
  extractMaterialFromBuffer,
  extractSlideParagraphs,
  isHiddenSlide,
  isLikelyGarbledText,
  PPTX_MIME_TYPE,
  resolveSlideOrder,
} from './extractMaterials.ts';

const slideXml = (paragraphs: string[], attrs = '') =>
  `<?xml version="1.0"?><p:sld xmlns:a="a" xmlns:p="p"${attrs}><p:cSld><p:spTree>${paragraphs
    .map((p) => `<a:p>${p}</a:p>`)
    .join('')}</p:spTree></p:cSld></p:sld>`;

test('段落の区切りを残し、見出しと本文がつながらない', () => {
  const xml = slideXml(['<a:r><a:t>ネットワーク</a:t></a:r>', '<a:r><a:t>TCP</a:t></a:r><a:r><a:t>とは</a:t></a:r>']);
  assert.equal(extractSlideParagraphs(xml), 'ネットワーク\nTCPとは');
  assert.equal(compactSlideText(extractSlideParagraphs(xml)), 'ネットワーク / TCPとは');
});

test('段落内の改行(<a:br/>)と文字参照を戻す', () => {
  const xml = slideXml(['<a:r><a:t>A &amp; B</a:t></a:r><a:br/><a:r><a:t>&lt;C&gt;</a:t></a:r>']);
  assert.equal(extractSlideParagraphs(xml), 'A & B\n<C>');
});

test('<a:tab> などの <a:t で始まる別要素は拾わない', () => {
  const xml = slideXml(['<a:r><a:t>X</a:t></a:r><a:tab/><a:tbl></a:tbl>']);
  assert.equal(extractSlideParagraphs(xml), 'X');
});

test('非表示スライドを判定する', () => {
  assert.equal(isHiddenSlide(slideXml([], ' show="0"')), true);
  assert.equal(isHiddenSlide(slideXml([])), false);
});

const presentationXml = (rids: string[]) =>
  `<p:presentation xmlns:p="p" xmlns:r="r"><p:sldIdLst>${rids
    .map((id, i) => `<p:sldId id="${256 + i}" r:id="${id}"/>`)
    .join('')}</p:sldIdLst></p:presentation>`;
const relsXml = (map: Record<string, string>) =>
  `<Relationships>${Object.entries(map)
    .map(([id, target]) => `<Relationship Id="${id}" Type="slide" Target="${target}"/>`)
    .join('')}<Relationship Id="rId1" Type="master" Target="slideMasters/slideMaster1.xml"/></Relationships>`;

test('presentation.xml の並びから実際の表示順を引く', () => {
  const order = resolveSlideOrder(
    presentationXml(['rId9', 'rId7', 'rId8']),
    relsXml({ rId7: 'slides/slide1.xml', rId8: 'slides/slide2.xml', rId9: '/ppt/slides/slide3.xml' })
  );
  assert.deepEqual(order, ['ppt/slides/slide3.xml', 'ppt/slides/slide1.xml', 'ppt/slides/slide2.xml']);
  assert.equal(resolveSlideOrder('<p:presentation/>', relsXml({})), null);
});

test('PPTX全体：表示順に並べ、非表示スライドを除いて [p.番号] を付け直す', async () => {
  const body = 'これはクイズの材料になる十分な長さの本文です。'.repeat(2);
  const zip = zipSync({
    'ppt/presentation.xml': strToU8(presentationXml(['rId3', 'rId2', 'rId4'])),
    'ppt/_rels/presentation.xml.rels': strToU8(
      relsXml({ rId2: 'slides/slide1.xml', rId3: 'slides/slide2.xml', rId4: 'slides/slide3.xml' })
    ),
    'ppt/slides/slide1.xml': strToU8(slideXml([`<a:r><a:t>二枚目</a:t></a:r>`, `<a:r><a:t>${body}</a:t></a:r>`])),
    'ppt/slides/slide2.xml': strToU8(slideXml([`<a:r><a:t>一枚目</a:t></a:r>`, `<a:r><a:t>${body}</a:t></a:r>`])),
    'ppt/slides/slide3.xml': strToU8(slideXml([`<a:r><a:t>隠し</a:t></a:r>`], ' show="0"')),
  });
  const result = await extractMaterialFromBuffer({
    fileName: 'test.pptx',
    mimeType: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    buffer: Buffer.from(zip),
  });
  assert.equal(result.needsVision, false);
  assert.equal(result.pageCount, 2);
  const lines = result.extractedText.split('\n');
  assert.ok(lines[1].startsWith('[p.1] 一枚目 / これは'));
  assert.ok(lines[2].startsWith('[p.2] 二枚目 / これは'));
  assert.ok(!result.extractedText.includes('隠し'));
});

test('上限内ならそのまま連結する', () => {
  assert.equal(combineExtractedTexts(['a', ' b ', '']), 'a\n\nb');
});

test('上限を超えたら資料ごとに文字数に比例して削り、後ろの資料も残す', () => {
  const a = 'A'.repeat(3000);
  const b = 'B'.repeat(1000);
  const out = combineExtractedTexts([a, b], 2000);
  assert.ok(out.length <= 2000);
  const [partA, partB] = out.split('\n\n');
  assert.ok(partA.startsWith('AAA'));
  assert.ok(partB.startsWith('BBB'));
  // 3:1 の比で残る
  const countA = (partA.match(/A/g) || []).length;
  const countB = (partB.match(/B/g) || []).length;
  assert.ok(countA > countB * 2.5 && countA < countB * 3.5, `${countA} / ${countB}`);
});

test('isLikelyGarbledText：正常な日本語・英語・コード・数式は文字化けと判定しない', () => {
  assert.equal(
    isLikelyGarbledText('[p.1] アルゴリズムとデータ構造 / 計算量 O(n log n) のソート手法を比較する。'),
    false
  );
  assert.equal(
    isLikelyGarbledText(
      '[p.1] TCP/IP Protocol Suite / Three-way handshake: SYN -> SYN-ACK -> ACK (RFC 793).'
    ),
    false
  );
  assert.equal(
    isLikelyGarbledText(
      '[p.2] function sum(arr) { return arr.reduce((a, b) => a + b, 0); } // α + β ≤ γ, 100° ± 5%'
    ),
    false
  );
});

test('isLikelyGarbledText：置換文字・私用領域・CID表記・文字種異常・記号過多を文字化けと判定する', () => {
  assert.equal(
    isLikelyGarbledText('これは講義資料の本文ですが\uFFFD\uFFFD\uFFFDが混入しています。'),
    true
  );
  assert.equal(
    isLikelyGarbledText('スライド本文の一部が\uE001\uE002\uE003\uE004に化けています。'),
    true
  );
  assert.equal(
    isLikelyGarbledText('(cid:12)(cid:34)(cid:56) データベース設計の基礎'),
    true
  );
  assert.equal(
    isLikelyGarbledText('Ã©Â£Ã¤Â¸Â­Ã¦Â–Â‡Ã¥Â­Â—Ã¥ÂŒÂ–Ã£ÂÂ‘Ã£ÂƒÂ†Ã£Â‚Â¹Ã£ÂƒÂˆÃ£ÂƒÂ‡Ã£ÂƒÂ¼Ã£Â‚Â¿'),
    true
  );
  assert.equal(
    isLikelyGarbledText('!@#$%^&*()_+-=[]{}|;:\'",.<>?/~`!@#$%^&*()_+-=[]{}|;:\'",.<>?/'),
    true
  );
});

test('isLikelyGarbledText：かなを含まない無意味な漢字の羅列（フォントの文字対応破損）を文字化けと判定する', () => {
  // 実際に ex5.pdf から抽出された文字化けテキスト（漢字としては有効だが意味をなさない）
  const garbled =
    '[p.1] 冠準凨傔凂亘凱冬决况凂凜 / 曺攑吋緌遙甸奎殛 / 坩戻喻厶半傢鞸婰偿奋嗹偩娓夜偩妁籗偩噔毘傣 / 嫌哳嚚瑮哳殁衉哳悟 卯嫺棨 卯曽卯犖\n' +
    '[p.2] 凓凩冷况媉嘿具鞠哊傢免冖免冖关凓凩冷况吒娻埴傣半匹弆 半匹弆 / 化 匸化化 匵化 / 凓凩冷况典冞涸凬况哭吒兕婧峪羫屰免哠具兰侲吆';
  assert.equal(isLikelyGarbledText(garbled), true);
});

test('isLikelyGarbledText：漢字の多い見出し中心のスライドでも、かなが含まれていれば文字化けと判定しない', () => {
  const text =
    '[p.1] 情報処理概論 第5回 / 動的計画法と貪欲法 / 計算量解析\n' +
    '[p.2] 最短経路問題 / ダイクストラ法の計算量は O(E log V) である / 優先度付き待ち行列を用いる\n' +
    '[p.3] 部分和問題 / 表を埋めることで重複計算を避ける / 演習問題を解いてみよう';
  assert.equal(isLikelyGarbledText(text), false);
});

test('PPTXで文字化けが検出されたときは needsVision=false・garbledDetected=true を返す', async () => {
  const garbledBody = 'Ã©Â£Ã¤Â¸Â­Ã¦Â–Â‡Ã¥Â­Â—Ã¥ÂŒÂ–Ã£ÂÂ‘Ã£ÂƒÂ†Ã£Â‚Â¹Ã£ÂƒÂˆ'.repeat(4);
  const zip = zipSync({
    'ppt/presentation.xml': strToU8(presentationXml(['rId2'])),
    'ppt/_rels/presentation.xml.rels': strToU8(relsXml({ rId2: 'slides/slide1.xml' })),
    'ppt/slides/slide1.xml': strToU8(slideXml([`<a:r><a:t>${garbledBody}</a:t></a:r>`])),
  });
  const result = await extractMaterialFromBuffer({
    fileName: 'garbled.pptx',
    mimeType: PPTX_MIME_TYPE,
    buffer: Buffer.from(zip),
  });
  assert.equal(result.garbledDetected, true);
  assert.equal(result.needsVision, false);
  assert.equal(result.extractedText, '');
});

