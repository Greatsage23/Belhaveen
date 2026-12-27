import {query} from './db';

export function smsActive(){
 return process.env.ATTENDANCE_SMS_ENABLED==='true'&&Boolean(process.env.ARKESEL_API_KEY)&&
 /^[a-zA-Z0-9 ]{1,11}$/.test(process.env.ARKESEL_SENDER_ID??'');
}
export async function sendAbsences(classId:string,day:string){
 if(!smsActive())return;
 const rows=await query(`WITH claimed AS (
 INSERT INTO bms_attendance_sms(student_id,day,state)
 SELECT m.student_id,m.day,'Pending' FROM bms_marks m JOIN bms_sms_contacts g USING(student_id)
 JOIN bms_registers r USING(class_id,day) WHERE r.submitted AND m.status='Absent' AND m.class_id=$1 AND m.day=$2
 ON CONFLICT DO NOTHING RETURNING student_id)
 SELECT c.student_id,g.phone,u.name FROM claimed c JOIN bms_sms_contacts g USING(student_id)
 JOIN bms_users u ON u.id=c.student_id`,[classId,day]);
 for(let i=0;i<rows.length;i+=6)await Promise.all(rows.slice(i,i+6).map(async row=>{
  const first=String(row.name).split(' ')[0].replace(/[^A-Za-z-]/g,'').slice(0,25)||'Your child';
  let state='Check provider';
  try{
   const response=await fetch('https://sms.arkesel.com/api/v2/sms/send',{method:'POST',
    signal:AbortSignal.timeout(8000),headers:{'Content-Type':'application/json','api-key':process.env.ARKESEL_API_KEY!},
    body:JSON.stringify({sender:process.env.ARKESEL_SENDER_ID,recipients:[row.phone],
     message:first+' was marked absent on '+day+' at Belhaven Montessori School. Please contact the school office if this is incorrect.'})});
   const result=await response.json();
   if(response.ok&&result.status==='success')state='Accepted';
  }catch{}
  await query('UPDATE bms_attendance_sms SET state=$1 WHERE student_id=$2 AND day=$3',[state,row.student_id,day]);
 }));
}
