import test from 'node:test';
import assert from 'node:assert/strict';
import {areas,automaticSlots,pesewas,nextClass} from '../lib/school.ts';
test('only authorised roles can access business functions',()=>{
 assert.ok(!areas('teacher').includes('Fees'));
 assert.ok(!areas('parent').includes('Payroll'));
 assert.ok(!areas('accountant').includes('Alumni'));
 assert.equal(areas('administrator').length,11);
 assert.deepEqual(areas('unknown'),[]);
});
test('fees are positive whole pesewas',()=>{
 assert.equal(pesewas('12.30'),1230);assert.equal(pesewas('0',true),0);
 for(const invalid of ['0','1.234','-1','NaN','1e4',''])assert.throws(()=>pesewas(invalid));
});
test('progression preserves JHS streams and does not guess a new stream',()=>{
 assert.equal(nextClass('Basic 7 B'),'Basic 8 B');
 assert.equal(nextClass('Basic 9 A'),'Graduated');
 assert.equal(nextClass('Primary 6'),'');
});
test('periods avoid other classes and reject an impossible timetable',()=>{
 const assignment={teacher_id:'a',subject_id:'math',frequency:5};
 const busy=[{teacher_id:'a',weekday:1,slot:1}];
 const rows=automaticSlots([assignment],busy,2);
 assert.equal(new Set(rows.map(r=>r.weekday)).size,5);
 assert.equal(rows.some(r=>r.weekday===1&&r.slot===1),false);
 assert.throws(()=>automaticSlots([assignment],busy,1));
});
