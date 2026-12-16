const pptxgen = require("pptxgenjs");
const fs = require("fs");
const { applyTheme } = require("/root/.claude/skills/synced/f75882be-e4eb-485e-9206-3ee484bc0f61_0d075f9f-6f95-4f63-8215-453136bbfdb0/pptx/scripts/apply_theme.js");

const REPO = "/home/user/RSG_Role-Study-Game";
const OUT = process.argv[2] || "RSG_hackathon_3min.pptx";
const img = (p) => "image/png;base64," + fs.readFileSync(p).toString("base64");

// 色の意味: ダーク=ゲーム画面の夜, 金=RSGの仕組み・味方の得, 赤=ダメージ(4枚目のみ), グレー=補助
const THEME = {
  name: "RSG",
  headFontFace: "Noto Sans JP",
  bodyFontFace: "Noto Sans JP",
  colors: {
    dk1: "1F1C33", lt1: "FFFFFF", dk2: "2C2847", lt2: "F2F1F6",
    accent1: "D99A1E", accent2: "C2453B", accent3: "6E6A85", accent4: "FBF1DA",
    accent5: "B9B5CC", accent6: "3A3560", hlink: "D99A1E", folHlink: "6E6A85",
  },
};
const HEX = THEME.colors;

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE"; // 13.333 x 7.5
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
pres.title = "RSG Role-Study-Game ハッカソン発表";
const C = pres.SchemeColor;

const W = 13.333, M = 0.6;
const titleOpts = (color) => ({
  x: M, y: 0.4, w: W - 2 * M, h: 0.9, fontSize: 30, bold: true, color, valign: "middle", align: "left", margin: 0,
});

pres.defineSlideMaster({
  title: "DARK", background: { color: HEX.dk1 },
  objects: [{ placeholder: { options: { name: "title", type: "title", ...titleOpts(C.background1) }, text: "" } }],
  slideNumber: { x: W - 1.0, y: 7.0, w: 0.5, h: 0.3, fontSize: 10, color: HEX.accent5, align: "right" },
});
pres.defineSlideMaster({
  title: "LIGHT", background: { color: HEX.lt1 },
  objects: [{ placeholder: { options: { name: "title", type: "title", ...titleOpts(C.text1) }, text: "" } }],
  slideNumber: { x: W - 1.0, y: 7.0, w: 0.5, h: 0.3, fontSize: 10, color: HEX.accent3, align: "right" },
});
pres.defineSlideMaster({ title: "COVER", background: { color: HEX.dk1 } });

const T = (s, text, o) => s.addText(text, { isTextBox: true, margin: 0, ...o });

// ---------- 1. 表紙 ----------
pres.addSection({ title: "表紙" });
{
  const s = pres.addSlide({ masterName: "COVER", sectionTitle: "表紙" });
  T(s, "技育CAMP2026 ハッカソン Vol.7", { x: M + 0.2, y: 1.2, w: 6.5, h: 0.4, fontSize: 14, color: C.accent5 });
  T(s, "RSG", { x: M + 0.2, y: 1.8, w: 6.5, h: 1.3, fontSize: 80, bold: true, color: C.accent1 });
  T(s, "Role-Study-Game", { x: M + 0.2, y: 3.1, w: 6.5, h: 0.6, fontSize: 28, bold: true, color: C.background1 });
  T(s, [
    { text: "講義資料を入れるだけで、", options: { breakLine: true } },
    { text: "仲間とボスを倒すテスト勉強RPG" },
  ], { x: M + 0.2, y: 4.1, w: 6.8, h: 1.1, fontSize: 22, color: C.background1, lineSpacingMultiple: 1.2 });
  T(s, "チーム ムック　発表：〇〇（前半）・〇〇（後半）", { x: M + 0.2, y: 6.2, w: 7, h: 0.4, fontSize: 14, color: C.accent5 });
  s.addImage({ data: img(`${REPO}/public/sprites/boss_dragon.png`), x: 7.6, y: 1.0, w: 5.2, h: 5.2, objectName: "boss" });
  s.addNotes("【A／約8秒】\nチーム・ムックの〇〇です。講義資料を入れるだけで、仲間とボスを倒せるテスト勉強RPG、RSGを紹介します。");
}

// ---------- 2. きっかけ ----------
pres.addSection({ title: "きっかけ" });
{
  const s = pres.addSlide({ masterName: "LIGHT", sectionTitle: "きっかけ" });
  s.addText("1人のテスト勉強は、始められず・続かず・忘れる", { placeholder: "title" });
  const x1 = M, x2 = 6.9, cw = 5.8, y0 = 1.75, rh = 1.35, gap = 0.2;
  T(s, "1人で勉強すると", { x: x1, y: y0, w: cw, h: 0.45, fontSize: 16, bold: true, color: C.accent3 });
  T(s, "RSGでは", { x: x2, y: y0, w: cw, h: 0.45, fontSize: 16, bold: true, color: C.accent1 });
  const rows = [
    ["解く問題がなく、自分で作るのも手間", "資料を入れると、AIが授業の問題を作る", "chibi_slime"],
    ["1人で読み返すと飽きて、スマホに逃げる", "仲間と答えを合わせて、ボスを倒す", "chibi_dragon"],
    ["一度覚えても、試験日まで見返さない", "倒したボスが牧場で暴れ、復習に呼び戻す", "chibi_ghost"],
  ];
  rows.forEach(([a, b], i) => {
    const y = y0 + 0.6 + i * (rh + gap);
    s.addShape(pres.ShapeType.rect, { x: x1, y, w: cw, h: rh, fill: { color: C.background2 }, line: { type: "none" }, objectName: `pain${i + 1}` });
    T(s, a, { x: x1 + 0.35, y, w: cw - 0.7, h: rh, fontSize: 18, color: C.text1, valign: "middle" });
    s.addShape(pres.ShapeType.rect, { x: x2, y, w: cw, h: rh, fill: { color: C.accent4 }, line: { type: "none" }, objectName: `rsg${i + 1}` });
    T(s, b, { x: x2 + 0.35, y, w: cw - 0.7, h: rh, fontSize: 18, bold: true, color: C.text1, valign: "middle" });
  });
  s.addNotes("【A／約22秒】\nテスト前、講義スライドを開いても解く問題がなく、1人で読み返すうちに飽きてスマホを触ってしまう。覚えたことも試験日までに忘れてしまう。\nこの3つを、問題の自動作成、仲間との協力バトル、牧場での復習で崩したいと考えて作りました。");
}

// ---------- 3. デモ ----------
pres.addSection({ title: "デモ" });
{
  const s = pres.addSlide({ masterName: "DARK", sectionTitle: "デモ" });
  s.addText("資料を入れて、仲間と答えて、ボスを倒す", { placeholder: "title" });
  const vw = 7.9, vh = vw * 9 / 16;
  s.addShape(pres.ShapeType.rect, { x: M, y: 1.6, w: vw, h: vh, fill: { color: C.text2 }, line: { color: C.accent3, width: 1, dashType: "dash" }, objectName: "videoArea" });
  T(s, [
    { text: "ここにデモ動画を貼る", options: { fontSize: 22, bold: true, breakLine: true } },
    { text: "約50秒・音声あり（16:9）", options: { fontSize: 14, paraSpaceBefore: 8 } },
  ], { x: M, y: 1.6, w: vw, h: vh, color: C.accent5, align: "center", valign: "middle" });
  const rx = M + vw + 0.5, rw = W - M - rx;
  T(s, "見てほしいところ", { x: rx, y: 1.6, w: rw, h: 0.45, fontSize: 16, bold: true, color: C.accent5 });
  const steps = ["資料を入れて出撃", "正解がそろうと攻撃", "ボス登場から撃破", "倒したボスは牧場へ"];
  steps.forEach((t, i) => {
    const y = 2.3 + i * 1.12;
    s.addShape(pres.ShapeType.ellipse, { x: rx, y: y + 0.08, w: 0.5, h: 0.5, fill: { color: C.accent1 }, line: { type: "none" }, objectName: `stepNo${i + 1}` });
    T(s, String(i + 1), { x: rx, y: y + 0.08, w: 0.5, h: 0.5, fontSize: 16, bold: true, color: C.text1, align: "center", valign: "middle" });
    T(s, t, { x: rx + 0.7, y, w: rw - 0.7, h: 0.66, fontSize: 17, color: C.background1, valign: "middle" });
  });
  s.addNotes("【A／約50秒・動画を流しながら実況】\n資料を入れて出撃すると、その授業の問題でバトルが始まります。\n必要な人数が正解すると敵に攻撃、届かないとチーム全員がダメージを受けます。\n雑魚を倒すと扉が開き、警告音とともにボスが登場。撃破すると単位ポイントがもらえ、倒したボスは牧場で暮らします。\nここからは〇〇に交代します。\n\n※画面共有時は「サウンドを共有」をON");
}

// ---------- 4. こだわり（協力ルール） ----------
pres.addSection({ title: "こだわり" });
{
  const s = pres.addSlide({ masterName: "LIGHT", sectionTitle: "こだわり" });
  s.addText("自分の正解が仲間の攻撃になるから、1人より続く", { placeholder: "title" });
  const hdr = { bold: true, color: HEX.accent3, fontSize: 14, fill: { color: HEX.lt1 }, border: [{ type: "none" }, { type: "none" }, { pt: 1, color: HEX.accent5 }, { type: "none" }] };
  const cell = (text, o = {}) => ({ text, options: { fontSize: 20, color: HEX.dk1, border: [{ type: "none" }, { type: "none" }, { pt: 1, color: HEX.lt2 }, { type: "none" }], ...o } });
  const gain = { color: HEX.accent1, bold: true };
  const loss = { color: HEX.accent2, bold: true };
  const rows = [
    [{ text: "4人中の正解人数", options: hdr }, { text: "チームの結果", options: hdr }],
    [cell("4人（全員）"), cell([{ text: "敵に攻撃　", options: gain }, { text: "味方HP +100", options: gain }])],
    [cell("2〜3人"), cell([{ text: "敵に攻撃", options: gain }])],
    [cell("1人"), cell([{ text: "味方HP −100", options: loss }])],
    [cell("0人"), cell([{ text: "味方HP −200", options: loss }])],
  ];
  s.addTable(rows, { x: M, y: 1.75, w: 7.6, colW: [2.8, 4.8], rowH: [0.55, 0.8, 0.8, 0.8, 0.8], valign: "middle", margin: [0, 0.15, 0, 0.15], objectName: "ruleTable" });
  T(s, [
    { text: "制限時間の1/3以内に正解すると、さらにHP +50", options: { breakLine: true } },
    { text: "友達がいなくても、NPCの仲間と同じルールで遊べる" },
  ], { x: M + 0.15, y: 5.85, w: 7.6, h: 0.9, fontSize: 15, color: C.accent3, paraSpaceAfter: 6 });
  s.addImage({ data: img(`${REPO}/public/sprites/boss_golem.png`), x: 8.9, y: 1.7, w: 3.9, h: 3.9, objectName: "boss" });
  T(s, "攻撃が届かないと、全員が痛い", { x: 8.6, y: 5.75, w: 4.4, h: 0.5, fontSize: 16, bold: true, color: C.text1, align: "center" });
  s.addNotes("【B／約28秒】\n交代しました、〇〇です。こだわりの1つ目は協力ルールです。\n4人なら2人以上の正解で攻撃でき、1人以下だと全員のHPが減ります。自分が覚えていないと仲間が困るので、1人のときより覚える理由が生まれます。\n全員正解や速答で回復もでき、友達がいないときはNPCと同じルールで遊べます。");
}

// ---------- 5. こだわり（技術） ----------
{
  const s = pres.addSlide({ masterName: "LIGHT", sectionTitle: "こだわり" });
  s.addText("判定も問題作りもサーバーに置き、不正と待ち時間を防ぐ", { placeholder: "title" });
  const hdr = (t, color) => ({ text: t, options: { bold: true, color, fontSize: 14, border: [{ type: "none" }, { type: "none" }, { pt: 1, color: HEX.accent5 }, { type: "none" }] } });
  const bd = [{ type: "none" }, { type: "none" }, { pt: 1, color: HEX.lt2 }, { type: "none" }];
  const row = (where, what, stop) => [
    { text: where, options: { fontSize: 16, bold: true, color: HEX.accent3, border: bd } },
    { text: what, options: { fontSize: 18, color: HEX.dk1, border: bd } },
    { text: stop, options: { fontSize: 18, bold: true, color: HEX.accent1, border: bd } },
  ];
  s.addTable([
    [hdr("どこで", HEX.accent3), hdr("何をするか", HEX.accent3), hdr("防げること", HEX.accent3)],
    row("Firestore", "正解は締切まで、サーバーだけが読める場所に置く", "正解の先読み"),
    row("Next.js API", "正誤・HP・報酬をトランザクションで1回だけ確定する", "Ptの改ざん・二重付与"),
    row("Gemini API", "最初の雑魚戦10問だけ先に作り、残りは戦闘中に作る", "出撃前の長い待ち時間"),
  ], { x: M, y: 1.8, w: W - 2 * M, colW: [1.9, 7.0, 3.23], rowH: [0.55, 1.2, 1.2, 1.2], valign: "middle", margin: [0, 0.15, 0, 0.15], objectName: "serverTable" });
  T(s, "ブラウザは公開してよい状態だけを受け取り、PDF・PPTXは文字だけ抜いてAIに送る", { x: M + 0.15, y: 6.0, w: W - 2 * M, h: 0.5, fontSize: 15, color: C.accent3 });
  s.addNotes("【B／約28秒】\n2つ目は技術面です。正解は締切までサーバーだけが読める場所に置き、正誤やHP、報酬はトランザクションで1回だけ確定するので、ブラウザからポイントを書き換えられません。\nまた最初の雑魚戦の10問だけ先に作り、残りは戦っている間に作るので、出撃までの待ち時間を短くしています。");
}

// ---------- 6. 展望 ----------
pres.addSection({ title: "今後の展望" });
{
  const s = pres.addSlide({ masterName: "DARK", sectionTitle: "今後の展望" });
  s.addText("技育博までにスマホで誘い合える形にし、一般公開する", { placeholder: "title" });
  const cw = 4.15, x1 = M, x2 = M + cw + 0.4, y0 = 1.75;
  const col = (x, head, list, name) => {
    s.addShape(pres.ShapeType.rect, { x, y: y0, w: cw, h: 3.4, fill: { color: C.text2 }, line: { type: "none" }, objectName: name });
    T(s, head, { x: x + 0.35, y: y0 + 0.3, w: cw - 0.7, h: 0.5, fontSize: 18, bold: true, color: C.accent1 });
    T(s, list.map((t, i) => ({ text: t, options: { bullet: true, breakLine: i < list.length - 1 } })),
      { x: x + 0.35, y: y0 + 1.0, w: cw - 0.7, h: 2.6, fontSize: 16, color: C.background1, valign: "top", paraSpaceAfter: 12 });
  };
  col(x1, "技育博まで", ["スマホ向けの正式な画面", "牧場など3D画面の軽量表示"], "phase1");
  col(x2, "一般公開まで", ["記述式の回答に対応", "Geminiに頼らない問題作成で運用費を下げる", "公開前の安全チェックを完了"], "phase2");
  const qx = x2 + cw + 0.6;
  s.addImage({ data: img("/tmp/claude-0/s/170549771601/scratchpad/qr.png"), x: qx, y: y0, w: 2.6, h: 2.6, objectName: "qr" });
  T(s, "今すぐ遊べます", { x: qx, y: y0 + 2.75, w: 2.6, h: 0.45, fontSize: 16, bold: true, color: C.background1, align: "center" });
  T(s, "rsg-role-study-game.vercel.app", { x: qx - 0.3, y: y0 + 3.2, w: 3.2, h: 0.4, fontSize: 11, color: C.accent5, align: "center" });
  T(s, "ご清聴ありがとうございました", { x: M, y: 6.1, w: 9, h: 0.6, fontSize: 22, bold: true, color: C.background1 });
  s.addNotes("【B／約20秒】\n今後は、技育博までにスマホでそのまま誘い合える画面を整え、一般公開までに記述式の回答と、AIに頼りすぎない問題作成に取り組みます。\nQRから今すぐ遊べます。ご清聴ありがとうございました。");
}

(async () => {
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log("wrote", OUT);
})();
