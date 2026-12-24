import assert from 'node:assert/strict';
import { test } from 'node:test';
import { authCode, cannotReturnTo } from '../src/auth/redirect.ts';

test('finds the code Supabase returns with', () => {
  assert.equal(authCode('exp://abc-anonymous-8081.exp.direct/--/auth?code=1a-2b'), '1a-2b');
  assert.equal(authCode('prismart://auth?code=1a#'), '1a');
  assert.equal(authCode('prismart://auth?error=access_denied&error_description=x'), null);
  assert.equal(authCode('prismart://auth'), null);
});

test('knows the addresses Supabase refuses to return to', () => {
  for (const url of ['exp://192.168.1.20:8081/--/auth', 'exp://10.0.0.2/--/auth', 'exp://[fe80::1]:8081/--/auth']) {
    assert.ok(cannotReturnTo(url), url);
  }
  for (const url of ['exp://abc-anonymous-8081.exp.direct/--/auth', 'exp://127.0.0.1:8081/--/auth', 'prismart://auth',
    'exp://u.expo.dev/x/group/y/--/auth']) {
    assert.ok(!cannotReturnTo(url), url);
  }
});
