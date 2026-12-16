import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { initializeApp, deleteApp } from 'firebase/app';
import { connectAuthEmulator, getAuth, signInAnonymously, createUserWithEmailAndPassword } from 'firebase/auth';
import { randomUUID } from 'node:crypto';
import { POST as extract } from '../src/app/api/extract-materials/route';
import { POST as summarize } from '../src/app/api/summarize-materials/route';
import { POST as generate } from '../src/app/api/generate-quiz/route';

import { strToU8, zipSync } from 'fflate';
import { handleMaterialRoom } from '../src/lib/server/materialRoom';
import { handleRoomRequest } from '../src/lib/server/roomApi';
import { getAdminServices } from '../src/lib/server/firebaseAdmin';
import type { RoomAction } from '../src/lib/roomContracts';

const projectId = 'demo-slide-raid-room-test';
const app = initializeApp({ projectId, apiKey: 'fake' }, randomUUID());
const auth = getAuth(app);
let guest: string;
let registered: string;

before(async () => {
  assert.equal(process.env.GCLOUD_PROJECT, projectId);
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8080');
  assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST, '127.0.0.1:9099');
  process.env.FIREBASE_ADMIN_PROJECT_ID = projectId;
  process.env.GEMINI_API_KEY = '';
  connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
  guest = await (await signInAnonymously(auth)).user.getIdToken();
  registered = await (await createUserWithEmailAndPassword(auth, randomUUID() + '@example.invalid', randomUUID())).user.getIdToken();
});
after(() => deleteApp(app));

for (const [name, post] of Object.entries({ extract, summarize, generate })) {
  test(name + ' は認証後にだけ資料の読み込みを開始する', async () => {
    for (const [token, expected] of [['', 401], ['invalid', 401], [guest, 400], [registered, 400]] as const) {
      const req = new Request('http://localhost/api/' + name, {
        method: 'POST', headers: token ? { Authorization: 'Bearer ' + token } : {},
      });
      let parsed = false;
      // 空フォームで入力検証までを確認し、外部サービスを呼ばない。
      req.formData = async () => { parsed = true; return new FormData(); };
      const response = await post(req);
      assert.equal(parsed, expected === 400);
      assert.equal(response.status, expected);
    }
  });
}

test('ゲストがPPTXを抽出し、生成した部屋に登録ユーザーが合流して回答できる', async () => {
  const slides = [
    'データベースは複数のデータを整理して保存する仕組みです。表は行と列で構成され、行はレコード、列は属性を表します。',
    '主キーは表の行を一意に識別します。主キーには重複した値やNULLを設定できません。複数の列を組み合わせた主キーは複合主キーです。',
    '外部キーは別の表のキーを参照します。参照整合性は存在しない参照先を防ぎます。インデックスは検索を高速化します。',
    'SQLのSELECT文はデータの取得、INSERT文は追加、UPDATE文は変更、DELETE文は削除に利用します。',
    'WHERE句は条件で行を絞り込みます。ORDER BY句は結果の並べ替えに利用し、ASCは昇順でDESCは降順です。',
    'トランザクションは複数の操作を一つの処理単位にまとめます。COMMITは確定、ROLLBACKは取り消しに使います。',
  ];
  const bytes = zipSync(Object.fromEntries(slides.map((text, i) => [
    `ppt/slides/slide${i + 1}.xml`, strToU8(`<p:sld xmlns:a="a" xmlns:p="p"><p:cSld><p:spTree><a:p><a:r><a:t>${text}</a:t></a:r></a:p></p:spTree></p:cSld></p:sld>`),
  ])));
  const form = new FormData();
  form.set('files', new File([new Uint8Array(bytes)], 'lesson.pptx', { type: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' }));
  const headers = { Authorization: 'Bearer ' + guest };
  const response = await extract(new Request('http://localhost/api/extract-materials', { method: 'POST', headers, body: form }));
  assert.equal(response.status, 200);
  const { combinedText } = await response.json();
  assert.match(combinedText, /複合主キー/);
  const body = new FormData();
  for (const [key, value] of Object.entries({ lectureTitle: 'データベース入門', nickname: 'テスト', difficulty: 'normal', format: 'ox', timeLimitSec: '20', materialText: String(combinedText) })) body.set(key, value);
  const request = new Request('http://localhost/api/rooms/from-materials', { method: 'POST', headers, body });
  const room = await handleMaterialRoom(request, async input => {
    // multipart 送信時の改行は CRLF に正規化される。
    assert.equal(String(input.get('materialText')).replaceAll('\r\n', '\n'), combinedText);
    return { model: 'mock', keyPoints: [], questions: Array.from({ length: Number(input.get('count')) }, (_, i) => ({
      id: String(i), pageNumber: 1, prompt: 'テスト問題' + i, choices: ['正しい', '誤り'],
      correctIndex: 0, shortHint: 'ヒント', evidence: '根拠', stage: 'mob' as const,
    })) };
  });
  assert.equal(room.status, 201);
  const { roomId, inviteToken } = await room.json();
  async function act(token: string, action: RoomAction, data: object) {
    const result = await handleRoomRequest(new Request('http://localhost/api/rooms', {
      method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }), action, roomId);
    assert.equal(result.status, 200, action);
  }
  await act(registered, 'join', { nickname: '参加者', inviteToken });
  await act(guest, 'start', {});
  await act(guest, 'answer', { turnIndex: 0, choiceIndex: 0 });
  await act(registered, 'answer', { turnIndex: 0, choiceIndex: 1 });
  const turn = await getAdminServices().db.doc(`rooms/${roomId}/turns/0`).get();
  assert.equal(turn.data()?.result.correctCount, 1);
});
