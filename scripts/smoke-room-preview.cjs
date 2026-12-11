const assert = require('node:assert/strict');

// 実環境用URLや実アカウントは受け取らない。プレビュー専用の固定接続先のみ使用。
const origin = 'http://localhost:3001';
const projectId = 'demo-slide-raid-room-preview';
async function actor() {
  const response = await fetch('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-api-key', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ returnSecureToken: true }),
  });
  assert.equal(response.status, 200, 'Auth Emulatorが応答しません。');
  const value = await response.json();
  // Emulatorで発行されたプレビュー用トークン以外をAPIへ送らない。
  const payload = JSON.parse(Buffer.from(value.idToken.split('.')[1], 'base64url').toString());
  assert.equal(payload.aud, projectId);
  return value.idToken;
}
function api(route, token, value) {
  return fetch(origin + route, { method: 'POST', headers: {
    'Content-Type': 'application/json', Origin: origin,
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }, body: JSON.stringify(value) });
}
async function main() {
  assert.equal((await fetch(origin + '/lobby')).status, 200);
  assert.equal((await api('/api/rooms', null, {})).status, 401);
  const host = await actor();
  const created = await api('/api/rooms', host, { lectureTitle: 'ローカル疎通確認', nickname: '確認用ホスト' });
  assert.equal(created.status, 201, 'プレビュー用APIの作成が失敗しました。');
  const { roomId, inviteToken } = await created.json();
  const route = `/api/rooms/${roomId}/join`;
  const guest = await actor();
  assert.equal((await api(route, guest, { nickname: '確認用参加者' })).status, 403);
  for (const token of [guest, await actor(), await actor()]) {
    assert.equal((await api(route, token, { nickname: '確認用参加者', inviteToken })).status, 200);
  }
  assert.equal((await api(route, await actor(), { nickname: '5人目', inviteToken })).status, 409);
  const room = await fetch(`http://127.0.0.1:8080/v1/projects/${projectId}/databases/(default)/documents/rooms/${roomId}`, {
    headers: { Authorization: `Bearer ${host}` },
  });
  assert.equal(room.status, 200);
  assert.equal((await room.json()).fields.memberCount.integerValue, '4');
  console.log('成功: 画面200 / 未認証401 / 作成201 / 招待なし403 / 4人参加 / 5人目409。');
}
main().catch(() => { console.error('ローカル疎通確認に失敗しました。プレビューの起動・ポート・ルールを確認してください。'); process.exitCode = 1; });
