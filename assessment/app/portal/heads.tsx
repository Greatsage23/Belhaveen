import {useState} from 'react';

export function DepartmentSelect({value,onChange}:{value?:string;onChange?:(v:string)=>void}){
 return <label>Department<select name="department" required value={value} onChange={e=>onChange?.(e.target.value)}>
 <option value="">Choose department</option>
 <option value="jhs">JHS</option><option value="primary">Crèche, KG and Primary</option></select></label>
}

export default function Heads({teachers,config,run,mutate,busy}:any){
 const [editing,setEditing]=useState<any>(null);
 const [department,setDepartment]=useState('');
 const [all,setAll]=useState(true);
 function open(head:any){
  setEditing(head);setDepartment(head.department??'');setAll(!head.head_classes);
 }
 const classes=config.classes.filter((c:any)=>c.department===department);
 return <section className="panel" id="Manage-Heads">
 <h2>Manage Headteachers</h2>
 <p>Each headteacher signs in through Staff with an individual username. Saving changes signs that person out.</p>
 {teachers.filter((t:any)=>t.role==='headteacher').map((t:any)=>
 <div className="list-row" key={t.id}><div><strong>{t.name}</strong> · {t.login}
 <p>{t.department==='jhs'?'JHS':t.department==='primary'?'Crèche, KG and Primary':'Unassigned'} · {t.disabled?'Inactive':t.must_change?'Password change required':'Active'} · {t.head_classes?t.head_classes.length+' classes':'All department classes'}</p></div>
 <button className="secondary" disabled={busy} onClick={()=>open(t)}>Manage {t.login}</button></div>)}
 <button disabled={busy} onClick={()=>open({})}>Add headteacher</button>
 {editing&&<form key={editing.id??'new'} className="form-grid" onSubmit={e=>{
   e.preventDefault();
   const f=new FormData(e.currentTarget);
   const selected=f.getAll('classes');
   if(!all&&!selected.length){alert('Select at least one class');return}
   const disabled=!f.has('active');
   if(disabled&&!confirm('Deactivate this account and sign it out?'))return;
   run(async()=>{await mutate({action:'manage-head',id:editing.id,department,name:f.get('name'),login:f.get('login'),password:f.get('password'),classes:all?null:selected,disabled});setEditing(null)},'Headteacher account saved');
 }}>
 <label>Full name<input name="name" defaultValue={editing.name} required/></label>
 <label>Username<input name="login" defaultValue={editing.login} autoComplete="off" required/></label>
 <DepartmentSelect value={department} onChange={v=>{setDepartment(v);setAll(true)}}/>
 <label>Class access<select value={all?'all':'some'} onChange={e=>setAll(e.target.value==='all')}><option value="all">All current and future department classes</option><option value="some">Selected classes only</option></select></label>
 {department&&<fieldset key={department} style={{gridColumn:'1 / -1',minWidth:0}}><legend>Classes</legend>
 {all?classes.map((c:any)=>c.name).join(', '):classes.map((c:any)=><label key={c.id} style={{display:'inline-flex',gap:6,margin:8}}><input type="checkbox" style={{width:'auto'}} name="classes" value={c.id} defaultChecked={editing.head_classes?.includes(c.id)}/>{c.name}</label>)}</fieldset>}
 <label>{editing.id?'Reset password':'Temporary password'}<input type="password" name="password" minLength={12} maxLength={128} required={!editing.id} autoComplete="new-password"/><small>Use 12 or more characters for new accounts and reactivation. Leave blank to keep an active password.</small></label>
 <label>Account active<input type="checkbox" name="active" defaultChecked={!editing.disabled}/></label>
 <button disabled={busy||!classes.length}>Save headteacher</button>
 <button type="button" className="secondary" onClick={()=>setEditing(null)}>Cancel</button>
 </form>}
 </section>
}
