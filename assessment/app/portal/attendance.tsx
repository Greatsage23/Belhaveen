'use client';
import {useEffect,useState,useRef} from 'react';
import {statuses,summary,schoolDay} from '../../lib/attendance';
import './attendance.css';

type Row=Record<string,any>;
function Totals({rows}:{rows:Row[]}){
 const s=summary(rows as {status:string}[]);
 return <div className="att-totals">{Object.entries({'Attendance':s.rate,'Present incl. late':s.present,'Absent':s.absent,'Late':s.late,'Excused':s.excused,'Sick':s.sick}).map(([label,n])=><div key={label}>{label}<strong>{n}</strong></div>)}</div>
}
function Calendar({rows}:{rows:Row[]}){
 const months=[...new Set(rows.map(r=>r.day.slice(0,7)))];
 return <>{months.map(month=>{
  const start=new Date(month+'-01T00:00:00Z');
  const count=new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1,0)).getUTCDate();
  return <div key={month}><h3>{start.toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'})}</h3>
  <div className="att-calendar">{['Mo','Tu','We','Th','Fr','Sa','Su'].map(v=><b key={v}>{v}</b>)}
  {Array.from({length:count},(_,i)=>{
   const status=rows.find(r=>r.day===month+'-'+String(i+1).padStart(2,'0'))?.status;
   return <span style={i===0?{gridColumnStart:(start.getUTCDay()+6)%7+1}:undefined} key={i} data-mark={status} title={status}>{i+1}<small>{status?.slice(0,1)}</small></span>
  })}</div></div>})}</>
}

export default function Attendance({role,onDirty}:{role:string;onDirty?:(value:boolean)=>void}){
 const [d,set]=useState<Row>(),[marks,mark]=useState<Record<string,string>>({}),[msg,message]=useState(''),[busy,wait]=useState(false),[dirty,edit]=useState(false);
 const [filter,select]=useState({day:'',class:'',period:''}),[range,rangeSet]=useState('Term'),[all,showAll]=useState(false);
 const manager=role==='administrator'||role==='headteacher',admin=role==='administrator',teacher=role==='teacher';
 const serial=useRef(0);
 const [draft,preview]=useState<Row|null>(null);
 const dialog=useRef<HTMLDialogElement>(null);
 useEffect(()=>{if(draft)dialog.current?.showModal()},[draft]);
 async function load(){
  const n=++serial.current;
  try{
   const r=await fetch('/api/attendance?'+new URLSearchParams(filter),{cache:'no-store'});
   const data=await r.json();if(n!==serial.current)return;
   if(!r.ok)throw Error(data.error);
   set(data);mark(Object.fromEntries((data.students??[]).filter((s:Row)=>s.status).map((s:Row)=>[s.id,s.status])));
  }catch(e){message((e as Error).message)}
 }
 useEffect(()=>{onDirty?.(dirty);return()=>onDirty?.(false)},[dirty,onDirty]);
 useEffect(()=>{load();const timer=manager?setInterval(load,30000):undefined;return()=>{serial.current++;clearInterval(timer)}},[filter]);
 useEffect(()=>{const warn=(e:BeforeUnloadEvent)=>{if(dirty)e.preventDefault()};window.addEventListener('beforeunload',warn);return()=>window.removeEventListener('beforeunload',warn)},[dirty]);
 if(!d)return <section className="panel">{msg||'Loading attendance…'}<button onClick={load}>Refresh</button></section>;
 const day=d.day,selected=d.selected,classes:Row[]=d.classes??[],students:Row[]=d.students??[],history:Row[]=d.history;
 const current=classes.find(c=>c.id===selected);
 const period=d.periods.find((p:Row)=>p.id===d.period);
 const change=(key:string,value:string)=>{
  if(dirty&&!confirm('Discard unsaved attendance?'))return;
  select({day,class:selected??'',period:d.period??'',[key]:value});set(undefined);edit(false);message('');
 };
 async function post(action:string,fields:Row={}){
  if(busy||!d)return;wait(true);message('');
  try{
   const r=await fetch('/api/attendance',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,classId:selected,day,period:d.period,...fields})});
   const result=await r.json();if(!r.ok)throw Error(result.error);
   if(action==='preview'){preview(result);return}
   edit(false);message(action==='submit'?'Attendance submitted and locked.':'Saved successfully.');await load();
  }catch(e){message((e as Error).message)}finally{wait(false)}
 }
 const term=<label>Academic term<select value={d.period??''} onChange={e=>change('period',e.target.value)}>{d.periods.map((p:Row)=><option key={p.id} value={p.id}>{p.year} · {p.term}</option>)}</select></label>;
 if(!teacher&&!manager)return <section className="panel att"><h2>Attendance</h2>{term}<p>Submitted mornings only. Late arrivals count as present.</p>
 {!history.length&&<p>No attendance recorded this term.</p>}
 {[...new Set(history.map(r=>r.student_id))].map(id=>{const rows=history.filter(r=>r.student_id===id);return <article key={id}><h3>{rows[0].name}</h3><Totals rows={rows}/><p>{statuses.map(s=>s[0]+' = '+s).join(' · ')}</p><Calendar rows={rows}/></article>})}</section>
 if(!current)return <section className="panel"><h2>Morning attendance</h2><p>No class assigned. Ask the administrator to assign a form teacher in Attendance Management.</p></section>
 const reg=d.registers.find((r:Row)=>r.class_id===selected),locked=reg?.submitted;
 const holiday=d.holidays.find((r:Row)=>r.day===day);
 const open=schoolDay(day)&&!holiday;
 const canMark=teacher&&!locked&&day===d.today&&period?.active&&open&&!busy;
 const monday=new Date(day+'T00:00:00Z');monday.setUTCDate(monday.getUTCDate()-(monday.getUTCDay()+6)%7);
 const rows=history.filter(r=>(all||r.class_id===selected)&&(range==='Term'||(range==='Month'?r.day.slice(0,7)===day.slice(0,7):range==='Week'?r.day>=monday.toISOString().slice(0,10)&&Date.parse(r.day)<monday.getTime()+604800000:r.day===day)));
 const exportData=async()=>{
  const x=await import('xlsx'),book=x.utils.book_new();
  const sheet=x.utils.json_to_sheet(rows.map(r=>({Date:r.day,Class:r.class_name,Student:r.name,Attendance:r.status})));
  x.utils.book_append_sheet(book,sheet,'Attendance');x.writeFile(book,'Attendance-'+day+'.xlsx');
 };
 const corrections=d.corrections.filter((x:Row)=>x.day===day&&students.some(s=>s.id===x.student_id));
 return <div className="att">
 <dialog ref={dialog} className="att-preview" aria-labelledby="wa-title" onClose={()=>preview(null)}>
 {draft&&<><h2 id="wa-title">WhatsApp preview</h2><p>Guardian · {draft.recipient}</p>
 <p style={{whiteSpace:'pre-line',background:'#e4f6ea',padding:16,borderRadius:12}}>{draft.message}</p>
 <p>Check the recipient and message. Press Send in WhatsApp to deliver it.</p>
 <div className="actions"><button className="secondary" onClick={()=>dialog.current?.close()}>Cancel</button>
 <a href={draft.url} className="button att-wa" target="_blank" rel="noopener noreferrer" onClick={()=>dialog.current?.close()}>Open WhatsApp ↗</a></div></>}
 </dialog>
 <section className="panel no-print"><h2>{manager?'Attendance management':'Morning register'}</h2>
 <fieldset disabled={busy} className="att-controls">{term}
 <label>School day<input type="date" value={day} onChange={e=>{if(e.target.value)change('day',e.target.value)}}/></label>
 <label>Form class<select value={selected} onChange={e=>change('class',e.target.value)}>{classes.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
 </fieldset>
 {msg&&<p className="notice" role="status">{msg}</p>}
 {manager&&<><h3>Morning submissions · {d.registers.filter((r:Row)=>r.submitted).length} of {classes.length}</h3>
 <div className="att-classes">{classes.map(c=>{const reg=d.registers.find((r:Row)=>r.class_id===c.id);return <button key={c.id} className={selected===c.id?'':'secondary'} onClick={()=>change('class',c.id)}>{c.name} · {!open?'Closed':reg?.submitted?'Submitted':reg?'Draft':c.teacher?'Pending':'Unassigned'}</button>})}</div><small>Updates every 30 seconds. Select a class to review its register.</small>
 {d.corrections.filter((x:Row)=>x.approved===null).map((x:Row)=><p key={x.id}>Pending correction · {x.class_name} · {x.day} · {x.name} <button onClick={()=>select({...filter,class:classes.find(c=>c.name===x.class_name)!.id,day:x.day})}>Review</button></p>)}</>}
 {admin&&<><h3>Class setup</h3><form key={selected+current.teacher_id} className="att-controls" onSubmit={e=>{e.preventDefault();post('assign',{teacherId:new FormData(e.currentTarget).get('teacher')})}}>
 <label>Form teacher for {current.name}<select name="teacher" defaultValue={current.teacher_id??''}><option value="">Unassigned</option>{d.teachers.map((t:Row)=><option key={t.id} value={t.id}>{t.name}</option>)}</select></label>
 <button disabled={busy}>Save assignment</button>
 <button disabled={busy} className="secondary" type="button" onClick={()=>{if(holiday)post('restore');else{const reason=prompt('School-wide holiday on '+day+' — reason');if(reason)post('holiday',{reason})}}}>{holiday?'Remove holiday':'Mark school holiday'}</button></form>
 <p>WhatsApp alerts are manual. Use Guardian WhatsApp below to confirm each parent’s number and permission. SMS is off.</p></>}
 </section>
 <section className="panel no-print"><h2>{current.name} · {day}</h2><p>{current.teacher||'No form teacher'} · {locked?'Submitted and locked':!open?holiday?.reason||'Weekend':day!==d.today?'Only today’s register can be marked':!period?.active?'Select the active term to mark':dirty?'Unsaved changes':reg?'Draft':'Not submitted'}</p>
 {teacher&&locked&&<p>Choose Notify parent for absent or late students. Review each message before sending it in WhatsApp.</p>}
 {canMark&&<button className="secondary" onClick={()=>{if(!Object.keys(marks).length||confirm('Replace all marks with Present?')){mark(Object.fromEntries(students.map(s=>[s.id,'Present'])));edit(true)}}}>Mark all present</button>}
 <div className="table-scroll"><table><thead><tr><th>Student</th><th>Morning</th><th>Actions</th></tr></thead><tbody>{students.map(s=><tr key={s.id}>
 <td>{s.name}<br/><small>{s.index_number}</small></td><td>{canMark?<select data-mark={marks[s.id]} aria-label={'Attendance for '+s.name} value={marks[s.id]??''} onChange={e=>{mark({...marks,[s.id]:e.target.value});edit(true)}}><option value="" disabled>Mark attendance</option>{statuses.map(v=><option key={v}>{v}</option>)}</select>:<span data-mark={marks[s.id]}>{marks[s.id]||'Unmarked'}</span>}</td>
 <td>{admin&&<button className="secondary" disabled={busy} onClick={()=>{
  const phone=prompt('Verified guardian WhatsApp number. Clear the number to withdraw permission.',s.phone??'');
  if(phone===null)return;
  if(confirm(phone?'Confirm the guardian of '+s.name+' agreed to attendance WhatsApp messages at '+phone+'?':'Remove WhatsApp permission for '+s.name+'?'))post('whatsapp-contact',{phone,student:s.id,consent:true});
 }}>Guardian WhatsApp {s.phone?'✓':''}</button>}
 {(teacher||admin)&&locked&&['Late','Absent'].includes(s.status)&&(s.can_notify?
 <button className="att-wa" disabled={busy} onClick={()=>post('preview',{student:s.id,status:s.status})}>Notify parent</button>:<small>WhatsApp contact not confirmed</small>)}
 {teacher&&locked&&<form onSubmit={e=>{e.preventDefault();const f=new FormData(e.currentTarget);post('request',{student:s.id,status:f.get('status'),reason:f.get('reason')})}}><details><summary>Request correction</summary><select name="status">{statuses.filter(v=>v!==s.status).map(v=><option key={v}>{v}</option>)}</select><input name="reason" placeholder="Reason" required minLength={2}/><button disabled={busy}>Send request</button></details></form>}</td></tr>)}</tbody></table></div>
 {!students.length&&<p>No students in this register.</p>}
 {canMark&&students.length>0&&<div className="actions"><button className="secondary" onClick={()=>post('save',{marks,revision:reg?.revision??0})}>Save progress</button>
 <button disabled={students.some(s=>!marks[s.id])} onClick={()=>{if(confirm('Submit and lock attendance? You can notify parents manually afterwards.'))post('submit',{marks,revision:reg?.revision??0})}}>Submit attendance</button><span>{Object.keys(marks).length} / {students.length} marked</span></div>}
 {corrections.map((x:Row)=><div key={x.id}><p>{x.name} · {x.previous} → {x.requested} · {x.reason} · {x.approved===null?'Pending':x.approved?'Approved':'Rejected'}</p>{manager&&x.approved===null&&<div className="actions">{['approve','reject'].map(action=><button disabled={busy} key={action} onClick={()=>post(action,{change:x.id})}>{action}</button>)}</div>}</div>)}
 </section>
 <section className="panel att-report"><h2>Attendance report · {all?'All assigned classes':current.name}</h2>
 <p>{period?.year} · {period?.term} · {range} {range==='Term'?'':day} · Submitted records only</p>
 <div className="actions no-print"><select aria-label="Report range" value={range} onChange={e=>rangeSet(e.target.value)}>{['Day','Week','Month','Term'].map(r=><option key={r}>{r}</option>)}</select>
 <button className="secondary" onClick={()=>showAll(!all)}>{all?'Selected class':'All assigned classes'}</button>
 <button disabled={!rows.length} onClick={exportData}>Excel</button><button disabled={!rows.length} onClick={()=>window.print()}>Print / Save PDF</button></div>
 <Totals rows={rows}/>
 <h3>Repeated absence · 3 or more days</h3>
 {[...new Set(rows.filter(r=>r.status==='Absent').map(r=>r.student_id))].map(id=>{const abs=rows.filter(r=>r.student_id===id&&r.status==='Absent');return abs.length>=3?<p key={id}>{abs[0].name} · {abs.length} days</p>:null})}
 <div className="table-scroll"><table><thead><tr><th>Date</th><th>Class</th><th>Student</th><th>Status</th></tr></thead><tbody>{rows.map(r=><tr key={r.day+r.student_id}><td>{r.day}</td><td>{r.class_name}</td><td>{r.name}</td><td><span data-mark={r.status}>{r.status}</span></td></tr>)}</tbody></table></div>
 </section></div>
}
