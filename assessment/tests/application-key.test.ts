import test from 'node:test';
import assert from 'node:assert/strict';
import {issueKey,keyOwner,admissionPhone} from '../lib/application-key.ts';
import {canNavigate,dashboardActions} from '../lib/navigation.ts';
test('application access needs the original key and phone, including Ghana local format',()=>{
 const key=issueKey();
 const owner=keyOwner('024 000 0000',key);
 assert.equal(owner,keyOwner('+233240000000',key.replaceAll('-','').toLowerCase()));
 assert.notEqual(owner,keyOwner('0240000001',key));
 assert.notEqual(owner,keyOwner('0240000000',issueKey()));
 assert.throws(()=>keyOwner('0240000000','1234'));
 assert.throws(()=>admissionPhone('invalid'));
});
test('headteacher review is separate from teacher entry',()=>{
 assert.equal(canNavigate('headteacher','Teacher Portal'),false);
 assert.ok(dashboardActions('headteacher').some(a=>a.view==='Assessment Records'));
 for(const role of ['teacher','headteacher','student','parent','administrator'] as const)
  assert.equal(canNavigate(role,'Assessment Records'),role==='headteacher');
});

import {admissionClassId} from '../lib/admission-domain.ts';
test('accept original PostgreSQL class identifiers while rejecting malformed input',()=>{
 assert.ok(admissionClassId.safeParse('565e5a65-8323-d883-c1c9-2250594fb042').success);
 assert.equal(admissionClassId.safeParse('Basic 1').success,false);
});
