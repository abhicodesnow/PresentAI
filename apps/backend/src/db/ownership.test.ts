import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PgDialect } from 'drizzle-orm/pg-core';
import { ownedBy } from './ownership';

const dialect = new PgDialect();

function render(requester: Parameters<typeof ownedBy>[0]) {
  const { sql, params } = dialect.sqlToQuery(ownedBy(requester));
  return { sql, params };
}

test('a request with no identity owns no deck', () => {
  assert.deepEqual(render({ userId: null, guestTokenHash: null }), { sql: 'false', params: [] });
});

test('a signed-in user owns the decks with their user id', () => {
  assert.deepEqual(render({ userId: 'user_1', guestTokenHash: null }), {
    sql: '"decks"."user_id" = $1',
    params: ['user_1'],
  });
});

test('a guest owns the decks with their guest token hash', () => {
  assert.deepEqual(render({ userId: null, guestTokenHash: 'abc123' }), {
    sql: '"decks"."guest_token_hash" = $1',
    params: ['abc123'],
  });
});

test('a signed-in user who still holds a guest token owns both', () => {
  assert.deepEqual(render({ userId: 'user_1', guestTokenHash: 'abc123' }), {
    sql: '("decks"."user_id" = $1 or "decks"."guest_token_hash" = $2)',
    params: ['user_1', 'abc123'],
  });
});
