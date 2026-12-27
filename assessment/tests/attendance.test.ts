import test from 'node:test';
import assert from 'node:assert/strict';
import {summary,schoolDay,guardianPhone,checkRoster} from '../lib/attendance.ts';
test('late is present and absence categories stay separate',()=>{
 assert.deepEqual(summary(['Present','Late','Sick','Excused','Absent'].map(status=>({status}))),{days:5,present:2,late:1,sick:1,excused:1,absent:1,rate:'40.0%'});
 assert.equal(summary([]).rate,'—');
});
test('drafts can be partial but final registers match the roster',()=>{
 checkRoster(['one'],{},false);
 assert.throws(()=>checkRoster(['one'],{},true));
 assert.throws(()=>checkRoster(['one'],{two:'Late'},false));
 assert.throws(()=>checkRoster([],{},true));
 checkRoster(['one'],{one:'Present'},true);
});
test('school week and Ghana mobile formats',()=>{
 assert.ok(schoolDay('2026-11-23'));
 assert.ok(!schoolDay('2026-11-22'));
 assert.equal(guardianPhone('024 111 2222'),'+233241112222');
 assert.throws(()=>guardianPhone('0000'));
});
