import {PGlite} from '@electric-sql/pglite';
import {readFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import ts from 'typescript';
import * as policy from '../lib/school.ts';
const db=new PGlite(),require=createRequire(import.meta.url);
const read=f=>readFileSync(f,'utf8');
const query=async(sql,args)=>(await db.query(sql,args)).rows;
const transaction=f=>db.transaction(t=>f({query:async(sql,args)=>t.query(sql,args)}));
for(const file of ['001_initial','003_parent_accounts','027_attendance','029_school'])await db.exec(read('migrations/'+file+'.sql'));
const [admin,teacher,head,student,other,period,cls,second,parent,accountant,subject,assignment]=Array.from({length:12},()=>randomUUID());
const roles=new Map([[admin,'administrator'],[teacher,'teacher'],[head,'headteacher'],[student,'student'],[other,'student'],[parent,'parent'],[accountant,'accountant']]);
for(const [uid,role] of roles)
 await query("INSERT INTO bms_users(id,name,login,role,password_hash) VALUES($1,$2,$3,$4,'test')",[uid,role,uid,role]);
await query("INSERT INTO bms_classes VALUES($1,'Basic 9 A','JHS'),($2,'Basic 8 A','JHS')",[cls,second]);
await query("INSERT INTO bms_students VALUES($1,'001',$3),($2,'002',$3)",[student,other,cls]);
await query("INSERT INTO bms_periods VALUES($1,'2026/2027','Term 3',true)",[period]);
await query('INSERT INTO bms_parent_students VALUES($1,$2)',[parent,student]);
await query("INSERT INTO bms_subjects(id,name) VALUES($1,'Maths')",[subject]);
await query('INSERT INTO bms_assignments VALUES($1,$2,$3,$4)',[assignment,teacher,cls,subject]);
let uid=admin;
const mocks={'../../../lib/school':policy,'../../../lib/auth':{actor:async()=>({id:uid,role:roles.get(uid),classIds:uid===head?[cls]:[]}),origin:()=>{}},
 '../../../lib/crypto':{hash:async()=> 'test'},'../../../lib/db':{query,transaction},
 '../../../lib/domain':{manager:a=>['administrator','headteacher'].includes(a.role)}};
const api={};
const output=ts.transpileModule(read('app/api/school/route.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
new Function('require','exports',output)(name=>mocks[name]??require(name),api);
async function get(area,ok=true){
 const res=await api.GET(new Request('https://test.invalid/?area='+encodeURIComponent(area)+'&class='+cls));
 assert.equal(res.ok,ok,area+' '+roles.get(uid));return res.json()
}
async function send(area,action,fields={},ok=true){
 const r=await api.POST({json:async()=>({area,action,cls,period,key:randomUUID(),...fields})});
 assert.equal(r.ok,ok,area+' '+action+': '+await r.text());
}
for(const [user,role] of roles){uid=user;for(const area of policy.areas(role))await get(area)}
uid=accountant;await get('Alumni',false);
await send('Fees','rule',{label:'Tuition',amount:'150.10'});
const rule=(await get('Fees')).rules[0];
await send('Fees','apply',{id:rule.id});
await send('Fees','apply',{id:rule.id},false);
await send('Fees','entry',{kind:'payment',student,method:'Cash',label:'Part',amount:'20'});
uid=parent;assert.equal((await get('Fees')).rows.length,2);
await send('Fees','entry',{kind:'charge',student,amount:10,label:'Test'},false);
uid=admin;
await send('Inventory','item',{name:'Book',location:'Store',minimum:1});
const item=(await get('Inventory')).items[0].id;
await send('Inventory','stock',{item,quantity:3,reason:'In'});
await send('Inventory','stock',{item,quantity:-4,reason:'Out'},false);
await send('Timetable','generate',{slots:8});
assert.equal((await get('Timetable')).rows.length,3);
await send('Timetable','slot',{assignment,weekday:1,slot:1},false);
await send('Payroll','payroll',{month:'2026-12',staff:teacher,basic:100,extra:2,deductions:3,notes:''});
const pay=(await get('Payroll')).rows[0];
uid=teacher;assert.equal((await get('Payroll')).rows.length,0);
uid=admin;await send('Payroll','approve',pay);
await send('Payroll','paid',{id:pay.id,reference:'Test'});
await send('Digital Library','create',{title:'Reading',body:'Book',url:'https://example.org'});
await send('Calendar','create',{title:'Exam',body:'Test',day:'2026-12-10',scope:'Whole school'});
uid=teacher;
await send('Staff Attendance','in');await send('Staff Attendance','in',{},false);await send('Staff Attendance','out');
await send('Homework','create',{title:'Exercise',body:'Compute',assignment,day:'2026-12-10'});
uid=student;
const work=(await get('Homework')).rows[0];
await send('Homework','answer',{id:work.id,answer:'42'});
uid=teacher;await send('Homework','grade',{id:work.id,student,score:95,feedback:'Good'});
uid=other;assert.equal((await get('Homework')).answers.length,0);
uid=head;await send('Report Cards','remark',{student,notes:'Excellent'});
uid=admin;await send('Promotion','promote',{students:[student],to:'Graduated',confirm:'PROMOTE'});
assert.equal((await get('Alumni')).rows.length,1);
assert.equal((await get('Fees')).rows.length,3);
assert.equal((await query('SELECT disabled FROM bms_users WHERE id=$1',[student]))[0].disabled,true);
await db.close();
console.log('School services integration passed');
