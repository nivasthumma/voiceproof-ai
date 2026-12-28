import {randomBytes,randomInt,createHash} from 'node:crypto';
import {publicReport} from './public/metrics.mjs';
const hash=token=>createHash('sha256').update(token).digest('hex');
const reject=()=>{throw Object.assign(Error('Link unavailable or already used.'),{status:404});};
export function sharing(db,lookup,all,record){
  db.exec('CREATE TABLE IF NOT EXISTS invitations (key TEXT PRIMARY KEY,expires INTEGER NOT NULL,data TEXT NOT NULL,answer TEXT)');
  // Preferences live only in answered pair rows. Other expired rows are unused or already copied to their run.
  function prune(){db.prepare("DELETE FROM invitations WHERE expires<=? AND (answer IS NULL OR json_extract(data,'$.kind')<>'pair')").run(Date.now());}
  prune();
  function load(token){
    if(typeof token!=='string'||!/^[a-f0-9]{48}$/.test(token))return reject();
    const row=db.prepare('SELECT * FROM invitations WHERE key=? AND expires>?').get(hash(token),Date.now());
    if(!row||row.answer!==null)return reject();
    return JSON.parse(row.data);
  }
  return {
    invite({kind,ids=[]}){
      if(!Array.isArray(ids)||!['listen','pair','report'].includes(kind)||ids.length!==({listen:1,pair:2,report:0})[kind])return reject();
      const tasks=ids.map(lookup);
      if(tasks.some(t=>!t?.hasAudio)||new Set(ids).size!==ids.length)return reject();
      if(kind==='pair'&&(tasks[0].item.text!==tasks[1].item.text||tasks[0].item.language!==tasks[1].item.language))throw Object.assign(Error('Select two recordings of the same prompt and language.'),{status:400});
      if(kind==='pair'&&randomInt(2))ids=[ids[1],ids[0]];
      prune();
      const token=randomBytes(24).toString('hex');
      const payload={kind,ids,report:kind==='report'?publicReport(all()):undefined};
      db.prepare('INSERT INTO invitations VALUES(?,?,?,NULL)').run(hash(token),Date.now()+86400000,JSON.stringify(payload));return {token};
    },
    pending(){
      prune();
      return db.prepare('SELECT key,expires,data FROM invitations WHERE answer IS NULL ORDER BY expires').all().map(r=>{const {kind,ids}=JSON.parse(r.data);return {id:r.key,kind,ids,expires:r.expires};});
    },
    revoke({id}){
      if(typeof id!=='string'||!db.prepare('DELETE FROM invitations WHERE key=? AND answer IS NULL').run(id).changes)throw Object.assign(Error('This link was already used, expired or revoked.'),{status:404});
      return {revoked:true};
    },
    read(token){const {kind,report}=load(token);return {kind,report};},
    audio(token,index){const {ids}=load(token);if(!ids[index])return reject();return db.prepare('SELECT data FROM clips WHERE id=?').get(ids[index])?.data;},
    answer(token,{value,rating,replays,durationMs}){
      const {kind,ids}=load(token);
      if(kind==='report'||kind==='pair'&&!['A','B','equal','neither'].includes(value)||kind==='listen'&&value!==null&&(typeof value!=='string'||!value.trim()||value.length>150))return reject();
      if(rating!=null&&(!Number.isInteger(rating)||rating<1||rating>5))return reject();
      const answer={value:kind==='pair'&&['A','B'].includes(value)?ids[value==='A'?0:1]:value,rating:rating??null,
        replays:Number.isSafeInteger(replays)&&replays>=0?replays:null,durationMs:Number.isSafeInteger(durationMs)&&durationMs>=0?durationMs:null};
      db.exec('BEGIN IMMEDIATE');
      try{
        const r=db.prepare('UPDATE invitations SET answer=? WHERE key=? AND answer IS NULL').run(JSON.stringify(answer),hash(token));
        if(!r.changes)return reject();
        if(kind==='listen')record(ids[0],answer,hash(token));
        db.exec('COMMIT');
      }catch(e){db.exec('ROLLBACK');throw e;}
      return {saved:true};
    },
    preferences(){return db.prepare('SELECT data,answer FROM invitations WHERE answer IS NOT NULL').all().map(r=>({...JSON.parse(r.data),...JSON.parse(r.answer)})).filter(r=>r.kind==='pair').map(({ids,value})=>({ids,value}));}
  };
}
