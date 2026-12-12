import test from 'node:test';
import assert from 'node:assert/strict';
import { AVATAR_EMOJIS, DEFAULT_AVATAR_EMOJI, resolveAvatar } from './avatar.ts';

test('keeps a valid emoji and color', () => {
  const a = resolveAvatar(AVATAR_EMOJIS[3], 'rose');
  assert.equal(a.emoji, AVATAR_EMOJIS[3]);
  assert.equal(a.color.id, 'rose');
});

test('falls back to defaults for missing or unknown values', () => {
  const a = resolveAvatar(undefined, undefined);
  assert.equal(a.emoji, DEFAULT_AVATAR_EMOJI);
  assert.equal(a.color.id, 'sky');
  const b = resolveAvatar('💣', 'neon');
  assert.equal(b.emoji, DEFAULT_AVATAR_EMOJI);
  assert.equal(b.color.id, 'sky');
});
