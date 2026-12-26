import {readFile} from 'node:fs/promises';
import {createHash,randomUUID} from 'node:crypto';

export async function applyBallotOrder(client){
 const marker='021_ballot_numbers_rauda';
 if((await client.query('SELECT name FROM bms_migrations WHERE name=$1',[marker])).rowCount)return;
 const root=new URL('../seed/election-2026/',import.meta.url);
 const order=JSON.parse(await readFile(new URL('ballot-order.json',root),'utf8'));
 const bytes=await readFile(new URL('photos/rauda.webp',root));
 if(createHash('sha256').update(bytes).digest('hex')!=='fedc295dd3323ab4f96e027b50ee9a1f74492c08a47245396208379fd7bab5a2')throw Error('Unexpected replacement photo');
 await client.query('SELECT id FROM bms_vote_settings WHERE id=1 FOR UPDATE');
 if((await client.query("SELECT 1 FROM bms_vote_runs WHERE status IN ('open','paused') OR (mode='real' AND started_at IS NOT NULL)")).rowCount ||
    (await client.query('SELECT 1 FROM bms_vote_ballots LIMIT 1')).rowCount){console.warn('Ballot change deferred: election started or votes exist.');return false;}
 const {rows:roster}=await client.query('SELECT c.*,p.name AS portfolio FROM bms_vote_candidates c JOIN bms_vote_portfolios p ON p.id=c.portfolio_id WHERE p.active FOR UPDATE');
 if(roster.length!==32||Object.values(order).flat().length!==32)throw Error('Review changed ballot roster');
 const seen=new Set();
 for(const [portfolio,names] of Object.entries(order)){
  for(const [index,name] of names.entries()){
   const replace=name==='Rauda Mohammed Boresa';
   const matches=roster.filter(c=>c.portfolio.toLowerCase()===portfolio.toLowerCase()&&c.name===(replace?'Abugri Favour':name));
   if(matches.length!==1||seen.has(matches[0].id))throw Error('Check roster for '+name);
   const candidate=matches[0];
   seen.add(candidate.id);
   if(replace){
    const photo=randomUUID();
    await client.query("INSERT INTO bms_vote_photos(id,mime,data) VALUES($1,'image/webp',$2)",[photo,bytes]);
    await client.query('DELETE FROM bms_vote_candidates WHERE id=$1',[candidate.id]);
    await client.query("INSERT INTO bms_vote_candidates(id,portfolio_id,name,class_name,number,photo_id) VALUES($1,$2,$3,'',$4,$5)",[randomUUID(),candidate.portfolio_id,name,String(index+1),photo]);
   }else await client.query('UPDATE bms_vote_candidates SET number=$1 WHERE id=$2',[String(index+1),candidate.id]);
  }
 }
 await client.query('UPDATE bms_vote_settings SET revision=revision+1 WHERE id=1');
 await client.query("INSERT INTO bms_vote_audit(actor_id,action,detail) VALUES((SELECT id FROM bms_users WHERE role='administrator' AND NOT disabled ORDER BY login LIMIT 1),'ballot-numbers-assigned',$1)",[JSON.stringify({source:"school deployment",count:seen.size,replaced:'Abugri Favour',replacement:'Rauda Mohammed Boresa'})]);
 await client.query('INSERT INTO bms_migrations(name) VALUES($1)',[marker]);
}
