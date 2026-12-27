
import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {actor,origin} from '../../../lib/auth';
import {query,transaction} from '../../../lib/db';
import {type Actor,manager} from '../../../lib/domain';
import {checkRoster,guardianPhone,whatsappDraft,schoolDay,statuses} from '../../../lib/attendance';


const today=()=>new Date().toISOString().slice(0,10);
const id=z.uuid(),reason=z.string().trim().min(2).max(300);
function deny():never{throw Error('Access denied')}
const reply=(data:unknown)=>Response.json(data,{headers:{'Cache-Control':'private, no-store'}});
async function classesFor(a:Actor){
 const ids=a.role==='administrator'?null:a.role==='headteacher'?a.classIds??[]:
 a.role==='teacher'?(await query('SELECT class_id FROM bms_form_teachers WHERE teacher_id=$1',[a.id])).map(r=>r.class_id):[];
 return query(`SELECT c.id,c.name,t.teacher_id,u.name AS teacher FROM bms_classes c
 LEFT JOIN bms_form_teachers t ON t.class_id=c.id LEFT JOIN bms_users u ON t.teacher_id=u.id AND NOT u.disabled
 WHERE NOT c.archived AND ($1::uuid[] IS NULL OR c.id=ANY($1)) ORDER BY c.name`,[ids]);
}
export async function GET(req:Request){
 try{
 const a=await actor(),q=new URL(req.url).searchParams,day=z.iso.date().parse(q.get('day')||today());
 if(a.role==='accountant')deny();
 const periods=await query('SELECT * FROM bms_periods ORDER BY active DESC,year DESC,term');
 const period=q.get('period')||periods[0]?.id||null;
 const family=a.role==='student'||a.role==='parent',admin=a.role==='administrator';
 const classes=await classesFor(a),ids=classes.map(c=>c.id);
 const history=await query(`SELECT m.day::text AS day,m.status,m.class_id,m.student_id,u.name,c.name AS class_name
 FROM bms_marks m JOIN bms_registers r USING(class_id,day) JOIN bms_users u ON m.student_id=u.id
 JOIN bms_classes c ON m.class_id=c.id WHERE r.submitted AND r.period_id=$1 AND
 (m.class_id=ANY($2::uuid[]) OR ($3='student' AND m.student_id=$4)
 OR ($3='parent' AND EXISTS(SELECT 1 FROM bms_parent_students p WHERE p.parent_id=$4 AND p.student_id=m.student_id)))
 ORDER BY m.day DESC,u.name`,[period,ids,a.role,a.id]);
 if(family)return reply({history,periods,period,day});
 const selected=q.get('class')||ids[0]||null;
 if(selected&&!ids.includes(selected))deny();
 const registers=await query('SELECT class_id,submitted,revision,period_id FROM bms_registers WHERE day=$1 AND class_id=ANY($2::uuid[])',[day,ids]);
 const locked=registers.some(r=>r.class_id===selected&&r.submitted);
 const students=await query(`SELECT s.id,u.name,s.index_number,m.status,CASE WHEN $3 THEN g.phone END AS phone,
 (g.phone IS NOT NULL) AS can_notify FROM bms_students s JOIN bms_users u ON u.id=s.id
 LEFT JOIN bms_marks m ON m.student_id=s.id AND m.class_id=$1 AND m.day=$2
 LEFT JOIN bms_whatsapp_contacts g ON g.student_id=s.id
 WHERE CASE WHEN $4 THEN m.student_id IS NOT NULL ELSE s.class_id=$1 AND NOT u.disabled END ORDER BY u.name`,[selected,day,admin,locked]);
 const corrections=await query(`SELECT x.id,x.student_id,x.day::text AS day,x.previous,x.requested,x.reason,x.approved,u.name,c.name AS class_name
 FROM bms_corrections x JOIN bms_marks m USING(student_id,day) JOIN bms_users u ON u.id=x.student_id
 JOIN bms_classes c ON c.id=m.class_id WHERE m.class_id=ANY($1::uuid[]) ORDER BY (x.approved IS NULL) DESC,x.created_at DESC LIMIT 200`,[ids]);
 const teachers=admin?await query("SELECT id,name FROM bms_users WHERE role='teacher' AND NOT disabled ORDER BY name"):[];
 const holidays=await query('SELECT day::text AS day,reason FROM bms_holidays ORDER BY day DESC');
 return reply({classes,students,history,periods,period,day,selected,registers,corrections,teachers,holidays,today:today()});
 }catch{return Response.json({error:'Cannot access attendance. Check your session and class.'},{status:403})}
}

export async function POST(req:Request){
 try{
 origin(req);
 const a=await actor(),p=await req.json(),action=z.enum(['assign','holiday','restore','whatsapp-contact','preview','save','submit','request','approve','reject']).parse(p.action);
 const day=z.iso.date().parse(p.day),classId=id.parse(p.classId),admin=a.role==='administrator';
 if(!(await classesFor(a)).some(c=>c.id===classId))deny();
 if(action==='preview'){
  if(!admin&&a.role!=='teacher')deny();
  const [row]=await query(`SELECT u.name,g.phone,m.status FROM bms_marks m
    JOIN bms_registers r USING(class_id,day)
    JOIN bms_whatsapp_contacts g USING(student_id)
    JOIN bms_students s ON s.id=m.student_id AND s.class_id=m.class_id
    JOIN bms_users u ON u.id=s.id AND NOT u.disabled
    WHERE m.student_id=$1 AND m.day=$2 AND m.class_id=$3 AND r.submitted
    AND m.status IN ('Absent','Late') AND ($4::boolean OR EXISTS
    (SELECT 1 FROM bms_form_teachers WHERE class_id=m.class_id AND teacher_id=$5))`,
    [id.parse(p.student),day,classId,admin,a.id]);
  if(!row||row.status!==p.status)throw Error('Refresh the register and verify the guardian contact and mark.');
  return reply(whatsappDraft(row.name,row.phone,row.status,day));
 }
 await transaction(async c=>{
  await c.query('SELECT pg_advisory_xact_lock(hashtext($1))',['attendance:'+day]);
  if(['assign','holiday','restore','whatsapp-contact'].includes(action)&&!admin)deny();
  const register=(await c.query('SELECT * FROM bms_registers WHERE class_id=$1 AND day=$2 FOR UPDATE',[classId,day])).rows[0];
  if(action==='assign'){
   if(!p.teacherId)await c.query('DELETE FROM bms_form_teachers WHERE class_id=$1',[classId]);
   else if(!(await c.query(`INSERT INTO bms_form_teachers(class_id,teacher_id)
    SELECT $1,id FROM bms_users WHERE id=$2 AND role='teacher' AND NOT disabled
    ON CONFLICT(class_id) DO UPDATE SET teacher_id=excluded.teacher_id`,[classId,id.parse(p.teacherId)])).rowCount)deny();
  }else if(action==='holiday'){
   if((await c.query('SELECT 1 FROM bms_registers WHERE day=$1',[day])).rowCount)throw Error('This date already has attendance records.');
   await c.query('INSERT INTO bms_holidays VALUES($1,$2) ON CONFLICT(day) DO UPDATE SET reason=excluded.reason',[day,reason.parse(p.reason)]);
  }else if(action==='restore'){
   await c.query('DELETE FROM bms_holidays WHERE day=$1',[day]);
  }else if(action==='whatsapp-contact'){
   const student=id.parse(p.student);
   if(!(await c.query('SELECT 1 FROM bms_students WHERE id=$1 AND class_id=$2',[student,classId])).rowCount)deny();
   if(!p.phone)await c.query('DELETE FROM bms_whatsapp_contacts WHERE student_id=$1',[student]);
   else{
    if(p.consent!==true)deny();
    await c.query('INSERT INTO bms_whatsapp_contacts(student_id,phone,confirmed_by) VALUES($1,$2,$3) ON CONFLICT(student_id) DO UPDATE SET phone=excluded.phone,confirmed_by=$3,confirmed_at=now()',[student,guardianPhone(z.string().parse(p.phone)),a.id]);
   }
  }else if(action==='save'||action==='submit'){
   if(a.role!=='teacher'||day!==today()||!schoolDay(day)||register?.submitted)deny();
   if(!(await c.query('SELECT 1 FROM bms_form_teachers WHERE teacher_id=$1 AND class_id=$2 FOR UPDATE',[a.id,classId])).rowCount)deny();
   if((await c.query('SELECT 1 FROM bms_holidays WHERE day=$1',[day])).rowCount)throw Error('School is closed');
   if((register?.revision??0)!==p.revision)throw Error('Register changed. Refresh before saving.');
   const period=(await c.query('SELECT id FROM bms_periods WHERE active FOR SHARE')).rows[0];
   if(!period||period.id!==p.period)throw Error('Choose the active term');
   const roster=(await c.query('SELECT s.id FROM bms_students s JOIN bms_users u ON s.id=u.id WHERE s.class_id=$1 AND NOT u.disabled FOR SHARE',[classId])).rows.map(r=>r.id);
   const marks=z.record(id,z.enum(statuses)).parse(p.marks);
   checkRoster(roster,marks,action==='submit');
   await c.query(`INSERT INTO bms_registers(class_id,day,period_id,submitted,author) VALUES($1,$2,$3,$4,$5)
   ON CONFLICT(class_id,day) DO UPDATE SET revision=bms_registers.revision+1,period_id=$3,submitted=$4,author=$5`,[classId,day,period.id,action==='submit',a.id]);
   await c.query('DELETE FROM bms_marks WHERE class_id=$1 AND day=$2',[classId,day]);
   await c.query(`INSERT INTO bms_marks(class_id,day,student_id,status)
   SELECT $1,$2,key::uuid,value FROM jsonb_each_text($3::jsonb)`,[classId,day,JSON.stringify(marks)]);
  }else if(action==='request'){
   if(a.role!=='teacher'||!register?.submitted)deny();
   const result=await c.query(`INSERT INTO bms_corrections(id,student_id,day,previous,requested,reason,author)
   SELECT $1,student_id,day,status,$2,$3,$4 FROM bms_marks WHERE student_id=$5 AND day=$6 AND class_id=$7 AND status<>$2`,
   [randomUUID(),z.enum(statuses).parse(p.status),reason.parse(p.reason),a.id,id.parse(p.student),day,classId]);
   if(!result.rowCount)throw Error('Select a different attendance status');
  }else{
   if(!manager(a)||!register?.submitted)deny();
   const row=(await c.query(`UPDATE bms_corrections x SET reviewer=$1,approved=$2
   FROM bms_marks m WHERE x.id=$3 AND x.approved IS NULL AND x.author<>$1 AND m.class_id=$4 AND m.day=$5
   AND m.day=x.day AND m.student_id=x.student_id AND x.previous=m.status RETURNING x.*`,[a.id,action==='approve',id.parse(p.change),classId,day])).rows[0];
   if(!row)deny();
   if(action==='approve')await c.query('UPDATE bms_marks SET status=$1 WHERE student_id=$2 AND day=$3',[row.requested,row.student_id,day]);
  }
  await c.query('INSERT INTO bms_audit(actor_id,action,target) VALUES($1,$2,$3)',[a.id,'attendance-'+action,[day,classId,p.change||p.student||p.teacherId].join(' ')]);
 });
 
 return reply({ok:true});
 }catch(e){return Response.json({error:e instanceof Error&& !('code' in e)&&!(e instanceof z.ZodError)?e.message:'Check your entries or refresh the register.'},{status:400})}
}
