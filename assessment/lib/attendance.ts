export const statuses=['Present','Absent','Late','Excused','Sick'] as const;
export type Mark={status:string};
export function summary(rows:Mark[]){
 const count=(s:string)=>rows.filter(r=>r.status===s).length;
 const late=count('Late'),present=count('Present')+late;
 return {days:rows.length,present,late,absent:count('Absent'),sick:count('Sick'),excused:count('Excused'),
 rate:rows.length?(100*present/rows.length).toFixed(1)+'%':'—'};
}
export function checkRoster(roster:string[],marks:Record<string,string>,submit:boolean){
 const set=new Set(roster);
 if(!set.size||Object.keys(marks).some(id=>!set.has(id)))throw Error('Class list changed. Reload the register.');
 if(submit&&roster.some(id=>!Object.hasOwn(marks,id)))throw Error('Mark every student before submission.');
}
export function schoolDay(day:string){return ![0,6].includes(new Date(day+'T00:00:00Z').getUTCDay())}
export function guardianPhone(raw:string){
 const number=raw.replace(/[ ()-]/g,'').replace(/^0/,'+233').replace(/^233/,'+233');
 if(!/^\+233[25]\d{8}$/.test(number))throw Error('Enter a Ghana mobile number');
 return number;
}

export function whatsappDraft(name:string,phone:string,status:string,day:string){
 if(!['Absent','Late'].includes(status))throw Error('Only absences and late arrivals can be shared');
 const recipient=guardianPhone(phone);
 const date=new Date(day+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
 const first=name.trim().split(/\s+/)[0]||'Your child';
 const event=status==='Late'?'arrived late for school':'was marked absent from school';
 const message='Belhaveen Montessori School\n\nDear Parent or Guardian, '+first+' '+event+' on '+date+'. Please contact the school office if this record is incorrect. Thank you.';
 return {recipient,message,url:'https://wa.me/'+recipient.slice(1)+'?text='+encodeURIComponent(message)};
}
