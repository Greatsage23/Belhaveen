import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import ts from 'typescript';
import * as policy from '../lib/attendance.ts';
const db=new PGlite(),require=createRequire(import.meta.url);
const read=f=>readFileSync(f,'utf8');
const query=async(sql,args)=>(await db.query(sql,args)).rows;
const transaction=f=>db.transaction(t=>f({query:async(sql,args)=>{
 const result=await t.query(sql,args);
 return {...result,rowCount:result.affectedRows||result.rows.length}
}}));
await db.exec(read('migrations/001_initial.sql'));
await db.exec('CREATE TABLE bms_parent_students(parent_id uuid,student_id uuid)');
await db.exec(read('migrations/027_attendance.sql'));
await db.exec(read('migrations/028_whatsapp.sql'));
const [admin,teacher,head,student,other,period,classId,second]=Array.from({length:8},()=>randomUUID());
for(const [uid,role] of [[admin,'administrator'],[teacher,'teacher'],[head,'headteacher'],[student,'student'],[other,'student']])
 await query("INSERT INTO bms_users(id,name,login,role,password_hash) VALUES($1,$2,$3,$4,'test')",[uid,role,uid,role]);
await query("INSERT INTO bms_classes VALUES($1,'Primary 1','Primary'),($2,'Basic 7','JHS')",[classId,second]);
await query("INSERT INTO bms_students VALUES($1,'001',$3),($2,'002',$3)",[student,other,classId]);
await query("INSERT INTO bms_periods VALUES($1,'2026/2027','Term 1',true)",[period]);
await query('INSERT INTO bms_parent_students VALUES($1,$2)',[admin,student]);
let user={id:admin,role:'administrator'};
const mocks={'next/server':{},'../../../lib/attendance':policy,'../../../lib/auth':{actor:async()=>user,origin:()=>{}},
 '../../../lib/attendance-sms':{smsActive:()=>false},'../../../lib/db':{query,transaction},
 '../../../lib/domain':{manager:a=>['administrator','headteacher'].includes(a.role)}};
const api={};
const source=read('app/api/attendance/route.ts').replace("new Date().toISOString().slice(0,10)","'2026-11-23'");
const output=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
new Function('require','exports',output)(name=>mocks[name]??require(name),api);
const get=async()=>{const r=await api.GET(new Request('https://test.invalid/'));assert.equal(r.status,200);return r.json()};
async function send(action,fields={},ok=true){
 const r=await api.POST({json:async()=>({action,period,classId,day:'2026-11-23',...fields})});
 assert.equal(r.ok,ok,action+': '+await r.text());
}
assert.equal((await get()).classes.length,2);
await send('assign',{teacherId:teacher});
await send('whatsapp-contact',{student,phone:'0240000000'},false);
await send('whatsapp-contact',{student,phone:'0240000000',consent:true});
user={id:teacher,role:'teacher'};
assert.equal((await get()).students.length,2);
await send('submit',{classId:second,revision:0,marks:{}},false);
await send('save',{revision:0,marks:{[student]:'Absent'}});
assert.equal((await get()).history.length,0);
await send('preview',{student,status:'Absent'},false);
await send('submit',{revision:1,marks:{[student]:'Absent',[other]:'Present'}});
await send('submit',{revision:2,marks:{[student]:'Absent',[other]:'Present'}},false);
await send('preview',{student,status:'Absent'});
await send('preview',{student:other,status:'Present'},false);
await send('whatsapp-contact',{student,phone:''},false);
assert.equal((await get()).students.find(s=>s.id===student).phone,null);
await send('request',{student,status:'Late',reason:'Arrived after register'});
const change=(await get()).corrections[0].id;
user={id:head,role:'headteacher',classIds:[second]};
assert.equal((await get()).history.length,0);
await send('approve',{change},false);
user.classIds=[classId];
await send('approve',{change});
await send('preview',{student,status:'Late'},false);
user={id:teacher,role:'teacher'};
await send('preview',{student,status:'Absent'},false);
await send('preview',{student,status:'Late'});
user={id:admin,role:'administrator'};
await send('whatsapp-contact',{student,phone:''});
await send('preview',{student,status:'Late'},false);
for(const account of [{role:'parent',id:admin},{role:'student',id:student}]){
 user=account;const data=await get();
 assert.equal(data.history.length,1);
 assert.equal(data.history[0].status,'Late');
 assert.ok(!data.students);
}
const sms={};
const smsCode=ts.transpileModule(read('lib/attendance-sms.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
const sent=[];
const env={};
new Function('require','exports','fetch','process',smsCode)(()=>({query}),sms,async(url,init)=>{sent.push(JSON.parse(init.body));return {ok:true,json:async()=>({status:'success'})}}, {env});
assert.equal(sms.smsActive(),false);
Object.assign(env,{ATTENDANCE_SMS_ENABLED:'true',ARKESEL_API_KEY:'dummy',ARKESEL_SENDER_ID:'Belhaven'});
await query("UPDATE bms_marks SET status='Absent'");
await sms.sendAbsences(classId,'2026-11-23');
assert.equal(sent.length,0);
user={id:admin,role:'administrator'};
await query('INSERT INTO bms_sms_contacts VALUES($1,$2)',[student,'+233240000000']);
await sms.sendAbsences(classId,'2026-11-23');
await sms.sendAbsences(classId,'2026-11-23');
assert.equal(sent.length,1);
assert.deepEqual(sent[0].recipients,['+233240000000']);
await db.close();
console.log('Attendance integration passed');
