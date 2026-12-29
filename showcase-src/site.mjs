// The showcase has no server. Answers are compared in the browser and never leave it.
import {startChallenges} from './challenge.mjs';
import {evaluate} from './evaluate.mjs';
const questions={message:'Type every amount, number, date and time you heard.',digits:'Type every digit you heard, in order.',currency:'Type the amount you heard.',time:'Type the time exactly as you heard it.',date:'Type the date you heard.',name:'Type the name you heard.'};
const load=async path=>{const r=await fetch(path);if(!r.ok)throw Error('Could not load the recording. Refresh to try again.');return r;};
const all=await (await load('challenges.json')).json(),json=value=>({json:async()=>value});
async function post(action,{id,index,value}={}){
  if(action==='challenges')return json(all.map(({id,language,valueType})=>({id,language,valueType})));
  if(action==='challenge-audio')return load('clips/'+id+'-'+index+'.wav');
  const c=all.find(c=>c.id===id);
  return json({...c.reveal,visitors:null,matched:value===null?null:evaluate(c.item,c.reveal.transcript,[value]).votes[0]});
}
startChallenges({post,questions}).catch(e=>{document.getElementById('guide').textContent=e.message;});
