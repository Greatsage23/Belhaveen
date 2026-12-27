export const modules=['Fees','Report Cards','Promotion','Timetable','Homework','Staff Attendance','Digital Library','Calendar','Inventory','Payroll','Alumni'] as const;
export type Area=typeof modules[number];
export function areas(role:string):readonly Area[]{
 switch(role){
 case 'administrator':return modules;
 case 'accountant':return ['Fees','Payroll','Staff Attendance'];
 case 'teacher':case 'headteacher':return ['Report Cards','Timetable','Homework','Staff Attendance','Digital Library','Calendar','Payroll'];
 case 'student':return ['Fees','Timetable','Homework','Digital Library','Calendar'];
 case 'parent':return ['Fees','Timetable','Calendar'];
 default:return [];
 }
}
export function pesewas(value:unknown,zero=false){
 const s=String(value);
 if(!/^\d{1,8}(\.\d{1,2})?$/.test(s))throw Error('Enter a GHS amount with up to two decimal places');
 const amount=Math.round(Number(s)*100);
 if(!zero&&!amount)throw Error('Enter a positive amount');
 return amount;
}
export function automaticSlots(assignments:{teacher_id:string;subject_id:string;frequency:number}[],busy:{teacher_id:string;weekday:number;slot:number}[],slots:number){
 const taken=new Set(busy.map(b=>b.teacher_id+':'+b.weekday+':'+b.slot));
 const result:{teacher_id:string;subject_id:string;weekday:number;slot:number}[]=[];
 for(const t of [...assignments].sort((a,b)=>b.frequency-a.frequency)){
  for(let i=0;i<t.frequency;i++){
   const days=[1,2,3,4,5].sort((a,b)=>{
    const weight=(d:number)=>result.filter(x=>x.weekday===d).reduce((v,x)=>v+(x.subject_id===t.subject_id?20:1),0);
    return weight(a)-weight(b)
   });
   const pick=days.flatMap(weekday=>Array.from({length:slots},(_,i)=>({weekday,slot:i+1}))).find(x=>
    !taken.has(t.teacher_id+':'+x.weekday+':'+x.slot)&&!result.some(r=>r.weekday===x.weekday&&r.slot===x.slot));
   if(!pick)throw Error('No clash-free placement found. Increase periods per day or schedule manually.');
   result.push({...pick,teacher_id:t.teacher_id,subject_id:t.subject_id});
  }
 }
 return result;
}
export function nextClass(name:string){
 if(/^basic 9/i.test(name))return 'Graduated';
 if(/^basic [78]/i.test(name))return name.replace(/\d/,n=>String(+n+1));
 if(/^primary [1-5]$/i.test(name))return name.replace(/\d/,n=>String(+n+1));
 return ({'Crèche':'KG 1','KG 1':'KG 2','KG 2':'Primary 1'} as Record<string,string>)[name]??'';
}
