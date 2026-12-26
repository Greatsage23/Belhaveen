import {randomBytes,createHash} from 'node:crypto';

export function admissionPhone(value:unknown){
 const raw=String(value??'').trim().replace(/[ ()-]/g,'');
 if(!/^\+?\d{7,15}$/.test(raw))throw Error('Enter a valid phone number');
 return raw.replace(/^\+/,'').replace(/^0(?=\d{9}$)/,'233');
}
export function issueKey(){
 return randomBytes(16).toString('hex').toUpperCase().match(/.{4}/g)!.join('-');
}
export function keyOwner(phone:unknown,key:unknown){
 const clean=String(key??'').replace(/[\s-]/g,'').toUpperCase();
 if(!/^[A-F0-9]{32}$/.test(clean))throw Error('Enter the full application key');
 return 'key:'+createHash('sha256').update(admissionPhone(phone)+':'+clean).digest('hex');
}
