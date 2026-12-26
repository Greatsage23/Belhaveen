import {randomUUID, randomBytes, scryptSync} from 'node:crypto';

export async function resetSchoolLogins(client){
 await initialiseSchoolLogins(client);
 const marker='023_unquote_administrator';
 if((await client.query('SELECT name FROM bms_migrations WHERE name=$1',[marker])).rowCount)return;
 const login='administrator';
 const salt=randomBytes(16).toString('hex');
 const hash='scrypt:'+salt+':'+scryptSync(login,salt,64).toString('hex');
 const {rows}=await client.query(`UPDATE bms_users SET login=$1,password_hash=$2,must_change=true,
   failures=0,locked_until=NULL,version=version+1
   WHERE role='administrator' AND login='"administrator"' AND NOT disabled RETURNING id`,[login,hash]);
 if(rows.length!==1)throw Error('Expected one active quoted administrator account');
 await client.query('UPDATE bms_sessions SET revoked=true WHERE user_id=$1',[rows[0].id]);
 await client.query('INSERT INTO bms_audit(action,target) VALUES($1,$2)',['administrator-login-reset',rows[0].id]);
 await client.query('INSERT INTO bms_migrations(name) VALUES($1)',[marker]);
}

async function initialiseSchoolLogins(client){
 const marker='022_requested_school_logins';
 if((await client.query('SELECT name FROM bms_migrations WHERE name=$1',[marker])).rowCount)return;
 for(const role of ['administrator','headteacher']){
  const login='"'+role+'"';
  const {rows}=await client.query('SELECT id,login,disabled FROM bms_users WHERE role=$1 FOR UPDATE',[role]);
  const existing=rows.find(r=>r.login===login)||rows.find(r=>r.login===role)||(rows.length===1?rows[0]:null);
  if(existing?.disabled||(!existing&&rows.length))throw Error('Ambiguous or disabled school account for '+role);
  const salt=randomBytes(16).toString('hex');
  const hash='scrypt:'+salt+':'+scryptSync(login,salt,64).toString('hex');
  const id=existing?.id??randomUUID();
  if(existing){
   await client.query('UPDATE bms_users SET login=$1,password_hash=$2,must_change=true,failures=0,locked_until=NULL,version=version+1 WHERE id=$3',[login,hash,id]);
   await client.query('UPDATE bms_sessions SET revoked=true WHERE user_id=$1',[id]);
  }else{
   await client.query('INSERT INTO bms_users(id,name,login,role,password_hash,must_change) VALUES($1,$2,$3,$4,$5,true)',[id,role==='headteacher'?'Headteacher':'School Administrator',login,role,hash]);
  }
  await client.query('INSERT INTO bms_audit(action,target) VALUES($1,$2)',['school-login-reset',id]);
 }
 await client.query('INSERT INTO bms_migrations(name) VALUES($1)',[marker]);
}
