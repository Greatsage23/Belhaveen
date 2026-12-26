import {PGlite} from '@electric-sql/pglite';
import {readFile} from 'node:fs/promises';
import {randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import {applyBallotOrder} from '../scripts/apply-ballot-order.mjs';
import {resetSchoolLogins} from '../scripts/reset-school-logins.mjs';
import {verify} from '../lib/crypto.ts';
import test from 'node:test';
test('school login and ballot migrations are scoped, vote-safe and applied once',async()=>{
 const db=new PGlite();
 try{
 const read=path=>readFile(new URL(path,import.meta.url),'utf8');
 await db.exec("CREATE TABLE bms_migrations(name text primary key);CREATE TABLE bms_users(id uuid primary key,name text,login text unique,role text,password_hash text,must_change boolean,disabled boolean default false,version integer default 1,failures integer default 0,locked_until timestamptz);CREATE TABLE bms_sessions(user_id uuid, revoked boolean);CREATE TABLE bms_audit(action text,target text)");
 await db.exec(await read('../migrations/006_supervised_voting.sql'));
 const client={query:async(...args)=>{const r=await db.query(...args);return {...r,rowCount:r.rows.length}}};
 const admin=randomUUID();
 await db.query("INSERT INTO bms_users(id,login,role) VALUES($1,'administrator','administrator')",[admin]);
 await db.query('INSERT INTO bms_sessions VALUES($1,false)',[admin]);
 await resetSchoolLogins(client);
 const users=(await db.query('SELECT * FROM bms_users')).rows;
 assert.equal(users.length,2);
 for(const u of users){assert.equal(u.login,'"'+u.role+'"');assert.ok(await verify(u.login,u.password_hash));assert.ok(u.must_change)}
 assert.equal(users.find(u=>u.role==='administrator').id,admin);
 assert.ok((await db.query('SELECT revoked FROM bms_sessions')).rows[0].revoked);
 await resetSchoolLogins(client);
 assert.equal((await db.query('SELECT version FROM bms_users WHERE id=$1',[admin])).rows[0].version,2);
 const order=JSON.parse(await read('../seed/election-2026/ballot-order.json'));
 const photo=randomUUID();
 await db.query("INSERT INTO bms_vote_photos VALUES($1,'image/webp',$2)",[photo,new Uint8Array([1])]);
 for(const [position,names] of Object.entries(order)){
 const id=randomUUID();
 await db.query('INSERT INTO bms_vote_portfolios(id,name) VALUES($1,$2)',[id,position]);
 for(const name of names)await db.query("INSERT INTO bms_vote_candidates(portfolio_id,name,class_name,photo_id) VALUES($1,$2,'',$3)",[id,name==='Rauda Mohammed Boresa'?'Abugri Favour':name,photo]);
 }
 await db.exec("INSERT INTO bms_vote_ballots(id,mode,generation,digest) VALUES(gen_random_uuid(),'demo',1,'test')");
 assert.equal(await applyBallotOrder(client),false);
 assert.equal((await db.query("SELECT count(*)::int AS n FROM bms_vote_candidates WHERE number<>''")).rows[0].n,0);
 assert.equal((await db.query('SELECT * FROM bms_vote_ballots')).rows.length,1);
 await db.exec('DELETE FROM bms_vote_ballots');
 await applyBallotOrder(client);
 await applyBallotOrder(client);
 const rows=(await db.query('SELECT * FROM bms_vote_candidates')).rows;
 assert.equal(rows.length,32);
 assert.equal(rows.filter(c=>!c.number||c.name==='Abugri Favour').length,0);
 const rauda=rows.find(c=>c.name==='Rauda Mohammed Boresa');
 assert.equal(rauda.number,'1');assert.notEqual(rauda.photo_id,photo);
 assert.equal(new Set(rows.map(c=>c.portfolio_id+':'+c.number)).size,32);
 }finally{await db.close()}
});
