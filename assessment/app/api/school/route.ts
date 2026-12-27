import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import {actor,origin} from '../../../lib/auth';
import {query,transaction} from '../../../lib/db';
import {hash} from '../../../lib/crypto';
import {manager,type Actor} from '../../../lib/domain';
import {areas,modules,automaticSlots,pesewas} from '../../../lib/school';

const id=z.guid(),label=z.string().trim().min(1).max(180),body=z.string().trim().min(1).max(8000);
const optional=z.string().trim().max(500).default('');
const reply=(data:unknown)=>Response.json(data,{headers:{'Cache-Control':'private, no-store'}});
function deny():never{throw Error('Access denied')}
function areaFor(a:Actor,value:unknown){
 const area=z.enum(modules).parse(value);
 if(!areas(a.role).includes(area))deny();
 return area;
}
const today=()=>new Date().toISOString().slice(0,10);
async function access(a:Actor){
 const admin=a.role==='administrator',finance=admin||a.role==='accountant',family=['student','parent'].includes(a.role);
 const linked=family?(await query(`SELECT id FROM bms_students WHERE ($1='student' AND id=$2)
 OR ($1='parent' AND id IN(SELECT student_id FROM bms_parent_students WHERE parent_id=$2))`,[a.role,a.id])).map(x=>x.id):[];
 const classes=await query(`SELECT id,name FROM bms_classes WHERE NOT archived AND ($1 OR id=ANY($2::uuid[])
 OR id IN(SELECT class_id FROM bms_students WHERE id=ANY($3::uuid[]))
 OR ($4='teacher' AND (id IN(SELECT class_id FROM bms_assignments WHERE teacher_id=$5)
 OR id IN(SELECT class_id FROM bms_form_teachers WHERE teacher_id=$5)))) ORDER BY name`,[finance,a.classIds??[],linked,a.role,a.id]);
 return {admin,finance,family,linked,classes,ids:classes.map(c=>c.id)};
}
export async function GET(req:Request){
 try{
 const a=await actor(),params=new URL(req.url).searchParams,area=areaFor(a,params.get('area'));
 const {admin,finance,family,linked,classes,ids}=await access(a);
 const periods=await query('SELECT * FROM bms_periods ORDER BY active DESC,year DESC,term');
 const period=params.get('period')||periods[0]?.id||null,cls=params.get('class')||classes[0]?.id||null;
 if(cls&&!ids.includes(cls))deny();
 const d:Record<string,unknown>={classes,periods,period,cls,today:today()};
 if(['Fees','Promotion','Report Cards'].includes(area)){
 d.students=await query(`SELECT s.id,u.name,s.index_number,s.class_id,c.name AS class_name FROM bms_students s JOIN bms_users u ON s.id=u.id JOIN bms_classes c ON s.class_id=c.id
 WHERE (s.id=ANY($1::uuid[]) OR ($2 AND s.class_id=ANY($3::uuid[]) AND ($4 OR NOT u.disabled))) ORDER BY u.name`,[linked,!family,ids,area==='Fees']);
 }
 if(area==='Fees'){
 d.rows=await query(`SELECT l.*,u.name,c.name AS cashier,p.year,p.term FROM bms_ledger l LEFT JOIN bms_users u ON u.id=l.student_id JOIN bms_users c ON c.id=l.author JOIN bms_periods p ON p.id=l.period_id WHERE $1 OR l.student_id=ANY($2::uuid[]) ORDER BY l.id DESC`,[finance,linked]);
 if(finance)d.rules=await query('SELECT * FROM bms_fee_rules WHERE period_id=$1',[period]);
 if(admin)d.accounts=await query("SELECT id,login,name,disabled FROM bms_users WHERE role='accountant'");
 }else if(area==='Payroll'||area==='Staff Attendance'){
 if(area==='Payroll'&&finance||area==='Staff Attendance'&&admin)d.staff=await query("SELECT id,name,role FROM bms_users WHERE role IN ('administrator','headteacher','teacher','accountant') AND NOT disabled ORDER BY name");
 if(area==='Payroll')d.rows=await query(`SELECT p.*,u.name FROM bms_pay p JOIN bms_users u ON u.id=p.staff_id WHERE $1 OR (staff_id=$2 AND approved_by IS NOT NULL) ORDER BY month DESC,u.name`,[finance,a.id]);
 else d.rows=await query('SELECT t.*,t.day::text AS date,u.name FROM bms_staff_time t JOIN bms_users u ON t.staff_id=u.id WHERE $1 OR staff_id=$2 ORDER BY t.day DESC,u.name',[admin,a.id]);
 }else if(area==='Inventory'){
 d.items=await query('SELECT i.*,coalesce(sum(s.quantity),0)::int AS balance FROM bms_items i LEFT JOIN bms_stock s ON i.id=s.item GROUP BY i.id ORDER BY i.name');
 d.rows=await query('SELECT s.*,i.name,u.name AS officer FROM bms_stock s JOIN bms_items i ON s.item=i.id JOIN bms_users u ON u.id=s.author ORDER BY posted DESC');
 }else if(area==='Alumni'||area==='Promotion'){
 d.rows=await query(`SELECT p.*,u.name,s.index_number,c.name AS previous,n.name AS next,g.notes,g.contact FROM bms_progressions p
 JOIN bms_users u ON u.id=p.student_id JOIN bms_students s ON s.id=u.id JOIN bms_classes c ON c.id=p.source LEFT JOIN bms_classes n ON n.id=p.destination
 LEFT JOIN bms_alumni g ON g.student_id=u.id WHERE ($1 OR p.destination IS NULL) ORDER BY p.created_at DESC`,[area==='Promotion']);
 }else if(area==='Report Cards'){
 d.rows=await query(`SELECT s.id,d.teacher_remarks,d.headteacher_remarks,d.decision,avg(r.class_score+r.exam_score)::numeric(6,2) AS average,
 count(r.id) AS subjects FROM bms_students s LEFT JOIN bms_report_details d ON d.student_id=s.id AND d.period_id=$1
 LEFT JOIN bms_scores r ON r.student_id=s.id AND r.period_id=$1 AND r.class_id=s.class_id AND r.class_score IS NOT NULL AND r.exam_score IS NOT NULL
 WHERE s.class_id=$2 GROUP BY s.id,d.teacher_remarks,d.headteacher_remarks,d.decision`,[period,cls]);
 d.form=(await query('SELECT 1 FROM bms_form_teachers WHERE teacher_id=$1 AND class_id=$2',[a.id,cls])).length>0;
 }else if(area==='Timetable'){
 d.rows=await query(`SELECT t.*,c.name AS class_name,u.name AS teacher,b.name AS subject FROM bms_schedule t JOIN bms_classes c ON c.id=t.class_id
 JOIN bms_users u ON u.id=t.teacher_id JOIN bms_subjects b ON b.id=t.subject_id WHERE t.period_id=$1 AND t.class_id=ANY($2::uuid[]) ORDER BY weekday,slot`,[period,ids]);
 }else{
 d.rows=await query(`SELECT w.*,w.day::text AS date,u.name AS owner,c.name AS class_name,s.name AS subject FROM bms_work w JOIN bms_users u ON u.id=w.author
 LEFT JOIN bms_classes c ON c.id=w.class_id LEFT JOIN bms_subjects s ON s.id=w.subject_id
 WHERE w.kind=$1 AND NOT w.archived AND (w.class_id IS NULL OR w.class_id=ANY($2::uuid[])) ORDER BY w.day DESC,w.created_at DESC`,[area,ids]);
 if(area==='Calendar')d.holidays=await query('SELECT day::text AS day,reason FROM bms_holidays ORDER BY day');
 if(area==='Homework')d.answers=await query(`SELECT r.*,u.name FROM bms_answers r JOIN bms_users u ON r.student_id=u.id JOIN bms_work w ON w.id=r.work_id
 WHERE NOT w.archived AND w.class_id=ANY($1::uuid[]) AND ($2 OR r.student_id=$3 OR (w.author=$3 AND EXISTS(SELECT 1 FROM bms_assignments b WHERE b.teacher_id=$3 AND b.class_id=w.class_id AND b.subject_id=w.subject_id)))`,[ids,manager(a),a.id]);
 }
 if(['Timetable','Homework'].includes(area)&&!family)d.assignments=await query(`SELECT b.*,s.name AS subject,u.name AS teacher FROM bms_assignments b JOIN bms_users u ON u.id=b.teacher_id JOIN bms_subjects s ON s.id=b.subject_id WHERE b.class_id=$1 AND NOT u.disabled AND ($2 OR b.teacher_id=$3) ORDER BY s.name`,[cls,manager(a),a.id]);
 return reply(d);
 }catch{return Response.json({error:'Unable to open this section. Check your access.'},{status:403})}
}
export async function POST(req:Request){
 try{
 origin(req);const a=await actor(),p=await req.json(),area=areaFor(a,p.area);
 const {admin,finance,ids}=await access(a);
 const cls=p.cls?id.parse(p.cls):null,period=p.period?id.parse(p.period):null;
 if(cls&&!ids.includes(cls))deny();
 const action=label.parse(p.action),key=id.parse(p.key);
 await transaction(async c=>{
 const sql=async(q:string,args:unknown[]=[])=> (await c.query(q,args)).rows;
 async function must(q:string,args:unknown[]){const [row]=await sql(q,args);if(!row)throw Error('Record unavailable or already changed. Refresh and try again.');return row}
 await sql('SELECT pg_advisory_xact_lock(76311234)');
 if(area==='Fees'&&finance){
 if(action==='account'&&admin){
 const digest=await hash(z.string().parse(p.password));
 await sql("INSERT INTO bms_users(id,name,login,role,password_hash) VALUES($1,$2,$3,'accountant',$4)",[key,label.parse(p.name),label.parse(p.login).toLowerCase(),digest]);
 }else if(action==='disable'&&admin)await must("UPDATE bms_users SET disabled=true,version=version+1 WHERE id=$1 AND role='accountant' RETURNING id",[id.parse(p.id)]);
 else if(action==='reset'&&admin)await must("UPDATE bms_users SET password_hash=$2,must_change=true,disabled=false,locked_until=NULL,failures=0,version=version+1 WHERE id=$1 AND role='accountant' RETURNING id",[id.parse(p.id),await hash(z.string().parse(p.password))]);
 else if(action==='void'&&admin)await must('UPDATE bms_ledger SET void_reason=$1 WHERE id=$2 AND void_reason IS NULL RETURNING id',[label.parse(p.reason),z.string().regex(/^\d+$/).parse(p.id)]);
 else if(action==='rule'){
 if(!cls||!period)deny();
 await sql('INSERT INTO bms_fee_rules VALUES($1,$2,$3,$4,$5)',[key,cls,period,label.parse(p.label),pesewas(p.amount)]);
 }else if(action==='apply'){
 const rule=await must('SELECT * FROM bms_fee_rules WHERE id=$1 AND class_id=$2 AND period_id=$3',[id.parse(p.id),cls,period]);
 await must(`INSERT INTO bms_ledger(request,student_id,period_id,kind,amount,label,author)
 SELECT $1,s.id,$2,'charge',$3,$4,$5 FROM bms_students s JOIN bms_users u ON s.id=u.id WHERE s.class_id=$6 AND NOT u.disabled ON CONFLICT DO NOTHING RETURNING id`,[rule.id,period,rule.amount,rule.label,a.id,cls]);
 }else if(action==='entry'){
 const kind=z.enum(['payment','charge','discount','expense']).parse(p.kind);
 const student=kind==='expense'?null:id.parse(p.student);
 if(student)await must('SELECT id FROM bms_students WHERE id=$1 AND class_id=$2',[student,cls]);
 await sql('INSERT INTO bms_ledger(request,student_id,period_id,kind,amount,label,method,author) VALUES($1,$2,$3,$4,$5,$6,$7,$8)',[key,student,period,kind,pesewas(p.amount),label.parse(p.label),kind==='payment'||kind==='expense'?label.parse(p.method):null,a.id]);
 }else deny();
 }else if(area==='Payroll'&&finance){
 if(action==='payroll'){
 const staff=id.parse(p.staff),month=z.string().regex(/^20\d\d-(0[1-9]|1[0-2])$/).parse(p.month);
 await must("SELECT id FROM bms_users WHERE id=$1 AND role IN ('teacher','administrator','headteacher','accountant') AND NOT disabled",[staff]);
 await must(`INSERT INTO bms_pay(id,staff_id,month,basic,extra,deductions,notes,author) VALUES($1,$2,$3,$4,$5,$6,$7,$8)
 ON CONFLICT(staff_id,month) DO UPDATE SET basic=$4,extra=$5,deductions=$6,notes=$7,author=$8 WHERE bms_pay.approved_by IS NULL RETURNING id`,
 [key,staff,month,pesewas(p.basic),pesewas(p.extra,true),pesewas(p.deductions,true),optional.parse(p.notes),a.id]);
 }else if(action==='approve'&&admin)await must('UPDATE bms_pay SET approved_by=$1 WHERE id=$2 AND approved_by IS NULL AND basic=$3 AND extra=$4 AND deductions=$5 RETURNING id',[a.id,id.parse(p.id),p.basic,p.extra,p.deductions]);
 else if(action==='paid')await must('UPDATE bms_pay SET paid_at=now(),reference=$1 WHERE id=$2 AND approved_by IS NOT NULL AND paid_at IS NULL RETURNING id',[label.parse(p.reference),id.parse(p.id)]);
 else deny();
 }else if(area==='Inventory'&&admin){
 if(action==='item')await sql('INSERT INTO bms_items VALUES($1,$2,$3,$4)',[key,label.parse(p.name),label.parse(p.location),z.coerce.number().int().min(0).parse(p.minimum)]);
 else if(action==='stock'){
 const qty=z.coerce.number().int().min(-1000000).max(1000000).parse(p.quantity),item=id.parse(p.item);
 const [balance]=await sql('SELECT coalesce(sum(quantity),0) AS n FROM bms_stock WHERE item=$1',[item]);
 if(!qty||Number(balance.n)+qty<0)throw Error('Check the quantity and available stock');
 await sql('INSERT INTO bms_stock(id,item,quantity,reason,author) VALUES($1,$2,$3,$4,$5)',[key,item,qty,label.parse(p.reason),a.id]);
 }else deny();
 }else if(area==='Promotion'&&admin&&action==='promote'){
 const current=await must('SELECT * FROM bms_periods WHERE id=$1 AND active FOR SHARE',[period]);
 if(!cls||p.confirm!=='PROMOTE')deny();
 if(current.term!=='Term 3'&&p.early!==true)throw Error('Confirm early progression outside Term 3.');
 const destination=p.to==='Graduated'?null:id.parse(p.to);
 if(destination&&!ids.includes(destination))deny();
 const source=await must('SELECT name FROM bms_classes WHERE id=$1',[cls]);
 if(!destination&&!/^Basic 9\b/i.test(source.name))throw Error('Graduation is available for Basic 9 only');
 const students=z.array(id).min(1).max(500).parse(p.students);
 for(const student of students){
 await must('SELECT s.id FROM bms_students s JOIN bms_users u ON u.id=s.id WHERE s.id=$1 AND s.class_id=$2 AND NOT u.disabled FOR UPDATE',[student,cls]);
 await sql('INSERT INTO bms_progressions(student_id,year,source,destination,author) VALUES($1,$2,$3,$4,$5)',[student,current.year,cls,destination,a.id]);
 await sql('INSERT INTO bms_enrolments(student_id,period_id,class_id) VALUES($1,$2,$3) ON CONFLICT DO NOTHING',[student,period,cls]);
 if(destination)await sql('UPDATE bms_students SET class_id=$1 WHERE id=$2',[destination,student]);
 else{
 await sql('INSERT INTO bms_alumni(student_id,year) VALUES($1,$2)',[student,current.year]);
 await sql('UPDATE bms_users SET disabled=true,version=version+1 WHERE id=$1',[student]);
 }
 await sql('INSERT INTO bms_report_details(student_id,period_id,decision) VALUES($1,$2,$3) ON CONFLICT(student_id,period_id) DO UPDATE SET decision=$3',[student,period,!destination?'Graduated':destination===cls?'Retained':'Promoted']);
 }
 }else if(area==='Alumni'&&admin&&action==='update'){
 await must('UPDATE bms_alumni SET contact=$1,notes=$2 WHERE student_id=$3 RETURNING student_id',[optional.parse(p.contact),optional.parse(p.notes),id.parse(p.student)]);
 }else if(area==='Staff Attendance'){
 if(action==='in')await sql('INSERT INTO bms_staff_time(staff_id) VALUES($1)',[a.id]);
 else if(action==='out')await must('UPDATE bms_staff_time SET departure=now() WHERE staff_id=$1 AND day=$2 AND departure IS NULL RETURNING day',[a.id,today()]);
 else deny();
 }else if(area==='Report Cards'){
 const student=id.parse(p.student);
 if(!cls||!period||action!=='remark')deny();
 await must('SELECT id FROM bms_students WHERE id=$1 AND class_id=$2',[student,cls]);
 if(!manager(a))await must('SELECT class_id FROM bms_form_teachers WHERE teacher_id=$1 AND class_id=$2',[a.id,cls]);
 const col=manager(a)&&p.field!=='teacher'?'headteacher_remarks':'teacher_remarks';
 if(col==='teacher_remarks'&&a.role==='headteacher')deny();
 await sql(`INSERT INTO bms_report_details(student_id,period_id,${col}) VALUES($1,$2,$3) ON CONFLICT(student_id,period_id) DO UPDATE SET ${col}=$3`,[student,period,optional.parse(p.notes)]);
 }else if(area==='Timetable'&&manager(a)){
 if(!period||!cls)deny();
 const assignments=await sql('SELECT b.*,s.frequency FROM bms_assignments b JOIN bms_subjects s ON s.id=b.subject_id JOIN bms_users u ON u.id=b.teacher_id WHERE b.class_id=$1 AND NOT u.disabled AND NOT s.archived',[cls]);
 if(action==='remove')await must('DELETE FROM bms_schedule WHERE id=$1 AND class_id=$2 AND period_id=$3 RETURNING id',[id.parse(p.id),cls,period]);
 else{
 let rows;
 if(action==='generate'){
 if(!assignments.length)throw Error('Assign teachers and subjects first');
 const busy=await sql('SELECT teacher_id,weekday,slot FROM bms_schedule WHERE period_id=$1 AND class_id<>$2',[period,cls]);
 rows=automaticSlots(assignments,busy,z.coerce.number().int().min(1).max(12).parse(p.slots));
 await sql('DELETE FROM bms_schedule WHERE class_id=$1 AND period_id=$2',[cls,period]);
 }else if(action==='slot'){
 const assigned=assignments.find(r=>r.id===p.assignment);
 if(!assigned)deny();
 rows=[{...assigned,weekday:z.coerce.number().int().min(1).max(5).parse(p.weekday),slot:z.coerce.number().int().min(1).max(12).parse(p.slot)}];
 }else deny();
 for(const r of rows)await sql('INSERT INTO bms_schedule VALUES($1,$2,$3,$4,$5,$6,$7)',[randomUUID(),period,cls,r.subject_id,r.teacher_id,r.weekday,r.slot]);
 }
 }else if(area==='Homework'||area==='Calendar'||area==='Digital Library'){
 if(action==='create'){
 const global=admin&&p.scope==='Whole school'&&area!=='Homework';
 if(!global&&!cls)deny();
 let subject=null;
 if(area==='Homework'){
 if(!manager(a)&&a.role!=='teacher')deny();
 subject=(await must('SELECT subject_id FROM bms_assignments WHERE id=$1 AND class_id=$2 AND ($3 OR teacher_id=$4)',[id.parse(p.assignment),cls,manager(a),a.id])).subject_id;
 }else if(!manager(a))deny();
 const url=p.url?z.url({protocol:/^https$/}).max(1500).parse(p.url):null;
 const day=area==='Digital Library'?null:z.iso.date().parse(p.day);
 await sql('INSERT INTO bms_work(id,kind,class_id,subject_id,author,title,body,url,day) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',[key,area,global?null:cls,subject,a.id,label.parse(p.title),body.parse(p.body),url,day]);
 }else{
 const work=await must('SELECT * FROM bms_work WHERE id=$1 AND kind=$2 AND NOT archived FOR UPDATE',[id.parse(p.id),area]);
 if(work.class_id&&!ids.includes(work.class_id))deny();
 if(!work.class_id&&!admin)deny();
 if(a.role==='teacher')await must('SELECT id FROM bms_assignments WHERE teacher_id=$1 AND class_id=$2 AND subject_id=$3',[a.id,work.class_id,work.subject_id]);
 if(action==='archive'&&(manager(a)||a.id===work.author))await sql('UPDATE bms_work SET archived=true WHERE id=$1',[work.id]);
 else if(area==='Homework'&&action==='answer'&&a.role==='student'){
 await must(`INSERT INTO bms_answers(work_id,student_id,answer) VALUES($1,$2,$3)
 ON CONFLICT(work_id,student_id) DO UPDATE SET answer=$3,submitted=now() WHERE bms_answers.score IS NULL RETURNING student_id`,[work.id,a.id,body.parse(p.answer)]);
 }else if(area==='Homework'&&action==='grade'&&(manager(a)||work.author===a.id)){
 await must('UPDATE bms_answers SET score=$1,feedback=$2 WHERE work_id=$3 AND student_id=$4 RETURNING student_id',[z.coerce.number().min(0).max(100).parse(p.score),optional.parse(p.feedback),work.id,id.parse(p.student)]);
 }else deny();
 }
 }else deny();
 await sql('INSERT INTO bms_audit(actor_id,action,target) VALUES($1,$2,$3)',[a.id,area+' '+action,String(p.id??p.student??key)]);
 });
 return reply({ok:true});
 }catch(e:any){return Response.json({error:e?.code==='23505'?'Already recorded or conflicting entry. Check existing records.':e instanceof z.ZodError||e?.code?'Check dates, amounts and required fields.':e.message||'Unable to save'},{status:400})}
}
