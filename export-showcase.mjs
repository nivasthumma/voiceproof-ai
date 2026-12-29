// Builds a read-only public site from chosen findings: node export-showcase.mjs te-b03 hi-b07
// Works on a temporary copy of the database and writes only to showcase/.
import {cpSync,mkdirSync,mkdtempSync,rmSync,writeFileSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {benchmark} from './bench-server.mjs';
const here=name=>fileURLToPath(new URL(name,import.meta.url));
export function exportShowcase(ids,{source=here('./local/benchmark.sqlite'),out=here('./showcase')}={}){
  const temp=mkdtempSync(join(tmpdir(),'vp-showcase-')),copy=join(temp,'copy.sqlite');
  try{
    const db=new DatabaseSync(source,{readOnly:true});db.prepare('VACUUM INTO ?').run(copy);db.close();
    const w=benchmark({live:false},()=>{throw Error('No service calls during export.');},{path:copy,env:{}}),challenges=[];
    try{
      for(const {id} of w.catalog().showcase)w.unpublish({caseId:id});
      for(const id of ids)w.publish({caseId:id,confirm:true});
      rmSync(out,{recursive:true,force:true});mkdirSync(join(out,'clips'),{recursive:true});
      for(const c of w.sharing.challenges()){
        const {matched,visitors,...reveal}=w.sharing.challengeAnswer(c.id,null),item=w.catalog().cases.find(x=>x.id===c.id);
        for(let i=0;i<(reveal.comparison?2:1);i++)writeFileSync(join(out,'clips',c.id+'-'+i+'.wav'),w.sharing.challengeAudio(c.id,i));
        challenges.push({...c,reveal,item:{text:item.text,language:item.language,expected:item.expected,valueType:item.valueType,acceptedVariants:item.acceptedVariants,details:item.details}});
      }
    }finally{w.close();}
    for(const name of ['style.css','challenge.mjs','evaluate.mjs','message.mjs','spoken.mjs'])cpSync(here('./public/'+name),join(out,name));
    for(const name of ['index.html','site.mjs','vercel.json'])cpSync(here('./showcase-src/'+name),join(out,name));
    writeFileSync(join(out,'challenges.json'),JSON.stringify(challenges));
    return challenges.length;
  }finally{rmSync(temp,{recursive:true,force:true});}
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
  const ids=process.argv.slice(2);
  if(!ids.length){console.error('Name at least one finding, for example: node export-showcase.mjs te-b03 hi-b07');process.exitCode=1;}
  else console.log(exportShowcase(ids)+' findings written to showcase/. Every clip and result in that folder will be public once deployed.');
}
