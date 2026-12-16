const pptxgen = require("pptxgenjs");
const fs = require("fs");
const { applyTheme } = require("/root/.claude/skills/synced/f75882be-e4eb-485e-9206-3ee484bc0f61_0d075f9f-6f95-4f63-8215-453136bbfdb0/pptx/scripts/apply_theme.js");

const REPO = "/home/user/RSG_Role-Study-Game";
const OUT = process.argv[2] || "deck2.pptx";
const img = (p) => "image/png;base64," + fs.readFileSync(p).toString("base64");
const sprite = (n) => img(`${REPO}/public/sprites/${n}.png`);

// 色の意味: 緑=RSGの仕組み・味方, 赤=勉強が止まる所・ダメージ, グレー=補助
const THEME = {
  name: "RSG v2",
  headFontFace: "Noto Sans JP",
  bodyFontFace: "Noto Sans JP",
  colors: {
    dk1: "1C2622", lt1: "FFFFFF", dk2: "17402F", lt2: "F1F3F2",
    accent1: "1F7A52", accent2: "D2452B", accent3: "75807B", accent4: "E6F2EB",
    accent5: "C9D1CD", accent6: "A8D5BE", hlink: "1F7A52", folHlink: "75807B",
  },
};
const HEX = THEME.colors;

const pres = new pptxgen();
pres.layout = "LAYOUT_WIDE";
pres.theme = { headFontFace: THEME.headFontFace, bodyFontFace: THEME.bodyFontFace };
pres.title = "RSG Role-Study-Game ハッカソン発表";
const C = pres.SchemeColor;
const W = 13.333, M = 0.6, CW = W - 2 * M;

pres.defineSlideMaster({ title: "COVER", background: { color: HEX.dk2 } });
pres.defineSlideMaster({
  title: "CONTENT", background: { color: HEX.lt1 },
  objects: [{ placeholder: { options: { name: "title", type: "title", x: M, y: 0.8, w: CW, h: 0.8, fontSize: 28, bold: true, color: C.text1, valign: "middle", align: "left", margin: 0 }, text: "" } }],
  slideNumber: { x: W - 1.0, y: 7.0, w: 0.5, h: 0.3, fontSize: 10, color: HEX.accent3, align: "right" },
});

const T = (s, text, o) => s.addText(text, { isTextBox: true, margin: 0, ...o });
const STAGES = ["準備", "勉強中", "試験まで"];

// 4〜6枚目の左上: いまどの場面の話か
function tracker(s, active) {
  STAGES.forEach((t, i) => {
    const x = M + i * 1.45;
    const on = i === active;
    s.addShape(i === 0 ? pres.ShapeType.homePlate : pres.ShapeType.chevron, {
      x, y: 0.3, w: 1.4, h: 0.36, fill: { color: on ? C.accent1 : C.background2 }, line: { type: "none" }, objectName: `stage${i + 1}`,
    });
    T(s, t, { x: x + (i === 0 ? 0 : 0.15), y: 0.3, w: 1.1, h: 0.36, fontSize: 11, bold: on, color: on ? C.background1 : C.accent3, align: "center", valign: "middle" });
  });
}

// ---------- 1. 表紙 ----------
pres.addSection({ title: "表紙" });
{
  const s = pres.addSlide({ masterName: "COVER", sectionTitle: "表紙" });
  T(s, "技育CAMP2026 ハッカソン Vol.7　チーム ムック", { x: M + 0.2, y: 0.9, w: 8, h: 0.4, fontSize: 14, color: C.accent6 });
  T(s, [
    { text: "その講義スライドを、", options: { breakLine: true } },
    { text: "ボスにする" },
  ], { x: M + 0.2, y: 1.9, w: 7.6, h: 2.4, fontSize: 52, bold: true, color: C.background1, lineSpacingMultiple: 1.1 });
  T(s, "RSG Role-Study-Game", { x: M + 0.2, y: 4.5, w: 7.6, h: 0.6, fontSize: 26, bold: true, color: C.accent6 });
  T(s, "仲間とクイズで戦う、テスト勉強RPG", { x: M + 0.2, y: 5.1, w: 7.6, h: 0.5, fontSize: 20, color: C.background1 });
  T(s, "発表：〇〇・〇〇", { x: M + 0.2, y: 6.4, w: 6, h: 0.4, fontSize: 14, color: C.accent6 });
  s.addImage({ data: sprite("boss_slime"), x: 8.3, y: 1.3, w: 4.6, h: 4.6, objectName: "boss" });
  s.addNotes("【A／約7秒】\nチーム・ムックです。講義スライドをボスに変えて、仲間とクイズで倒すテスト勉強RPG、RSGを作りました。");
}

// ---------- 2. きっかけ ----------
pres.addSection({ title: "きっかけ" });
{
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "きっかけ" });
  s.addText("テスト勉強は、準備・勉強中・試験までの3か所で止まる", { placeholder: "title" });
  const cw = 3.9, gap = 0.215;
  const stops = [
    ["解く問題がなく、", "自分で作るのも手間"],
    ["1人で読み返すと飽きて、", "スマホに逃げる"],
    ["一度覚えても、", "試験日まで見返さない"],
  ];
  STAGES.forEach((t, i) => {
    const x = M + i * (cw + gap);
    s.addShape(i === 0 ? pres.ShapeType.homePlate : pres.ShapeType.chevron, { x, y: 2.1, w: cw, h: 0.9, fill: { color: C.background2 }, line: { type: "none" }, objectName: `stage${i + 1}` });
    T(s, t, { x: x + 0.3, y: 2.1, w: cw - 0.8, h: 0.9, fontSize: 20, bold: true, color: C.text1, align: "center", valign: "middle" });
    T(s, [
      { text: stops[i][0], options: { breakLine: true } },
      { text: stops[i][1] },
    ], { x: x + 0.2, y: 3.35, w: cw - 0.4, h: 1.3, fontSize: 20, color: C.accent2, bold: true, valign: "top", lineSpacingMultiple: 1.2 });
  });
  T(s, "RSGは、この3か所をゲームの仕組みで越えさせる", { x: M, y: 4.9, w: CW, h: 0.6, fontSize: 22, bold: true, color: C.accent1 });
  s.addNotes("【A／約18秒】\nテスト勉強は3か所で止まります。準備では解く問題がない。勉強中は1人だと飽きる。覚えても試験日まで見返さない。\nRSGはこの3か所を、ゲームの仕組みで越えさせます。");
}

// ---------- 3. デモ ----------
pres.addSection({ title: "デモ" });
{
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "デモ" });
  s.addText("資料を入れて、仲間と答えて、ボスを倒す", { placeholder: "title" });
  const vw = 8.9, vh = vw * 9 / 16, vy = 1.85;
  s.addShape(pres.ShapeType.rect, { x: M, y: vy, w: vw, h: vh, fill: { color: C.background2 }, line: { color: C.accent5, width: 1, dashType: "dash" }, objectName: "videoArea" });
  T(s, [
    { text: "ここにデモ動画を貼る", options: { fontSize: 22, bold: true, breakLine: true } },
    { text: "約50秒・音声あり（16:9）", options: { fontSize: 14, paraSpaceBefore: 8 } },
  ], { x: M, y: vy, w: vw, h: vh, color: C.accent3, align: "center", valign: "middle" });
  const rx = M + vw + 0.45, rw = W - M - rx;
  const ch = [["準備", "資料を入れて出撃"], ["勉強中", "正解がそろうと攻撃"], ["勉強中", "ボス登場から撃破"], ["試験まで", "倒したボスは牧場へ"]];
  ch.forEach(([st, t], i) => {
    const y = vy + i * 1.25;
    T(s, st, { x: rx, y, w: rw, h: 0.35, fontSize: 12, bold: true, color: C.accent1 });
    T(s, t, { x: rx, y: y + 0.38, w: rw, h: 0.5, fontSize: 17, color: C.text1 });
  });
  s.addNotes("【A／約50秒・動画を流しながら実況】\n実際の画面です。講義資料を入れて出撃すると、その授業の問題でバトルが始まります。\n必要な人数が正解すると敵に攻撃、足りないとチーム全員がダメージ。\n雑魚を倒すと警告音とともにボスが登場し、撃破すると単位ポイントがもらえます。倒したボスは牧場で暮らします。\nここから〇〇に交代します。\n\n※画面共有時は「サウンドを共有」をON");
}

// ---------- 4. 準備 ----------
pres.addSection({ title: "こだわり" });
{
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "こだわり" });
  tracker(s, 0);
  s.addText("資料から問題を作り、最初の10問を先に出して待たせない", { placeholder: "title" });
  const bw = 2.1, gap = 0.405, y = 2.3, bh = 1.2;
  const steps = [
    ["PDF・PPTX", "in"], ["文字だけ抜く", "p"], ["Geminiが作る", "p"], ["サーバーで検証", "p"], ["10問で出撃", "out"],
  ];
  const notes = {
    1: ["文字化けしたPDFは", "画像として読ませる"],
    3: ["件数・正解の位置・", "重複を確認する"],
    4: ["残りの問題は", "戦闘中に追加する"],
  };
  steps.forEach(([t, k], i) => {
    const x = M + i * (bw + gap);
    const fill = k === "out" ? C.accent1 : k === "p" ? C.accent4 : C.background2;
    s.addShape(pres.ShapeType.roundRect, { x, y, w: bw, h: bh, rectRadius: 0.1, fill: { color: fill }, line: { type: "none" }, objectName: `step${i + 1}` });
    T(s, t, { x: x + 0.1, y, w: bw - 0.2, h: bh, fontSize: 17, bold: true, color: k === "out" ? C.background1 : C.text1, align: "center", valign: "middle" });
    if (i < steps.length - 1) {
      s.addShape(pres.ShapeType.line, { x: x + bw + 0.07, y: y + bh / 2, w: gap - 0.14, h: 0, line: { color: HEX.accent3, width: 1.5, endArrowType: "triangle" } });
    }
    if (notes[i]) {
      T(s, [{ text: notes[i][0], options: { breakLine: true } }, { text: notes[i][1] }], { x, y: y + bh + 0.3, w: bw, h: 0.9, fontSize: 14, color: C.accent3, align: "center", valign: "top" });
    }
  });
  T(s, "AIの利用量を抑えつつ、壊れた出力でゲームが止まらないようにした", { x: M, y: 5.0, w: CW, h: 0.5, fontSize: 18, bold: true, color: C.accent1 });
  s.addNotes("【B／約22秒】\n交代しました、〇〇です。こだわりを3つの場面ごとに紹介します。\n準備では、PDFやPPTXから文字だけを抜いてGeminiに送り、AIの出力は件数や正解の位置をサーバーで検証してから使います。\n最初の雑魚戦の10問だけ先に作るので、すぐ出撃できます。");
}

// ---------- 5. 勉強中 ----------
{
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "こだわり" });
  tracker(s, 1);
  s.addText("自分の正解が仲間の攻撃になるから、最後までやり切れる", { placeholder: "title" });
  const chars = ["chibi_slime", "chibi_dragon", "chibi_ghost", "chibi_golem"];
  chars.forEach((n, i) => {
    const x = M + i * 1.65;
    const ok = i < 2;
    s.addImage({ data: sprite(n), x, y: 2.0, w: 1.5, h: 1.5, transparency: ok ? 0 : 70, objectName: `player${i + 1}` });
    T(s, ok ? "正解" : "不正解", { x, y: 3.6, w: 1.5, h: 0.4, fontSize: 15, bold: ok, color: ok ? C.accent1 : C.accent3, align: "center" });
  });
  T(s, "4人中2人が正解すれば、敵に攻撃", { x: M, y: 4.3, w: 6.6, h: 0.6, fontSize: 24, bold: true, color: C.accent1 });

  const bd = [{ type: "none" }, { type: "none" }, { pt: 1, color: HEX.lt2 }, { type: "none" }];
  const hd = [{ type: "none" }, { type: "none" }, { pt: 1, color: HEX.accent5 }, { type: "none" }];
  const r = (a, b, color) => [
    { text: a, options: { fontSize: 18, color: HEX.dk1, border: bd } },
    { text: b, options: { fontSize: 18, bold: true, color, border: bd } },
  ];
  s.addTable([
    [{ text: "正解人数", options: { fontSize: 13, bold: true, color: HEX.accent3, border: hd } }, { text: "チームの結果", options: { fontSize: 13, bold: true, color: HEX.accent3, border: hd } }],
    r("4人（全員）", "攻撃＋HP +100", HEX.accent1),
    r("1人", "全員HP −100", HEX.accent2),
    r("0人", "全員HP −200", HEX.accent2),
  ], { x: 7.8, y: 2.0, w: 4.93, colW: [2.0, 2.93], rowH: [0.5, 0.75, 0.75, 0.75], valign: "middle", margin: [0, 0.12, 0, 0.12], objectName: "ruleTable" });

  T(s, [
    { text: "1人のときは、NPCの仲間と同じルールで遊べる", options: { breakLine: true } },
    { text: "判定・HP・報酬はサーバーで確定し、ブラウザから書き換えられない" },
  ], { x: M, y: 5.6, w: CW, h: 0.9, fontSize: 15, color: C.accent3, paraSpaceAfter: 6 });
  s.addNotes("【B／約22秒】\n勉強中は協力ルールです。4人なら2人以上の正解で攻撃でき、足りないと全員のHPが減ります。仲間のために覚える理由が生まれます。\n判定と報酬はサーバーで確定するので、ブラウザからの不正もできません。");
}

// ---------- 6. 試験まで ----------
{
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "こだわり" });
  tracker(s, 2);
  s.addText("倒したボスが牧場で暴れて、復習に呼び戻す", { placeholder: "title" });
  const ly = 4.1, xs = [2.2, 6.65, 11.1];
  s.addShape(pres.ShapeType.line, { x: 1.0, y: ly, w: 11.5, h: 0, line: { color: HEX.accent5, width: 2, endArrowType: "triangle" }, objectName: "timeAxis" });
  const pts = [
    ["chibi_dragon", 0, "撃破した日", "牧場で暮らし、重要語を話す", C.accent1],
    ["boss_dragon", 0, "3日放置", "暴走する", C.accent2],
    ["boss_dragon", 75, "7日放置", "脱走する", C.accent2],
  ];
  pts.forEach(([n, tr, when, what, color], i) => {
    const x = xs[i];
    s.addImage({ data: sprite(n), x: x - 0.85, y: 2.15, w: 1.7, h: 1.7, transparency: tr, objectName: `boss${i + 1}` });
    s.addShape(pres.ShapeType.ellipse, { x: x - 0.11, y: ly - 0.11, w: 0.22, h: 0.22, fill: { color: HEX.accent3 }, line: { type: "none" }, objectName: `pt${i + 1}` });
    T(s, when, { x: x - 1.9, y: ly + 0.3, w: 3.8, h: 0.4, fontSize: 14, color: C.accent3, align: "center" });
    T(s, what, { x: x - 1.9, y: ly + 0.7, w: 3.8, h: 0.5, fontSize: 20, bold: true, color, align: "center" });
  });
  s.addShape(pres.ShapeType.roundRect, { x: xs[1] - 1.9, y: 5.65, w: xs[2] - xs[1] + 3.8, h: 0.8, rectRadius: 0.1, fill: { color: C.accent4 }, line: { type: "none" }, objectName: "review" });
  T(s, "3問の復習に答えると、牧場に戻る", { x: xs[1] - 1.9, y: 5.65, w: xs[2] - xs[1] + 3.8, h: 0.8, fontSize: 19, bold: true, color: C.accent1, align: "center", valign: "middle" });
  s.addNotes("【B／約18秒】\n試験までは牧場です。倒したボスは授業の重要語を話しながら暮らしますが、3日放っておくと暴走、7日で脱走します。\n3問の復習で呼び戻すので、試験日まで自然と復習が続きます。");
}

// ---------- 7. 展望 ----------
pres.addSection({ title: "今後の展望" });
{
  const s = pres.addSlide({ masterName: "CONTENT", sectionTitle: "今後の展望" });
  s.addText("技育博までにスマホで誘える形にし、一般公開する", { placeholder: "title" });
  const cw = 3.05, gap = 0.15;
  const cols = [
    ["今", ["PCのブラウザで遊べる", "NPCと1人でも遊べる"]],
    ["技育博まで", ["スマホ向けの画面", "3D画面の軽量表示"]],
    ["一般公開まで", ["記述式の回答", "Geminiなしの問題作成", "公開前の安全チェック"]],
  ];
  cols.forEach(([h, list], i) => {
    const x = M + i * (cw + gap);
    s.addShape(i === 0 ? pres.ShapeType.homePlate : pres.ShapeType.chevron, { x, y: 2.0, w: cw, h: 0.75, fill: { color: i === 0 ? C.accent1 : C.background2 }, line: { type: "none" }, objectName: `phase${i + 1}` });
    T(s, h, { x: x + 0.3, y: 2.0, w: cw - 0.8, h: 0.75, fontSize: 18, bold: true, color: i === 0 ? C.background1 : C.text1, align: "center", valign: "middle" });
    T(s, list.map((t, j) => ({ text: t, options: { bullet: true, breakLine: j < list.length - 1 } })),
      { x: x + 0.1, y: 3.05, w: cw - 0.2, h: 2.0, fontSize: 16, color: C.text1, valign: "top", paraSpaceAfter: 10 });
  });
  const qx = 10.35, qw = 2.3;
  s.addImage({ data: img("/tmp/claude-0/s/170549771601/scratchpad/qr.png"), x: qx, y: 2.0, w: qw, h: qw, objectName: "qr" });
  T(s, "今すぐ遊べます", { x: qx - 0.2, y: 4.45, w: qw + 0.4, h: 0.45, fontSize: 16, bold: true, color: C.text1, align: "center" });
  T(s, "rsg-role-study-game.vercel.app", { x: qx - 0.4, y: 4.9, w: qw + 0.8, h: 0.4, fontSize: 11, color: C.accent3, align: "center" });
  T(s, "ご清聴ありがとうございました", { x: M, y: 5.9, w: 8, h: 0.6, fontSize: 22, bold: true, color: C.accent1 });
  s.addNotes("【B／約18秒】\n今はPCで遊べます。技育博までにスマホ向けの画面を整え、一般公開までに記述式の回答とAIコストの削減に取り組みます。\nQRから遊んでみてください。ご清聴ありがとうございました。");
}

(async () => {
  await pres.writeFile({ fileName: OUT });
  await applyTheme(OUT, THEME);
  console.log("wrote", OUT);
})();
