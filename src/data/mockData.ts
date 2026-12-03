import {
  AnswerFormat,
  BossStyle,
  Difficulty,
  HelperItem,
  PlayerState,
  QuizQuestion,
  RaidRoom,
  RanchMonster,
  UserProfile,
} from '@/types';
import { BOSS_THEMES } from '@/lib/bossAssets';

export const INITIAL_PROFILE: UserProfile = {
  uid: 'anon-2026-a8f3c',
  nickname: '単位守り隊1号',
  streakDays: 4,
  totalVictories: 7,
  unitPoints: 480,
};

export const INITIAL_HELPER_ITEMS: HelperItem[] = [
  {
    id: 'item-cut2',
    name: '2択カットの巻物',
    description: 'バトル中、誤答の選択肢を2つまで消去します（サブお助け機能）',
    cost: 120,
    icon: '✂️',
    owned: 2,
  },
  {
    id: 'item-hint',
    name: 'スライド索引ルーペ',
    description: '該当スライドのページ番号とワンポイントヒントを表示します',
    cost: 80,
    icon: '🔍',
    owned: 3,
  },
  {
    id: 'item-shield',
    name: '単位防衛バリア',
    description: '誤答や時間切れの被ダメージを1回だけ半減します',
    cost: 150,
    icon: '🛡️',
    owned: 1,
  },
];

export const SAMPLE_LECTURE_PRESETS: {
  style: BossStyle;
  shortLabel: string;
  lectureTitle: string;
  pdfFileName: string;
}[] = [
  {
    style: 'dragon',
    shortLabel: '🐉 データベース',
    lectureTitle: 'データベース論 第5回：正規化とACID特性',
    pdfFileName: 'db_normalization_acid.pdf',
  },
  {
    style: 'golem',
    shortLabel: '💎 アルゴリズム',
    lectureTitle: 'アルゴリズムとデータ構造：ソートと計算量',
    pdfFileName: 'algo_sorting_complexity.pdf',
  },
  {
    style: 'ghost',
    shortLabel: '👻 組込みシステム',
    lectureTitle: '組込みシステム工学：割り込み処理とGPIO',
    pdfFileName: 'embedded_interrupt_gpio.pdf',
  },
  {
    style: 'slime',
    shortLabel: '💧 OS',
    lectureTitle: 'オペレーティングシステム：仮想記憶とプロセス',
    pdfFileName: 'os_virtual_memory_process.pdf',
  },
];

// ==========================================
// 1. データベース（ドラゴン）問題
// ==========================================
export const DB_QUESTIONS_4CHOICE: QuizQuestion[] = [
  {
    id: 'db-q1',
    pageNumber: 3,
    stage: 'mob',
    prompt: '第1正規形（1NF）を満たすために必須の条件として正しいものはどれ？',
    choices: [
      'すべての属性が原子値（単一値）であり、繰り返しグループがないこと',
      '主キー以外の属性がすべて推移的関数従属していること',
      '外部キー制約をすべて削除して1つの表にまとめること',
      'すべてのカラムにB+Treeインデックスを貼ること',
    ],
    correctIndex: 0,
    shortHint: '1つのセルには1つの値だけを入れるのが第1正規形の鉄則！',
    evidence: '1NFは「繰り返しグループの排除と属性の原子性（1セル1値）」が定義です（p.3）。',
  },
  {
    id: 'db-q2',
    pageNumber: 7,
    stage: 'mob',
    prompt: '第2正規形（2NF）で解消すべき「部分関数従属」とはどんな状態？',
    choices: [
      '複合主キーの一部だけに関数従属している非キー属性がある状態',
      '主キーとは無関係な属性同士で計算が成立している状態',
      'NULLを許可するカラムが1つ以上存在している状態',
      'トランザクションがコミット前にロールバックする状態',
    ],
    correctIndex: 0,
    shortHint: '複合キーの「片方だけ」で決まる列を別テーブルへ切り出そう。',
    evidence: '複合主キーの一部にのみ依存する列を分離するのが第2正規化です（p.7）。',
  },
  {
    id: 'db-q3',
    pageNumber: 12,
    stage: 'boss',
    prompt: '第3正規形（3NF）への正規化で排除するべき従属関係はどれ？',
    choices: [
      '推移的関数従属（主キー→非キーA→非キーBの連鎖）',
      '主キー同士の自己結合（Self Join）',
      '外部キーによる参照整合性制約',
      '射影演算による列の絞り込み',
    ],
    correctIndex: 0,
    shortHint: '「社員ID→部署ID→部署名」のようなワンクッション依存を切り離す！',
    evidence: '3NFでは「非キー属性を経由した推移的関数従属」を別表に分離します（p.12）。',
  },
  {
    id: 'db-q4',
    pageNumber: 18,
    stage: 'boss',
    prompt: 'トランザクションのACID特性のうち「I（Isolation：独立性）」の説明として正しくないものはどれ？',
    choices: [
      'システム障害が発生してもコミット済みデータだけが永続化される性質',
      '複数のトランザクションを同時実行しても互いの途中状態が見えない性質',
      '直列実行と同じ結果が得られるように同時実行を制御する性質',
      'ダーティリードやファントムリードを防ぐための隔離レベルに関わる性質',
    ],
    correctIndex: 0,
    shortHint: '「障害後もデータが消えない」は D（Durability：永続性）の説明！',
    evidence: '障害耐性・永続化は D（Durability）。Isolation（独立性）は同時実行制御を指します（p.18）。',
  },
  {
    id: 'db-q5',
    pageNumber: 24,
    stage: 'boss',
    prompt: '2相ロッキング（2PL）プロトコルとデッドロックの関係として正しいものはどれ？',
    choices: [
      'デッドロックはロック獲得順序が交差すると発生しうるため2PLだけでは防げない',
      '2PLでは共有ロックしか使わないため競合が一切起きない',
      'トランザクション開始時に全テーブルを自動削除するため競合しない',
      'ロックの解放後に再び新しいロックを獲得できる',
    ],
    correctIndex: 0,
    shortHint: 'ひっかけ注意！2PLは直列可能性を保証するが、デッドロック自体は起き得る。',
    evidence: '2PLは直列可能性を保証しますが、相互待ちによるデッドロックは別途検出が必要です（p.24）。',
  },
  {
    id: 'db-q6',
    pageNumber: 29,
    stage: 'boss',
    prompt: 'SQLのJOINにおいて、左テーブルの全行を残しつつ一致しない右列をNULLにする結合は？',
    choices: [
      'LEFT OUTER JOIN（左外部結合）',
      'INNER JOIN（内部結合）',
      'CROSS JOIN（直積結合）',
      'NATURAL JOIN（自然結合）',
    ],
    correctIndex: 0,
    shortHint: '「左側の行はすべて残す」がキーワード！',
    evidence: 'LEFT OUTER JOINは左表の全レコードを保持し、一致しない右表項目をNULLとします（p.29）。',
  },
  {
    id: 'db-q7',
    pageNumber: 33,
    stage: 'boss',
    prompt: 'B+Treeインデックスが範囲検索（BETWEEN 等）に強い理由はどれ？',
    choices: [
      'リーフノード同士がリストで連結されており順次走査できるから',
      'ハッシュ関数で文字列をランダムに分散配置しているから',
      'すべてのデータを無圧縮で毎回コピーし続けるから',
      '更新時にインデックスを毎回破棄して再作成するから',
    ],
    correctIndex: 0,
    shortHint: '木の一番下（リーフ）が横につながっているのがポイント！',
    evidence: 'B+Treeはリーフノードが順序付きリストで接続され、範囲検索を高速に行えます（p.33）。',
  },
];

// ==========================================
// 2. アルゴリズム（ゴーレム）問題
// ==========================================
export const ALGO_QUESTIONS_4CHOICE: QuizQuestion[] = [
  {
    id: 'algo-q1',
    pageNumber: 4,
    stage: 'mob',
    prompt: '事前に昇順ソートされた長さ N の配列から二分探索で値を探すときの計算量はどれ？',
    choices: ['O(log N)', 'O(N)', 'O(N log N)', 'O(N²)'],
    correctIndex: 0,
    shortHint: '探索範囲を毎回半分ずつ絞り込むのがポイント！',
    evidence: '二分探索は各ステップで候補を1/2に減らすため O(log N) です（p.4）。',
  },
  {
    id: 'algo-q2',
    pageNumber: 9,
    stage: 'mob',
    prompt: '同じキーを持つ要素の元の順序が必ず保たれる「安定ソート」はどれ？',
    choices: [
      'マージソート',
      'ヒープソート',
      '選択ソート（通常実装）',
      'クイックソート（通常実装）',
    ],
    correctIndex: 0,
    shortHint: '統合時に左側配列の要素を優先することで順序が守られる！',
    evidence: 'マージソートは安定ソートであり最悪計算量も O(N log N) です（p.9）。',
  },
  {
    id: 'algo-q3',
    pageNumber: 15,
    stage: 'boss',
    prompt: 'すでに整列済みの配列に対し、先頭をピボットに選ぶクイックソートの最悪計算量は？',
    choices: ['O(N²)', 'O(N log N)', 'O(N)', 'O(1)'],
    correctIndex: 0,
    shortHint: '分割が 1個 と N-1個 に極端に偏ってしまう！',
    evidence: 'ピボットが毎回最小値になると再帰深さが N になり O(N²) になります（p.15）。',
  },
  {
    id: 'algo-q4',
    pageNumber: 21,
    stage: 'boss',
    prompt: 'グラフの最短経路を求める「ダイクストラ法」がそのまま使えない（誤答になり得る）条件はどれ？',
    choices: [
      '負の重みを持つ辺（マイナスコスト）が含まれている場合',
      '無向グラフではなく有向グラフである場合',
      '頂点数より辺の数が多い密グラフである場合',
      '開始頂点から到達できない頂点がある場合',
    ],
    correctIndex: 0,
    shortHint: '確定済み頂点より後からもっと小さいコストになる抜け道ができてしまう！',
    evidence: '負辺がある場合はベルマンフォード法などを用いる必要があります（p.21）。',
  },
  {
    id: 'algo-q5',
    pageNumber: 27,
    stage: 'boss',
    prompt: '幅優先探索（BFS）を実装する際に基本となるデータ構造はどれ？',
    choices: ['キュー（FIFO）', 'スタック（LIFO）', '連想配列のみ', '赤黒木'],
    correctIndex: 0,
    shortHint: '近い頂点から順番（先入れ先出し）に処理しよう！',
    evidence: 'BFSは先入れ先出しのキュー（Queue）を用いて距離順に探索します（p.27）。',
  },
  {
    id: 'algo-q6',
    pageNumber: 32,
    stage: 'boss',
    prompt: '動的計画法（DP）が有効に働く問題に共通する2つの性質として正しいものは？',
    choices: [
      '部分構造最適性と重複部分問題',
      'ランダム性と非決定性',
      '完全並列性とロックフリー性',
      '線形独立性と直交性',
    ],
    correctIndex: 0,
    shortHint: '同じ小問題の計算結果をメモ化して再利用できる性質！',
    evidence: '小問題の最適解の組み合わせとメモ化再利用（重複部分問題）がDPの核です（p.32）。',
  },
  {
    id: 'algo-q7',
    pageNumber: 38,
    stage: 'boss',
    prompt: 'ハッシュ表で衝突が少ない場合の検索の平均時間計算量として正しいものは？',
    choices: ['O(1)', 'O(log N)', 'O(N)', 'O(N log N)'],
    correctIndex: 0,
    shortHint: '添え字を一発で計算してアクセスできる！',
    evidence: 'ハッシュ関数による直接参照のため平均 O(1) で探索可能です（p.38）。',
  },
];

// ==========================================
// 3. 組込みシステム（ゴースト）問題
// ==========================================
export const EMBEDDED_QUESTIONS_4CHOICE: QuizQuestion[] = [
  {
    id: 'emb-q1',
    pageNumber: 5,
    stage: 'mob',
    prompt: '組込みC言語でメモリマップドI/Oレジスタのポインタ宣言に必須となる修飾子はどれ？',
    choices: ['volatile', 'inline', 'register', 'static'],
    correctIndex: 0,
    shortHint: 'コンパイラの最適化による読み飛ばし・キャッシュ化を防ぐ！',
    evidence: 'ハードウェア要因で値が変化するレジスタには volatile を付け最適化を抑止します（p.5）。',
  },
  {
    id: 'emb-q2',
    pageNumber: 11,
    stage: 'mob',
    prompt: 'GPIO入力でスイッチの機械的接点が高速にON/OFFを繰り返す誤検知現象とその対策は？',
    choices: [
      'チャタリング（バウンス）── タイマ遅延や移動平均でデバウンス処理',
      'エイリアシング ── バッファサイズを0にする',
      'オーバーフロー ── クロック周波数を100倍にする',
      'スラッシング ── 仮想記憶を増設する',
    ],
    correctIndex: 0,
    shortHint: '物理ボタン押下直後の数ms〜十数msのバタつきを取り除く！',
    evidence: '接点振動（チャタリング）は一定時間の連続一致判定等でデバウンスします（p.11）。',
  },
  {
    id: 'emb-q3',
    pageNumber: 16,
    stage: 'boss',
    prompt: '割り込みハンドラ（ISR）の設計原則として最も不適切なもの（避けるべき行動）はどれ？',
    choices: [
      'ISRの中で長時間ウェイト（delay）や重いprintf通信処理を直接行う',
      'フラグを立てるだけに留め、重い処理はメインループやタスクへ委譲する',
      '処理時間を短く保ち、他の割り込み応答性を悪化させない',
      '共有変数アクセス時の競合に注意する',
    ],
    correctIndex: 0,
    shortHint: '割り込み中は速く抜けるのが鉄則！長居するとシステムが固まる。',
    evidence: 'ISR内でブロッキング待ちや重いI/Oを行うと他割り込み欠損やデッドロックの原因になります（p.16）。',
  },
  {
    id: 'emb-q4',
    pageNumber: 22,
    stage: 'boss',
    prompt: 'マイコンがソフトウェア暴走でフリーズした際に自動リセットをかける保護回路は？',
    choices: [
      'ウォッチドッグタイマ（WDT）',
      'DMAコントローラ',
      'PWMジェネレータ',
      'ADCコンバータ',
    ],
    correctIndex: 0,
    shortHint: '「番犬」に定期的にエサ（クリア処理）をあげないとリセットされる！',
    evidence: 'WDTは一定周期内にリフレッシュされないとシステムをリセットします（p.22）。',
  },
  {
    id: 'emb-q5',
    pageNumber: 28,
    stage: 'boss',
    prompt: 'PWM制御において「デューティ比（Duty Cycle）」を変えると制御できる物理的性質は？',
    choices: [
      '1周期あたりのHIGH時間の割合によりLED輝度やモータ平均電力を調整できる',
      'シリアル通信のボーレートを自動暗号化できる',
      'EEPROMの物理容量を2倍に増やせる',
      '割り込みベクタテーブルのアドレスを自動生成できる',
    ],
    correctIndex: 0,
    shortHint: 'ONとOFFの比率で平均電圧を疑似アナログ制御する！',
    evidence: 'パルス幅（HIGH比率＝デューティ比）を変えることで平均出力を制御します（p.28）。',
  },
  {
    id: 'emb-q6',
    pageNumber: 34,
    stage: 'boss',
    prompt: 'I2C通信とSPI通信を比較したとき、I2Cの特徴として正しいものはどれ？',
    choices: [
      'SDA・SCLの2本だけで複数デバイスをアドレス指定して接続できる',
      '必ず全二重通信で4本以上の信号線が必須である',
      'チップセレクト（CS）線だけでデバイスを選択しアドレスを持たない',
      '通信距離100m以上の無線規格である',
    ],
    correctIndex: 0,
    shortHint: 'クロック線(SCL)とデータ線(SDA)の2線で済む省配線バス！',
    evidence: 'I2CはSDA/SCLの2線＋7bit等のデバイスアドレスで多対多接続が可能です（p.34）。',
  },
  {
    id: 'emb-q7',
    pageNumber: 40,
    stage: 'boss',
    prompt: 'リアルタイムOS（RTOS）で起きる「優先度逆転」への代表的な対策はどれ？',
    choices: [
      '優先度継承プロトコル（Priority Inheritance）を使う',
      'すべてのタスクの優先度を最低値に揃える',
      '割り込みをすべて永久に禁止する',
      'スタック領域を削除してヒープのみ使う',
    ],
    correctIndex: 0,
    shortHint: 'ロックを握っている低優先度タスクの優先度を一時的に引き上げる！',
    evidence: 'ミューテックスの優先度継承により高優先度タスクの不当な待機を防ぎます（p.40）。',
  },
];

// ==========================================
// 4. オペレーティングシステム（スライム）問題
// ==========================================
export const OS_QUESTIONS_4CHOICE: QuizQuestion[] = [
  {
    id: 'os-q1',
    pageNumber: 6,
    stage: 'mob',
    prompt: '同一プロセス内のスレッド間で「共有されない」リソースはどれ？',
    choices: [
      'プログラムカウンタと各スレッド専用のスタック領域',
      'ヒープ領域（動的確保メモリ）',
      'オープン中のファイル記述子',
      'グローバル変数・静的領域',
    ],
    correctIndex: 0,
    shortHint: 'どこまで実行したか（PC）と関数呼び出し履歴（スタック）はスレッドごと！',
    evidence: 'スレッドはヒープやコードを共有しますが、レジスタ・スタック・PCは独立します（p.6）。',
  },
  {
    id: 'os-q2',
    pageNumber: 12,
    stage: 'mob',
    prompt: 'ページテーブルの仮想→物理アドレス変換を高速化する専用ハードウェアキャッシュは？',
    choices: [
      'TLB（Translation Lookaside Buffer）',
      'DMAコントローラ',
      'ALU（算術論理演算装置）',
      'GPUシェーダコア',
    ],
    correctIndex: 0,
    shortHint: '毎回主記憶のページテーブルを引きに行かずに済むキャッシュ！',
    evidence: 'MMU内のTLBが直近のページ変換結果を保持し高速変換を実現します（p.12）。',
  },
  {
    id: 'os-q3',
    pageNumber: 18,
    stage: 'boss',
    prompt: '仮想記憶において物理メモリ不足によりページ入れ替えが連続発生し処理が極端に遅くなる現象は？',
    choices: [
      'スラッシング（Thrashing）',
      'スプーリング（Spooling）',
      'デフラグメンテーション',
      'パイプラインハザード',
    ],
    correctIndex: 0,
    shortHint: 'ワーキングセットが収まらずディスクとの出し入れだけでCPUが止まる！',
    evidence: '物理フレーム不足によるページフォールト多発で稼働率が急落する現象です（p.18）。',
  },
  {
    id: 'os-q4',
    pageNumber: 24,
    stage: 'boss',
    prompt: 'デッドロック発生の必要条件（コフマンの4条件）に含まれないものはどれ？',
    choices: [
      '先取り可能（Preemption Allowed：強制奪取できること）',
      '相互排除（Mutual Exclusion）',
      '保持と待機（Hold and Wait）',
      '循環待機（Circular Wait）',
    ],
    correctIndex: 0,
    shortHint: 'デッドロックは他人の資源を「横取りできない（非横取り）」から起きる！',
    evidence: '4条件は「相互排除・保持待機・非横取り（No Preemption）・循環待機」です（p.24）。',
  },
  {
    id: 'os-q5',
    pageNumber: 29,
    stage: 'boss',
    prompt: 'プロセス状態の遷移で、実行中（Running）から待機状態（Blocked/Waiting）へ移る典型例は？',
    choices: [
      'ディスクI/O完了待ちやセマフォ取得待ちに入ったとき',
      'タイムクォンタム（割り当て時間）が切れたとき',
      'I/Oが完了してCPU割り当て可能になったとき',
      'プロセスが終了（exit）したとき',
    ],
    correctIndex: 0,
    shortHint: 'タイムアウトは「実行可能（Ready）」行き、I/O待ちは「待機（Blocked）」行き！',
    evidence: 'CPU時間切れはReadyへ戻りますが、I/O完了待ちはBlockedへ遷移します（p.29）。',
  },
  {
    id: 'os-q6',
    pageNumber: 33,
    stage: 'boss',
    prompt: 'Linux等のfork()で親子のメモリページを最初は共有し書き込み時のみ複製する高速化技法は？',
    choices: [
      'Copy-on-Write（CoW：書き込み時コピー）',
      'Write-Through キャッシュ',
      'Round-Robin スケジューリング',
      'Busy-Waiting ループ',
    ],
    correctIndex: 0,
    shortHint: 'すぐexec()されることが多いので無駄な全面コピーを避ける！',
    evidence: 'CoWにより書き換えが発生したページだけをオンデマンドで複製します（p.33）。',
  },
  {
    id: 'os-q7',
    pageNumber: 37,
    stage: 'boss',
    prompt: 'CPUスケジューリング方式「ラウンドロビン（RR）」の動作として正しいものは？',
    choices: [
      '一定時間（タイムクォンタム）ごとに公平に順番を回して実行する',
      '推定実行時間が一番短いジョブを常に割り込みなしで終わらせる',
      '先に来たプロセスが終了するまで他のプロセスを一切動かさない',
      '乱数で次に動かすプロセスを毎回決める',
    ],
    correctIndex: 0,
    shortHint: '対話的システムで応答性を保つ公平な順番回し！',
    evidence: 'タイムスライスごとにReadyキュー末尾へ回し応答時間を均一化します（p.37）。',
  },
];

// 各科目 〇×変換ヘルパー
function toOxQuestions(source: QuizQuestion[], prefix: string): QuizQuestion[] {
  return source.slice(0, 5).map((q, idx) => {
    const isCorrectStatement = idx % 2 === 0;
    const targetText = isCorrectStatement
      ? q.choices[q.correctIndex]
      : q.choices[(q.correctIndex + 1) % q.choices.length];
    return {
      id: `${prefix}-ox${idx + 1}`,
      pageNumber: q.pageNumber,
      stage: q.stage,
      prompt: `【〇×】「${q.prompt.replace(/どれ？$/, '')}」の答えは『${targetText}』である。`,
      choices: ['〇（正しい）', '×（誤り）'],
      correctIndex: isCorrectStatement ? 0 : 1,
      shortHint: q.shortHint,
      evidence: q.evidence,
    };
  });
}

const QUESTION_POOLS: Record<BossStyle, QuizQuestion[]> = {
  dragon: DB_QUESTIONS_4CHOICE,
  golem: ALGO_QUESTIONS_4CHOICE,
  ghost: EMBEDDED_QUESTIONS_4CHOICE,
  slime: OS_QUESTIONS_4CHOICE,
};

export const DIFFICULTY_META: Record<
  Difficulty,
  { label: string; questionCount: number; hpMultiplier: number; badge: string; desc: string }
> = {
  easy: {
    label: 'やさしい',
    questionCount: 4,
    hpMultiplier: 0.8,
    badge: '入門・ウォームアップ',
    desc: '全4問 / ボスHP 0.8倍・基礎概念の確認向け',
  },
  normal: {
    label: 'ふつう',
    questionCount: 5,
    hpMultiplier: 1.0,
    badge: '標準レイド',
    desc: '全5問 / ボスHP 1.0倍・テスト前の標準演習向け',
  },
  hard: {
    label: '鬼',
    questionCount: 7,
    hpMultiplier: 1.35,
    badge: '高難度・単位防衛戦',
    desc: '全7問 / ボスHP 1.35倍・引っ掛け問題＆重厚ボス',
  },
};

export function inferBossTemplate(titleOrFile: string): {
  name: string;
  title: string;
  style: BossStyle;
  color: string;
  accentColor: string;
  mobName: string;
  keyPoints: string[];
} {
  const lower = titleOrFile.toLowerCase();

  // アルゴリズム → ゴーレム
  if (
    lower.includes('アルゴ') ||
    lower.includes('algo') ||
    lower.includes('計算量') ||
    lower.includes('ソート') ||
    lower.includes('探索') ||
    lower.includes('データ構造')
  ) {
    const theme = BOSS_THEMES.golem;
    return {
      name: theme.bossName,
      title: theme.bossTitle,
      style: 'golem',
      color: theme.primaryColor,
      accentColor: theme.accentColor,
      mobName: 'O(N²) ミニゴーレム',
      keyPoints: [
        '二分探索はソート済み配列に対し O(log N)、ハッシュ探索は平均 O(1)',
        'マージソートは安定かつ最悪 O(N log N)、クイックソートは偏ると最悪 O(N²)',
        'BFSはキュー（FIFO）を使い、負辺ありグラフではダイクストラ法が使えない',
      ],
    };
  }

  // 組込みシステム → ゴースト
  if (
    lower.includes('組込') ||
    lower.includes('組み込') ||
    lower.includes('embed') ||
    lower.includes('マイコン') ||
    lower.includes('割り込') ||
    lower.includes('gpio') ||
    lower.includes('pwm') ||
    lower.includes('rtos')
  ) {
    const theme = BOSS_THEMES.ghost;
    return {
      name: theme.bossName,
      title: theme.bossTitle,
      style: 'ghost',
      color: theme.primaryColor,
      accentColor: theme.accentColor,
      mobName: 'チャタリングおばけ',
      keyPoints: [
        'ハードウェアレジスタにはコンパイラ最適化を防ぐ volatile 修飾子が必須',
        '割り込みハンドラ（ISR）はフラグ更新だけに留め、重い処理やdelayを行わない',
        '暴走対策はウォッチドッグタイマ（WDT）、スイッチ揺れ対策はデバウンス処理',
      ],
    };
  }

  // オペレーティングシステム → スライム
  if (
    lower.includes('os') ||
    lower.includes('オペレー') ||
    lower.includes('仮想記憶') ||
    lower.includes('プロセス') ||
    lower.includes('スレッド') ||
    lower.includes('カーネル')
  ) {
    const theme = BOSS_THEMES.slime;
    return {
      name: theme.bossName,
      title: theme.bossTitle,
      style: 'slime',
      color: theme.primaryColor,
      accentColor: theme.accentColor,
      mobName: 'ページフォールトスライム',
      keyPoints: [
        'スレッドはヒープ等を共有するが、プログラムカウンタとスタックは独立',
        '物理メモリ不足でページ入れ替えが多発しCPU稼働率が落ちる現象がスラッシング',
        'TLBでアドレス変換を高速化し、fork時はCopy-on-Writeで無駄な複製を防ぐ',
      ],
    };
  }

  // データベース（公式）→ ドラゴン
  if (
    lower.includes('データ') ||
    lower.includes('db') ||
    lower.includes('sql') ||
    lower.includes('正規')
  ) {
    const theme = BOSS_THEMES.dragon;
    return {
      name: theme.bossName,
      title: theme.bossTitle,
      style: 'dragon',
      color: theme.primaryColor,
      accentColor: theme.accentColor,
      mobName: '非正規スライム',
      keyPoints: [
        '1NF＝繰り返し排除＆原子値 / 2NF＝部分関数従属排除 / 3NF＝推移的関数従属排除',
        'ACIDの「I」は同時実行の独立性、「D」は障害後も消えない永続性',
        'B+Treeはリーフが連結リストになっており範囲検索に強く、2PLでもデッドロックは起き得る',
      ],
    };
  }

  // その他（自由入力科目）→ 基本ドラゴンに統一し科目名を冠する
  const theme = BOSS_THEMES.dragon;
  const cleaned = titleOrFile
    .replace(/\.pdf$/i, '')
    .replace(/\s+.*$/, '')
    .trim()
    .slice(0, 12);
  const customBossName = cleaned ? `${cleaned}・落単ドラゴン` : '未知講義・落単ドラゴン';

  return {
    name: customBossName,
    title: '単位防衛の試練',
    style: 'dragon',
    color: theme.primaryColor,
    accentColor: theme.accentColor,
    mobName: '課題未提出スライム',
    keyPoints: [
      '講義スライドの定義・太字キーワードを1フレーズで説明できるようにしよう',
      '「誤っているもの」「含まれないもの」などの否定問題に引っかからないよう注意',
      '復習は忘却曲線に沿って3日以内に行うと単位防衛率が大きく上がります',
    ],
  };
}

export function buildRoomFromSetup(params: {
  roomId: string;
  lectureTitle: string;
  pdfFileName: string;
  difficulty: Difficulty;
  format: AnswerFormat;
  timeLimitSec: 10 | 15 | 20;
  overrideBossStyle?: BossStyle;
}): RaidRoom {
  const meta = DIFFICULTY_META[params.difficulty];
  const inferred = inferBossTemplate(`${params.lectureTitle} ${params.pdfFileName}`);
  const finalStyle = params.overrideBossStyle || inferred.style;
  const theme = BOSS_THEMES[finalStyle];
  const bossName = params.overrideBossStyle ? theme.bossName : inferred.name;
  const bossTitle = params.overrideBossStyle ? theme.bossTitle : inferred.title;

  const rawPool = QUESTION_POOLS[inferred.style];
  const sourcePool =
    params.format === 'ox'
      ? toOxQuestions(rawPool, inferred.style)
      : rawPool;

  const baseCount = Math.min(meta.questionCount, sourcePool.length);
  const selected: QuizQuestion[] = [];
  for (let i = 0; i < baseCount; i++) {
    const q = sourcePool[i];
    const mobCut = params.difficulty === 'easy' ? 1 : 2;
    selected.push({
      ...q,
      id: `${params.roomId}-q${i + 1}`,
      stage: i < mobCut ? 'mob' : 'boss',
    });
  }

  const maxHp = Math.round(3200 * meta.hpMultiplier);
  const code = params.roomId.slice(-6).toUpperCase();

  return {
    roomId: params.roomId,
    roomCode: code,
    lectureTitle: params.lectureTitle || 'データベース基礎（正規化とトランザクション）',
    pdfFileName: params.pdfFileName || 'db_normalization_acid.pdf',
    difficulty: params.difficulty,
    format: params.format,
    timeLimitSec: params.timeLimitSec,
    boss: {
      name: bossName,
      title: bossTitle,
      style: finalStyle,
      color: theme.primaryColor,
      accentColor: theme.accentColor,
      maxHp,
      keyPoints: inferred.keyPoints,
    },
    mobName: inferred.mobName,
    questions: selected,
    createdAt: new Date().toISOString(),
  };
}

export const DEFAULT_DEMO_ROOM: RaidRoom = buildRoomFromSetup({
  roomId: 'demo-db01',
  lectureTitle: 'データベース論 第5回：正規化とACID特性',
  pdfFileName: 'db_normalization_acid.pdf',
  difficulty: 'normal',
  format: '4choice',
  timeLimitSec: 15,
});

export const INITIAL_PARTY_BOTS: Omit<PlayerState, 'isSelf'>[] = [
  {
    id: 'ally-1',
    name: 'ケンジ',
    avatarEmoji: '⚔️',
    avatarColor: '#ef4444',
    answeredIndex: null,
    answerTimeSec: null,
    lastStamp: null,
    score: 0,
    combo: 0,
  },
  {
    id: 'ally-2',
    name: 'サクラ',
    avatarEmoji: '🪄',
    avatarColor: '#3b82f6',
    answeredIndex: null,
    answerTimeSec: null,
    lastStamp: null,
    score: 0,
    combo: 0,
  },
  {
    id: 'ally-3',
    name: 'タロウ',
    avatarEmoji: '🛡️',
    avatarColor: '#10b981',
    answeredIndex: null,
    answerTimeSec: null,
    lastStamp: null,
    score: 0,
    combo: 0,
  },
];

export const INITIAL_RANCH_MONSTERS: RanchMonster[] = [
  {
    id: 'mon-dragon-1',
    name: 'せいきたん',
    title: '元・第三正規化ドラゴン',
    lectureTitle: 'データベース論 第5回：正規化とACID特性',
    style: 'dragon',
    color: '#dc2626',
    accentColor: '#facc15',
    state: 'walk',
    daysNeglected: 0,
    defeatCount: 3,
    leitnerBox: 3,
    keyPoints: [
      '1NFは繰り返し排除・原子値、2NFは部分関数従属、3NFは推移的関数従属を排除',
      'ACIDの「I（独立性）」は同時実行制御、「D（永続性）」は障害からの保護',
      '2PLだけでは循環待ちによるデッドロックは防げない点に注意',
    ],
    weakQuestions: DB_QUESTIONS_4CHOICE.slice(2, 5).map((q) => ({
      questionId: q.id,
      monsterId: 'mon-dragon-1',
      prompt: q.prompt,
      choices: q.choices,
      correctIndex: q.correctIndex,
      evidence: q.evidence,
      pageNumber: q.pageNumber,
      leitnerBox: 2,
    })),
  },
  {
    id: 'mon-golem-1',
    name: 'あるごくん',
    title: '元・暴走計算量・鉄壁ゴーレム',
    lectureTitle: 'アルゴリズムとデータ構造：ソートと計算量',
    style: 'golem',
    color: '#475569',
    accentColor: '#22d3ee',
    state: 'walk',
    daysNeglected: 1,
    defeatCount: 4,
    leitnerBox: 4,
    keyPoints: [
      'マージソートは安定ソートかつ最悪計算量 O(N log N) を常に維持',
      'クイックソートはピボット選択が偏ると最悪 O(N²) になる',
      '負辺ありグラフの最短経路はダイクストラ法ではなくベルマンフォード法を使う',
    ],
    weakQuestions: ALGO_QUESTIONS_4CHOICE.slice(1, 4).map((q) => ({
      questionId: q.id,
      monsterId: 'mon-golem-1',
      prompt: q.prompt,
      choices: q.choices,
      correctIndex: q.correctIndex,
      evidence: q.evidence,
      pageNumber: q.pageNumber,
      leitnerBox: 2,
    })),
  },
  {
    id: 'mon-ghost-1',
    name: 'わりこみん',
    title: '元・虚無割り込み・ファントム',
    lectureTitle: '組込みシステム工学：割り込み処理とGPIO',
    style: 'ghost',
    color: '#7c3aed',
    accentColor: '#f472b6',
    state: 'rampage',
    daysNeglected: 3,
    defeatCount: 2,
    leitnerBox: 1,
    keyPoints: [
      'メモリマップドI/Oのレジスタ宣言には最適化抑止のため volatile が必須',
      '割り込みハンドラ（ISR）内では重い処理やdelayを行わずフラグ設定に留める',
      '暴走復帰にウォッチドッグタイマ（WDT）、接点振動にデバウンス処理を使う',
    ],
    weakQuestions: EMBEDDED_QUESTIONS_4CHOICE.slice(0, 3).map((q) => ({
      questionId: q.id,
      monsterId: 'mon-ghost-1',
      prompt: q.prompt,
      choices: q.choices,
      correctIndex: q.correctIndex,
      evidence: q.evidence,
      pageNumber: q.pageNumber,
      leitnerBox: 1,
    })),
  },
  {
    id: 'mon-slime-1',
    name: 'かそうちゃん',
    title: '元・仮想記憶・大魔導スライム',
    lectureTitle: 'オペレーティングシステム：仮想記憶とプロセス',
    style: 'slime',
    color: '#0ea5e9',
    accentColor: '#fde047',
    state: 'gone',
    daysNeglected: 7,
    defeatCount: 1,
    leitnerBox: 1,
    keyPoints: [
      'スレッドはヒープを共有し、プログラムカウンタとスタック領域は独立する',
      '物理メモリ不足によるページング多発でCPU稼働率が急落する現象がスラッシング',
      'TLBでアドレス変換を高速化し、fork時はCopy-on-Writeで複製コストを抑える',
    ],
    weakQuestions: OS_QUESTIONS_4CHOICE.slice(0, 3).map((q) => ({
      questionId: q.id,
      monsterId: 'mon-slime-1',
      prompt: q.prompt,
      choices: q.choices,
      correctIndex: q.correctIndex,
      evidence: q.evidence,
      pageNumber: q.pageNumber,
      leitnerBox: 1,
    })),
  },
];
