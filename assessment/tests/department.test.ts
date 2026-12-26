import test from 'node:test';
import assert from 'node:assert/strict';
import {headAccess,requireClass} from '../lib/department.ts';
import {dashboardActions} from '../lib/navigation.ts';
import type {Actor} from '../lib/domain.ts';
const head:Actor={id:'h',name:'Head',role:'headteacher',must_change:false,version:1};
test('unassigned heads have no classes and cannot access unscoped resources',()=>{
 assert.deepEqual(headAccess(head),[]);
 for(const id of [null,undefined,'class'])assert.throws(()=>requireClass(head,id));
});
test('department accounts can use only explicitly permitted class IDs',()=>{
 for(const [own,other] of [['7a','kg'],['kg','7a']]){
  const actor={...head,classIds:[own]};
  assert.deepEqual(headAccess(actor),[own]);
  requireClass(actor,own);
  assert.throws(()=>requireClass(actor,other));
 }
});
test('only administrators manage heads and change the school-wide term',()=>{
 assert.equal(headAccess({...head,role:'administrator'}),null);
 for(const role of ['administrator','headteacher','student','parent','teacher'] as const){
  for(const anchor of ['Manage-Heads','academic-period']){
   assert.equal(dashboardActions(role).some(x=>x.anchor===anchor),role==='administrator');
  }
 }
});
