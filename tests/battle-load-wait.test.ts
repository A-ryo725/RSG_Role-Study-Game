import assert from 'node:assert/strict';
import { before, test } from 'node:test';
import { randomUUID } from 'node:crypto';
import { getAdminServices } from '../src/lib/server/firebaseAdmin';
import { createLobby, joinLobby } from '../src/lib/server/roomService';
import { startGame, markBattleLoaded } from '../src/lib/server/turnService';
import { BATTLE_INTRO_MS, BATTLE_LOAD_WAIT_MS } from '../src/lib/roomContracts';

const projectId = 'demo-slide-raid-room-test';
before(() => {
  assert.equal(process.env.GCLOUD_PROJECT, projectId);
  process.env.FIREBASE_ADMIN_PROJECT_ID = projectId;
});
const turn = (id: string) => getAdminServices().db.doc(`rooms/${id}/turns/0`);

async function fixture() {
  const host = randomUUID(), guest = randomUUID();
  const questions = Array.from({ length: 6 }, (_, i) => ({ id: String(i), prompt: `設問${i}`, pageNumber: 1,
    choices: ['正解', '誤答1', '誤答2', '誤答3'], correctIndex: 0, shortHint: '', evidence: '解説', stage: 'mob' as const }));
  const created = await createLobby(host, { lectureTitle: '読み込み待ち', nickname: 'ホスト' }, { difficulty: 'normal', timeLimitSec: 20, questions });
  await joinLobby(guest, created.roomId, { nickname: 'ゲスト', inviteToken: created.inviteToken });
  const startAt = Date.now();
  await startGame(host, created.roomId, {});
  return { host, guest, roomId: created.roomId, startAt };
}

test('1問目は全員の読み込み完了まで回答開始を遅らせ、そろったら演出の長さだけ後に始める', async () => {
  const f = await fixture();
  let data = (await turn(f.roomId).get()).data()!;
  assert.equal(data.waitingForLoad, true);
  assert.ok(data.startedAt.toMillis() >= f.startAt + BATTLE_LOAD_WAIT_MS + BATTLE_INTRO_MS);

  await markBattleLoaded(f.host, f.roomId, { turnIndex: 0 });
  data = (await turn(f.roomId).get()).data()!;
  assert.equal(data.waitingForLoad, true);
  assert.deepEqual(data.loadedUids, [f.host]);

  const before = Date.now();
  await markBattleLoaded(f.guest, f.roomId, { turnIndex: 0 });
  const after = Date.now();
  data = (await turn(f.roomId).get()).data()!;
  assert.equal(data.waitingForLoad, false);
  const startedAt = data.startedAt.toMillis();
  assert.ok(startedAt >= before + BATTLE_INTRO_MS && startedAt <= after + BATTLE_INTRO_MS);
  // 制限時間はそろった時点から丸ごと使える
  assert.equal(data.deadlineAt.toMillis() - startedAt, 20_000);

  // 同じ人の再送・そろった後の送信は何も変えない
  assert.deepEqual(await markBattleLoaded(f.host, f.roomId, { turnIndex: 0 }), { changed: false });
});

test('参加者でない人の読み込み完了は受け付けない', async () => {
  const f = await fixture();
  await assert.rejects(markBattleLoaded(randomUUID(), f.roomId, { turnIndex: 0 }),
    (error: unknown) => [403, 404].includes((error as { status: number }).status));
});
