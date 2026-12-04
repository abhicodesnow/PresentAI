import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { hashGuestToken } from './guest';

const TOKEN = 'a3f1c9e07b5d42e8a1c6f0b9d3e7a2c4b8f5e1d0c7a9b3e6f2d4c8a0b1e5f7d9';

test('hashes a well-formed guest token with SHA-256', () => {
  const expected = createHash('sha256').update(TOKEN).digest('hex');
  assert.equal(hashGuestToken(TOKEN), expected);
  assert.equal(hashGuestToken(`  ${TOKEN}\n`), expected);
  assert.equal(hashGuestToken('A_b-'.repeat(8)), createHash('sha256').update('A_b-'.repeat(8)).digest('hex'));
});

test('gives different tokens different hashes', () => {
  assert.notEqual(hashGuestToken(TOKEN), hashGuestToken(TOKEN.replace(/.$/, '0')));
});

test('treats a missing or malformed token as no token', () => {
  assert.equal(hashGuestToken(undefined), null);
  assert.equal(hashGuestToken(''), null);
  assert.equal(hashGuestToken('too-short'), null);
  assert.equal(hashGuestToken('x'.repeat(129)), null);
  assert.equal(hashGuestToken(`${TOKEN.slice(0, 40)} ${TOKEN.slice(40)}`), null);
  assert.equal(hashGuestToken(`${TOKEN.slice(0, 40)}/=+`), null);
});
