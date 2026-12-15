import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isSameRoomOrigin } from './roomOrigin.ts';

function makeRequest(url: string, headers: Record<string, string>): Pick<Request, 'url' | 'headers'> {
  return {
    url,
    headers: new Headers(headers),
  };
}

test('Originヘッダーが無いリクエストは許可する', () => {
  const req = makeRequest('http://localhost:3000/api/rooms/from-materials', {});
  assert.equal(isSameRoomOrigin(req), true);
});

test('localhost同士の同一オリジンを許可する', () => {
  const req = makeRequest('http://localhost:3000/api/rooms/from-materials', {
    origin: 'http://localhost:3000',
  });
  assert.equal(isSameRoomOrigin(req), true);
});

test('request.urlがlocalhostでもHostヘッダーとLAN IPのOriginが一致すれば許可する', () => {
  const req = makeRequest('http://localhost:3000/api/rooms/from-materials', {
    host: '172.20.0.88:3000',
    origin: 'http://172.20.0.88:3000',
  });
  assert.equal(isSameRoomOrigin(req), true);
});

test('x-forwarded-hostとx-forwarded-protoがOriginと一致すれば許可する', () => {
  const req = makeRequest('http://localhost:3000/api/rooms/from-materials', {
    'x-forwarded-proto': 'https',
    'x-forwarded-host': 'slide-raid.example.com',
    origin: 'https://slide-raid.example.com',
  });
  assert.equal(isSameRoomOrigin(req), true);
});

test('外部オリジンからのリクエストはHostの有無に関わらず拒否する', () => {
  const withoutHost = makeRequest('http://localhost:3000/api/rooms', {
    origin: 'https://attacker.example',
  });
  const withHost = makeRequest('http://localhost:3000/api/rooms', {
    host: '172.20.0.88:3000',
    origin: 'https://attacker.example',
  });
  assert.equal(isSameRoomOrigin(withoutHost), false);
  assert.equal(isSameRoomOrigin(withHost), false);
});

test('プロトコルが一致しない場合は拒否する', () => {
  const req = makeRequest('http://localhost:3000/api/rooms', {
    'x-forwarded-proto': 'https',
    'x-forwarded-host': 'slide-raid.example.com',
    origin: 'http://slide-raid.example.com',
  });
  assert.equal(isSameRoomOrigin(req), false);
});

test('不正なOrigin文字列は拒否する', () => {
  const req = makeRequest('http://localhost:3000/api/rooms', {
    origin: 'not-a-valid-origin',
  });
  assert.equal(isSameRoomOrigin(req), false);
});
