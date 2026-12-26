import test from 'node:test';
import assert from 'node:assert/strict';
import {origin} from '../lib/origin.ts';

test('school proxy and direct portal accept only trusted origins', () => {
  const host = 'belhaveen-assessment.vercel.app';
  const portal = 'https://' + host;
  const school = 'https://belhaveen.vercel.app';
  const check = (source: string, target = host) => origin(new Request(portal + '/api/auth',
    {headers: {host: target, ...(source ? {origin: source} : {})}}));
  process.env.APP_ORIGIN = school;
  check(school);
  check(portal);
  for (const source of ['', 'null', portal + '.example.org', 'http://' + host])
    assert.throws(() => check(source), /Invalid request origin/);
  assert.throws(() => check(portal, 'other.example'));
  delete process.env.APP_ORIGIN;
  assert.throws(() => check(portal));
});
