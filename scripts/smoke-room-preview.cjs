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
  const players = [host, guest, await actor(), await actor()];
  for (const token of players.slice(1)) {
    assert.equal((await api(route, token, { nickname: '確認用参加者', inviteToken })).status, 200);
  }
  assert.equal((await api(route, await actor(), { nickname: '5人目', inviteToken })).status, 409);
  const room = await fetch(`http://127.0.0.1:8080/v1/projects/${projectId}/databases/(default)/documents/rooms/${roomId}`, {
    headers: { Authorization: `Bearer ${host}` },
  });
  assert.equal(room.status, 200);
  assert.equal((await room.json()).fields.memberCount.integerValue, '4');
  console.log('成功: 画面200 / 未認証401 / 作成201 / 招待なし403 / 4人参加 / 5人目409。');
  const gameRoute = `/api/rooms/${roomId}/game`;
  assert.equal((await api(gameRoute + '/prepare-demo', host, { timeLimitSec: 20 })).status, 200);
  assert.equal((await api(gameRoute + '/start', host, {})).status, 200);
  async function turn(index) {
    const response = await fetch(`http://127.0.0.1:8080/v1/projects/${projectId}/databases/(default)/documents/rooms/${roomId}/turns/${index}`, {
      headers: { Authorization: `Bearer ${host}` },
    });
    assert.equal(response.status, 200);
    return (await response.json()).fields;
  }
  async function until(timestamp) {
    const ms = Math.max(0, Date.parse(timestamp) + 100 - Date.now());
    assert.ok(ms <= 21_000, '固定の確認用待ち時間を超えました。');
    await new Promise((resolve) => setTimeout(resolve, ms));
  }
  let previous;
  for (let index = 0; index < 3; index++) {
    if (index > 0) {
      await until(previous.advanceAt.timestampValue);
      assert.equal((await api(gameRoute + '/advance', host, { turnIndex: index - 1 })).status, 200);
    }
    const current = await turn(index);
    assert.equal(/correctIndex|evidence/.test(JSON.stringify(current)), false, '回答前に正解が含まれています。');
    const answering = index === 1 ? players.slice(0, 3) : players;
    const responses = await Promise.all(answering.map((token, playerIndex) => api(gameRoute + '/answer', token, {
      turnIndex: index, choiceIndex: playerIndex === 0 ? [1, 2, 0][index] : ([1, 2, 0][index] + 1) % 4,
    })));
    assert.ok(responses.every((response) => response.status === 200));
    if (index === 1) {
      await until(current.deadlineAt.timestampValue);
      assert.equal((await api(gameRoute + '/advance', host, { turnIndex: index })).status, 200);
    }
    previous = await turn(index);
    assert.equal(previous.status.stringValue, 'result');
    assert.equal(previous.result.mapValue.fields.correctCount.integerValue, '1');
    console.log(`成功: 第${index + 1}問の${index === 1 ? '時間切れ' : '全員回答'}集計。`);
  }
  const finalRoom = await fetch(`http://127.0.0.1:8080/v1/projects/${projectId}/databases/(default)/documents/rooms/${roomId}`, { headers: { Authorization: `Bearer ${host}` } });
  assert.equal((await finalRoom.json()).fields.status.stringValue, 'finished');
  console.log('成功: 正解の回答前非公開 / 3問のターン進行 / 最終終了。');
}
main().catch(() => { console.error('ローカル疎通確認に失敗しました。プレビューの起動・ポート・ルールを確認してください。'); process.exitCode = 1; });
