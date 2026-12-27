'use client';
import {useEffect,useState,useRef,type FormEvent,type ReactNode} from 'react';
import {type Area,areas,nextClass} from '../../lib/school';
import './school.css';
type Row=Record<string,any>;
const money=(v:number|string)=>'GHS '+(Number(v)/100).toLocaleString('en-GH',{minimumFractionDigits:2,maximumFractionDigits:2});
const date=(s:string)=>new Date(s).toLocaleString('en-GB',{timeZone:'Africa/Accra'});
const days=['Monday','Tuesday','Wednesday','Thursday','Friday'];
const field=(name:string,title:string,type='text',value:any='',required=true)=><label>{title}<input name={name} required={required} type={type} defaultValue={value} min={type==='number'?0:undefined} maxLength={type==='password'?128:180} minLength={type==='password'?12:undefined} autoComplete={type==='password'?'new-password':undefined} step={type==='number'?'0.01':undefined}/></label>;
const pick=(name:string,title:string,options:Row[],value?:string)=><label>{title}<select name={name} required defaultValue={value??''}><option value="">Choose…</option>{options.map(x=><option key={x.id} value={x.id}>{x.name}</option>)}</select></label>;
const opts=(names:string[])=>names.map(name=>({id:name,name}));
function Table({headers,rows}:{headers:string[];rows:ReactNode[][]}){
 return rows.length?<div className="table-scroll"><table><thead><tr>{headers.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map((r,i)=><tr key={i}>{r.map((v,j)=><td key={j}>{v}</td>)}</tr>)}</tbody></table></div>:<p className="svc-empty">No records for this selection.</p>
}
function Stats({values}:{values:Record<string,ReactNode>}){
 return <div className="svc-stats">{Object.entries(values).map(([k,v])=><div key={k}>{k}<strong>{v}</strong></div>)}</div>
}
function slip(title:string,lines:string[]){
 const w=window.open('','_blank');if(!w)return alert('Allow pop-ups to print this document.');
 w.document.title=title;
 for(const text of ['Belhaveen Montessori School',title,...lines]){
 const el=w.document.createElement(text===title?'h2':'p');el.textContent=text;el.style.fontFamily='Arial';w.document.body.append(el)}
 w.print();
}
export default function School({area,role,uid,family=false}:{area:Area;role:string;uid:string;family?:boolean}){
 const [tab,setTab]=useState(area);
 const [filter,select]=useState({period:'',class:''}),[d,set]=useState<Row>(),[busy,wait]=useState(false),[msg,message]=useState(''),[bad,error]=useState(false);
 const [student,focus]=useState(''),[search,find]=useState(''),[month,monthSet]=useState(new Date().toISOString().slice(0,7));
 const [chosen,check]=useState<string[]>([]),[personal,mine]=useState(role==='teacher'),[selectedDay,onDay]=useState('');
 const seq=useRef(0),top=useRef<HTMLDivElement>(null),pending=useRef(false);
 const admin=role==='administrator',finance=admin||role==='accountant',manager=admin||role==='headteacher';
 async function load(){
  const n=++seq.current;
  try{
   const r=await fetch('/api/school?'+new URLSearchParams({...filter,area:tab}),{cache:'no-store'});
   const result=await r.json();if(n!==seq.current)return;
   if(!r.ok)throw Error(result.error);
   set(result);
  }catch(e){message((e as Error).message);error(true)}
 }
 useEffect(()=>{set(undefined);message('');check([]);focus('');load();return()=>{seq.current++}},[filter,tab]);
 async function send(action:string,values:Row={},form?:HTMLFormElement){
  if(!d||pending.current)return;
  pending.current=true;wait(true);error(false);message('');
  try{
   const key=form?.dataset.key||crypto.randomUUID();if(form)form.dataset.key=key;
   const response=await fetch('/api/school',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...values,area:tab,period:d.period,cls:d.cls,action,key})});
   const result=await response.json();if(!response.ok)throw Error(result.error);
   if(form){delete form.dataset.key;form.reset()}
   check([]);message('Saved successfully.');await load();
  }catch(e){error(true);message((e as Error).message)}
  finally{pending.current=false;wait(false);top.current?.scrollIntoView({block:'start'})}
 }
 const form=(action:string,extra:Row={},confirmText='')=>(e:FormEvent<HTMLFormElement>)=>{
  e.preventDefault();const f=e.currentTarget;
  if(confirmText&&!confirm(confirmText))return;
  send(action,{...Object.fromEntries(new FormData(f)),...extra},f);
 };
 const button=(text:string,action:string,values:Row,warning='')=><button className="secondary" disabled={busy} onClick={()=>{if(!warning||confirm(warning))send(action,values)}}>{text}</button>;
 if(!d)return <section className="panel"><h2>{tab}</h2><p>{msg||'Loading records…'}</p>{msg&&<button onClick={load}>Retry</button>}</section>;
 const cls=d.classes.find((x:Row)=>x.id===d.cls),period=d.periods.find((x:Row)=>x.id===d.period);
 const rows:Row[]=d.rows??[],people:Row[]=(d.students??[]).filter((s:Row)=>s.class_id===d.cls);
 const selected=people.find(s=>s.id===student);
 const assignments=(d.assignments??[]).map((x:Row)=>({...x,name:x.subject+' · '+x.teacher}));
 const term=['Fees','Report Cards','Timetable','Promotion'].includes(tab);
 const classFilter=term||['Homework','Calendar','Digital Library'].includes(tab);
 const matches=(s:string)=>s.toLowerCase().includes(search.toLowerCase());
 const day=selectedDay||d.today;
 const change=(k:string,v:string)=>select({period:d.period??'',class:d.cls??'',[k]:v});
 const searchBox=<label>Search<input type="search" value={search} onChange={e=>find(e.target.value)} placeholder="Name, index or year"/></label>;
 function fees(){
  const ledger=rows.filter(r=>student?r.student_id===student:people.some(s=>s.id===r.student_id)||!r.student_id);
  const current=ledger.filter(r=>r.period_id===d!.period);
  const sum=(entries:Row[],kind:string)=>entries.reduce((n,r)=>n+(!r.void_reason&&r.kind===kind?Number(r.amount):0),0);
  const balance=(entries:Row[])=>sum(entries,'charge')-sum(entries,'payment')-sum(entries,'discount');
  const daily=rows.filter(r=>!r.void_reason&&r.posted.slice(0,10)===day&&['expense','payment'].includes(r.kind));
  const pool=finance&&!selected?rows.filter(r=>r.period_id===d!.period):current;
  return <>
  <h3>{selected?.name??(finance?'School totals':'Family statement')} · {period?.term}</h3>
  <Stats values={{Charges:money(sum(pool,'charge')),Discounts:money(sum(pool,'discount')),Collected:money(sum(pool,'payment')),Balance:money(balance(pool)),...(finance&&!selected?{'School expenses':money(sum(pool,'expense'))}:{})}}/>
  <label>Statement and payment recipient<select value={student} onChange={e=>focus(e.target.value)}><option value="">All students in {cls?.name}</option>{people.map(s=><option key={s.id} value={s.id}>{s.name} · {s.index_number}</option>)}</select></label>
  {selected&&<p>Balance across all terms, including arrears and credit · <b>{money(balance(ledger))}</b></p>}
  {finance&&<><details><summary>Daily income and expenditure · school-wide</summary>
  <label>Date<input type="date" value={day} onChange={e=>onDay(e.target.value)}/></label>
  <Stats values={{Payments:money(sum(daily,'payment')),Expenses:money(sum(daily,'expense')),'Net receipts':money(sum(daily,'payment')-sum(daily,'expense'))}}/>
  <Table headers={['Reference','Student / school','Description','Method','Type','Amount']} rows={daily.map(r=>[r.id,r.name||'School',r.label,r.method,r.kind,money(r.amount)])}/>
  <p>Include salary expenses manually if needed. Payroll is recorded separately.</p></details>
  <details><summary>Class fee structure · {cls?.name}</summary>
  <p>Adding a fee does not charge anyone. Applying it posts once per student. Apply again to include new enrolments.</p>
  <form onSubmit={form('rule')}>{field('label','Fee e.g. tuition, feeding or transport')}{field('amount','GHS','number')}<button>Add class fee</button></form>
  {d!.rules.filter((r:Row)=>r.class_id===d!.cls).map((r:Row)=><p key={r.id}>{r.label} · {money(r.amount)} {button('Apply to class','apply',{id:r.id},'Charge '+money(r.amount)+' to eligible students in '+cls?.name+'?')}</p>)}</details>
  <details open={!!selected}><summary>Record a payment, charge, discount or school expense</summary>
  <form onSubmit={form('entry',{student},'Record this transaction? This does not transfer money.')}>
  {pick('kind','Transaction',opts(selected?['payment','charge','discount','expense']:['expense']))}
  {field('amount','GHS','number')}{field('label','Description or reference')}{pick('method','Method',opts(['Cash','Mobile money','Bank transfer','Other']))}
  <button>Record transaction</button></form><small>Select a student above for a payment, scholarship or individual charge. Expenses are school-wide.</small></details></>}
  <h3>Balances · {cls?.name} · all terms</h3>
  {finance&&<details><summary>Outstanding fees · all classes</summary>
  <Table headers={['Student','Class','Index','Amount due']} rows={d!.students.map((s:Row)=>({...s,balance:balance(rows.filter(r=>r.student_id===s.id))})).filter((s:Row)=>s.balance>0).map((s:Row)=>[s.name,s.class_name,s.index_number,money(s.balance)])}/></details>}
  <Table headers={['Student','Index','Balance']} rows={people.map(s=>[<button className="secondary" onClick={()=>focus(s.id)}>{s.name}</button>,s.index_number,money(balance(rows.filter(r=>r.student_id===s.id)))])}/>
  <h3>Transactions · {selected?.name??cls?.name} · {period?.term}</h3>
  <Table headers={['Date','Name','Entry','GHS','Receipt','Status']} rows={current.map(r=>[date(r.posted),r.name||'School',r.kind+' · '+r.label,money(r.amount),r.kind==='payment'&&!r.void_reason?<button onClick={()=>slip('Receipt BMS-'+r.id,[date(r.posted),r.name,r.year+' · '+r.term,r.label,r.method,'Received '+money(r.amount),'Recorded by '+r.cashier])}>Print #{r.id}</button>:'—',r.void_reason?'Voided · '+r.void_reason:admin?<button className="secondary" onClick={()=>{const reason=prompt('Reason to void entry #'+r.id);if(reason)send('void',{id:r.id,reason})}}>Void</button>:'Recorded'])}/>
  {admin&&<details><summary>Accountant / Bursar access</summary><form onSubmit={form('account')}>{field('name','Full name')}{field('login','Username')}{field('password','Temporary password (12+ characters)','password')}<button>Create accountant</button></form>
  {d!.accounts.map((r:Row)=><div key={r.id}><p>{r.name} · {r.login} · {r.disabled?'Inactive':'Active'} {!r.disabled&&button('Disable','disable',{id:r.id},'Disable this login?')}</p><form onSubmit={form('reset',{id:r.id})}>{field('password','New temporary password','password')}<button>Reset and activate</button></form></div>)}</details>}
  </>
 }
 function payroll(){
 const list=rows.filter(r=>r.month===month);
 const net=(r:Row)=>Number(r.basic)+Number(r.extra)-Number(r.deductions);
 return <><label>Payroll month<input type="month" value={month} onChange={e=>monthSet(e.target.value)}/></label>
 <Stats values={{Payslips:list.length,'Net pay':money(list.reduce((n,r)=>n+net(r),0)),'Recorded paid':money(list.filter(r=>r.paid_at).reduce((n,r)=>n+net(r),0))}}/>
 {finance&&<details><summary>Create or replace a draft payslip</summary><p>Enter amounts in GHS, including any deductions calculated by your payroll officer. Approval locks the figures. Record payment only after funds have been transferred separately.</p>
 <form onSubmit={form('payroll',{month},'Save this month’s draft? An existing draft for the same employee will be replaced.')}>{pick('staff','Employee',d!.staff)}{field('basic','Basic pay','number')}{field('extra','Allowances','number',0)}{field('deductions','Deductions','number',0)}{field('notes','Breakdown / notes','text','',false)}<button>Save draft</button></form></details>}
 <Table headers={['Employee','Basic','Allowances','Deductions','Net','Status','Payslip']} rows={list.map(r=>[r.name,money(r.basic),money(r.extra),money(r.deductions),money(net(r)),r.paid_at?'Paid · '+r.reference:r.approved_by?finance?<button onClick={()=>{const reference=prompt('External payment reference');if(reference)send('paid',{id:r.id,reference})}}>Record paid</button>:'Approved':admin?button('Approve','approve',{id:r.id,basic:r.basic,extra:r.extra,deductions:r.deductions},'Approve and lock '+r.name+' — '+money(net(r))+'?'):'Draft',r.approved_by?<button onClick={()=>slip('Payslip · '+r.month,[r.name,'Basic pay '+money(r.basic),'Allowances '+money(r.extra),'Deductions '+money(r.deductions),r.notes,'Net pay '+money(net(r)),r.paid_at?'Paid '+date(r.paid_at)+' · '+r.reference:'Approved • payment not recorded'])}>Print</button>:r.notes])}/></>
 }
 function timetable(){
  const list=rows.filter(r=>personal?r.teacher_id===uid:r.class_id===d!.cls);
  return <>{role==='teacher'&&<button onClick={()=>mine(!personal)}>{personal?'Show class timetable':'Show my teaching week'}</button>}
  {manager&&<details><summary>Generate or adjust the timetable</summary>
  <p>Uses each subject’s weekly frequency and avoids clashes with teachers’ other classes.</p>
  <form onSubmit={form('generate',{},'Replace this class timetable for the selected term?')}>{field('slots','Periods per day (1–12)','number',8)}<button>Generate week</button></form>
  <form onSubmit={form('slot')}>{pick('assignment','Teaching assignment',assignments)}{pick('weekday','Day',days.map((name,i)=>({id:String(i+1),name})))}{field('slot','Period (1–12)','number')}<button>Add lesson</button></form></details>}
  <Table headers={['Period',...days]} rows={Array.from({length:Math.max(8,...list.map(x=>x.slot))},(_,i)=>[i+1,...days.map((_,j)=>{
    const r=list.find(x=>x.slot===i+1&&x.weekday===j+1);
    return r?<><strong>{r.subject}</strong><br/>{personal?r.class_name:r.teacher}{manager&&button('Remove','remove',{id:r.id},'Remove this lesson?')}</>:'—'
  })])}/></>
 }

 function work(){
  const hw=tab==='Homework',cal=tab==='Calendar';
  const list=rows.filter(r=>(!r.class_id||r.class_id===d!.cls)&&matches(r.title+' '+r.body+' '+r.subject));
  if(cal)list.sort((a,b)=>a.date.localeCompare(b.date));
  return <>
  {(manager||hw&&role==='teacher')&&<details><summary>{hw?'Set homework':cal?'Add event':'Add a library resource'}</summary>
  <form onSubmit={form('create')}>{field('title','Title')}
  {hw&&pick('assignment','Subject and teacher',assignments)}
  {tab!=='Digital Library'&&field('day',hw?'Due date':'Date','date')}
  <label>Details<textarea name="body" required maxLength={8000}/></label>{field('url','Optional HTTPS link','url','',false)}
  {admin&&!hw&&pick('scope','Audience',opts(['Selected class','Whole school']))}
  <button>Publish</button></form></details>}
  {searchBox}
  {cal&&<><h3>School holidays</h3>{d!.holidays.length?d!.holidays.map((h:Row)=><p key={h.day}>{h.day} · {h.reason}</p>):<p>No holidays recorded.</p>}<h3>Events</h3></>}
  {!list.length&&<p className="svc-empty">No matching entries.</p>}
  {list.map(r=>{
  const answers:Row[]=d!.answers?.filter((x:Row)=>x.work_id===r.id)??[];
  return <article key={r.id}><small>{r.class_name||'Whole school'} · {r.owner} {r.subject&&' · '+r.subject}</small>
  <h3>{r.title}</h3>{r.date&&<b>{hw?'Due ':''}{r.date}</b>}<p style={{whiteSpace:'pre-line'}}>{r.body}</p>
  {r.url&&<p><a href={r.url} target="_blank" rel="noreferrer">Open resource ↗</a></p>}
  {(manager||r.author===uid)&&button('Archive','archive',{id:r.id},'Hide this entry and preserve its records?')}
  {hw&&role==='student'&&answers[0]?.score==null&&<form onSubmit={form('answer',{id:r.id})}><label>My answer<textarea required name="answer" maxLength={8000} defaultValue={answers[0]?.answer}/></label><button>{answers.length?'Replace answer':'Submit homework'}</button></form>}
  {answers.map(x=><details key={x.student_id}><summary>{x.name} · {date(x.submitted)} · {x.score===null?'Submitted':x.score+'/100'}</summary>
  <p>{x.answer}</p><p>{x.feedback}</p>{role!=='student'&&<form onSubmit={form('grade',{id:r.id,student:x.student_id})}>{field('score','Mark /100','number',x.score??'')}{field('feedback','Feedback','text',x.feedback??'',false)}<button>Return mark</button></form>}</details>)}
  </article>})}</>
 }
 function promote(){
  const moved=rows.filter(x=>x.year===period?.year);
  const available=people.filter(s=>!moved.some(r=>r.student_id===s.id));
  const choices=[...d!.classes,...(/^Basic 9\b/i.test(cls?.name)?opts(['Graduated']):[])];
  return <><p>Use at year end, after publishing final reports and before opening the new year. Retain students by choosing their current class. This changes the current register immediately. Students kept in the same class are recorded as retained. Graduating a Basic 9 student disables their student login and preserves their records.</p>
  {!period?.active?<p>Choose the active academic year and term to promote students.</p>:<>
  <button className="secondary" onClick={()=>check(chosen.length?[]:available.map(s=>s.id))}>{chosen.length?'Clear selection':'Select all'}</button>
  <div className="svc-roster">{available.map(s=><label key={s.id}><input type="checkbox" checked={chosen.includes(s.id)} onChange={e=>check(e.target.checked?[...chosen,s.id]:chosen.filter(x=>x!==s.id))}/>{s.name} · {s.index_number}</label>)}</div>
  <form onSubmit={form('promote',{students:chosen,early:period.term!=='Term 3'},(period.term!=='Term 3'?'Warning: this is not Term 3. You are advancing students early. ':'')+'Apply the selected destination to '+chosen.length+' students? This cannot be repeated for the same academic year.')}>
  {pick('to','Destination class',choices,nextClass(cls?.name??''))}{field('confirm','Type PROMOTE to confirm')}<button disabled={!chosen.length}>Process {chosen.length} students</button></form></>}
  <h3>Progression history</h3><Table headers={['Year','Student','From','Outcome']} rows={rows.map(r=>[r.year,r.name,r.previous,r.next===r.previous?'Retained':r.next??'Graduated'])}/></>
 }
 function cards(){
 return <><p>Report cards include completed marks, grades, class position, recorded attendance, remarks and any promotion decision. Families see published marks only.</p>
 {people.map(s=>{const r=rows.find(x=>x.id===s.id);return <details key={s.id}><summary>{s.name} · {s.index_number} · {r?.average? r.average+'%':'No completed marks'}</summary>
 <p>{r?.subjects} subjects · {r?.decision||'No progression decision'}</p>
 <p>Teacher · {r?.teacher_remarks||'—'}</p><p>Headteacher · {r?.headteacher_remarks||'—'}</p>
 {(manager||d!.form)&&<form onSubmit={form('remark',{student:s.id})}>{admin&&pick('field','Remark type',opts(['headteacher','teacher']))}<label>New remark<textarea name="notes" required maxLength={500}/></label><button>Save remark</button></form>}
 {manager&&<div className="actions">{['pdf','docx'].map(format=><a key={format} className="button secondary" href={'/api/export?studentId='+s.id+'&periodId='+d!.period+'&format='+format}>{format.toUpperCase()}</a>)}</div>}</details>})}
 {!people.length&&<p>No active students in this class.</p>}</>
 }
 const time=rows.find(r=>r.staff_id===uid&&r.date===d.today);
 return <section className="panel svc" ref={top}>
 {family&&<div className="school-links">{areas(role).map(n=><button key={n} className={tab===n?'':'secondary'} onClick={()=>setTab(n)}>{n}</button>)}</div>}
 <p className="eyebrow">BELHAVEEN · SCHOOL SERVICES</p><h2>{tab}</h2>
 {msg&&<p className={bad?'error-text':'notice'} role="status">{msg}</p>}
 <fieldset disabled={busy}>
 <div className="svc-bar">{term&&<label>Academic period<select value={d.period??''} onChange={e=>change('period',e.target.value)}>{d.periods.map((p:Row)=><option key={p.id} value={p.id}>{p.year} · {p.term} {p.active?'(active)':''}</option>)}</select></label>}
 {classFilter&&<label>Class<select value={d.cls??''} onChange={e=>change('class',e.target.value)}>{d.classes.map((c:Row)=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label>}
 <button className="secondary" onClick={load}>Refresh</button><button className="secondary" onClick={()=>window.print()}>Print</button></div>
 <div key={tab+String(d.period)+String(d.cls)}>
 {tab==='Fees'&&fees()}{tab==='Payroll'&&payroll()}{tab==='Timetable'&&timetable()}
 {['Homework','Digital Library','Calendar'].includes(tab)&&work()}
 {tab==='Promotion'&&promote()}{tab==='Report Cards'&&cards()}
 {tab==='Staff Attendance'&&<>
 <p>My attendance · {d.today} · Ghana time</p>
 {time?.departure?<p>Checked out at {date(time.departure)}</p>:time?button('Check out','out',{},'End your working day?'):button('Check in','in',{})}
 <label>Review date<input type="date" value={day} onChange={e=>onDay(e.target.value)}/></label>
 {admin&&<label>Expected arrival for comparison<input type="time" value={search} onChange={e=>find(e.target.value)}/></label>}
 <Table headers={['Staff','Arrival','Departure','Punctuality']} rows={(admin?d.staff:[{id:uid,name:'My record'}]).map((s:Row)=>{
 const r=rows.find(r=>r.date===day&&r.staff_id===s.id);
 return [s.name,r?date(r.arrival):'No check-in',r?.departure?date(r.departure):'—',r&&search?new Date(r.arrival).toISOString().slice(11,16)>search?'Late':'On time':'—']})}/></>}
 {tab==='Inventory'&&<>
 <details><summary>Register an item</summary><form onSubmit={form('item')}>{field('name','Item name')}{field('location','Storage location')}{field('minimum','Reorder level','number',0)}<button>Add item</button></form></details>
 <form onSubmit={form('stock')}>{pick('item','Item',d.items)}<label>Quantity (+ received, − issued)<input name="quantity" type="number" required step="1"/></label>{field('reason','Supplier, recipient or reason')}<button>Record movement</button></form>
 <Table headers={['Item','Location','Stock','Reorder level','Status']} rows={d.items.map((i:Row)=>[i.name,i.location,i.balance,i.minimum,i.balance<=i.minimum?'Reorder':'Available'])}/>
 <h3>Movement history</h3><Table headers={['Date','Item','Change','Details','Recorded by']} rows={rows.map(r=>[date(r.posted),r.name,r.quantity,r.reason,r.officer])}/></>}
 {tab==='Alumni'&&<>{searchBox}{!rows.length&&<p>Graduates appear here after Basic 9 graduation.</p>}{rows.filter(r=>matches(r.name+' '+r.year+' '+r.index_number)).map(r=><details key={r.student_id}><summary>{r.name} · {r.index_number} · {r.year}</summary><p>{r.previous}</p>
 <form onSubmit={form('update',{student:r.student_id})}>{field('contact','Contact','text',r.contact??'',false)}{field('notes','Notes','text',r.notes??'',false)}<button>Update alumnus</button></form></details>)}</>}
 </div></fieldset></section>
}
