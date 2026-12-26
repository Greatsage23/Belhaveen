import {randomUUID} from 'node:crypto';
import {z} from 'zod';
import type {Actor} from './domain';
import {hash} from './crypto';
import {transaction,query} from './db';
import {requireClass} from './department';

export async function manageHead(a:Actor,body:unknown){
 if(a.role!=='administrator')throw Error('Administrator access required');
 const p=z.object({id:z.uuid().optional(),name:z.string().trim().min(1).max(150),
 login:z.string().trim().toLowerCase().min(1).max(100),department:z.enum(['jhs','primary']),
 classes:z.array(z.uuid()).min(1).nullable(),disabled:z.boolean(),password:z.string().optional()}).parse(body);
 const digest=p.password?await hash(p.password):null;
 const id=p.id??randomUUID();
 await transaction(async c=>{
  if(p.classes){
   const result=await c.query('SELECT id FROM bms_classes WHERE department=$1 AND NOT archived AND id=ANY($2::uuid[])',[p.department,p.classes]);
   if(result.rowCount!==p.classes.length)throw Error('Choose classes within this department');
  }
  if(p.id){
   const old=(await c.query("SELECT department,disabled FROM bms_users WHERE role='headteacher' AND id=$1 FOR UPDATE",[id])).rows[0];
   if(!old)throw Error('Headteacher not found');
   if(!p.disabled && (old.disabled||!old.department) && !digest)throw Error('Set a fresh temporary password to activate');
   await c.query(`UPDATE bms_users SET name=$2,login=$3,department=$4,head_classes=$5,disabled=$6,
    password_hash=coalesce($7,password_hash),must_change=must_change OR $7 IS NOT NULL,
    version=version+1,failures=0,locked_until=NULL WHERE id=$1`,[id,p.name,p.login,p.department,p.classes,p.disabled,digest]);
   await c.query('UPDATE bms_sessions SET revoked=true WHERE user_id=$1',[id]);
  }else{
   if(!digest)throw Error('Choose a temporary password');
   await c.query("INSERT INTO bms_users(id,name,login,department,head_classes,disabled,password_hash,role,must_change) VALUES($1,$2,$3,$4,$5,$6,$7,'headteacher',true)",[id,p.name,p.login,p.department,p.classes,p.disabled,digest]);
  }
  await c.query('INSERT INTO bms_audit(actor_id,action,target) VALUES($1,$2,$3)',[a.id,p.disabled?'disable-headteacher':digest?'issue-headteacher-password':'edit-headteacher',id]);
 });
}

export async function checkHeadAction(a:Actor,p:Record<string,unknown>,action:string){
 if(a.role!=='headteacher')return;
 const check=(id:unknown)=>requireClass(a,id);
 switch(action){
  case 'user':
   if(p.role==='teacher')return;
   if(p.role!=='student')throw Error('Access denied');
   return check(p.classId);
  case 'import-students':
   for(const row of z.array(z.object({classId:z.uuid()})).max(500).parse(p.rows))check(row.classId);
   return;
  case 'edit-student':
   check(p.classId);
   return check((await query('SELECT class_id FROM bms_students WHERE id=$1',[p.id]))[0]?.class_id);
  case 'assignment':
   check(p.classId);
   if(!(await query(`SELECT 1 FROM bms_users u WHERE id=$1 AND (department=$2 OR EXISTS
     (SELECT 1 FROM bms_assignments WHERE teacher_id=u.id AND class_id=ANY($3::uuid[])))`,[p.teacherId,a.department,a.classIds])).length)throw Error('Choose a department teacher');
   return;
  case 'remove-assignment':
   return check((await query('SELECT class_id FROM bms_assignments WHERE id=$1',[p.id]))[0]?.class_id);
  case 'document':
   check(p.classId);
   if(!p.id)return;
   return check((await query('SELECT class_id FROM bms_documents WHERE id=$1',[p.id]))[0]?.class_id);
  case 'review':case 'delete-document':
   return check((await query('SELECT class_id FROM bms_documents WHERE id=$1',[p.id]))[0]?.class_id);
  case 'scores':throw Error('Headteachers can only review saved assessments');
  case 'publish':case 'save-paper':return check(p.classId);
  case 'generate-paper':return;
  default:throw Error('School-wide settings and account security require the administrator');
 }
}
