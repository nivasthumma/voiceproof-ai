import test from 'node:test';
import assert from 'node:assert/strict';
import {benchmark} from '../bench-server.mjs';
import {settings} from '../server.mjs';
import {detect,compare,guessLanguage,summarize} from '../public/message.mjs';
import {evaluate} from '../public/evaluate.mjs';
import {suggestFix} from '../public/fixes.mjs';
import {findings} from '../public/findings-core.mjs';
const found=text=>detect(text).map(d=>[d.type,d.value]);
test('details in a message are found once with the right type',()=>{
  assert.deepEqual(found('Your OTP is 000194. Your bill of ₹1,05,000.50 is due at 11:45 PM on 03/04/2027.'),[['digits','000194'],['currency','105000.5'],['time','23:45'],['date','2027-04-03']]);
  assert.deepEqual(found('మీ ఖాతా నంబర్ 12000 00345. బిల్లు ₹౧,౫౦౦.'),[['digits','1200000345'],['currency','1500']]);
  assert.deepEqual(found('Pay 1500 rupees before 3 April 2027, rate 12.75%, weight 2.5 kg'),[['currency','1500'],['date','2027-04-03'],['percent','12.75'],['measure','2500 g']]);
  assert.deepEqual(found('कल रात 11:45 बजे मिलिए'),[['time','23:45']]);assert.deepEqual(found('See you in 2 days'),[]);assert.deepEqual(found('Meet me at 45:99'),[]);
  assert.equal(guessLanguage('మీ OTP 12'),'te-IN');assert.equal(guessLanguage('Your OTP'),'en-IN');
});
test('each detail is compared separately and uncertain wording is never called wrong',()=>{
  const details=detect('Your code is 000194. Pay ₹1,500 at 11:45 PM.'),status=t=>compare(details,t).map(d=>d.status).join();
  assert.equal(status('Your code is 000194. Pay ₹1500 at 11:45 PM.'),'ok,ok,ok');assert.equal(status('code zero zero zero one nine four pay one thousand five hundred rupees at 11:45 PM'),'ok,ok,ok');
  assert.equal(status('Your code is 00194. Pay ₹1500 at 11:45.'),'changed,ok,changed');assert.equal(status('Your code is 000194. Pay ₹15,000 at 11:45 PM'),'ok,changed,ok');
  assert.equal(status('Your code is triple zero one nine four. Pay ₹1500 at 11:45 PM'),'unread,ok,ok');assert.equal(status('Hello there'),'unread,unread,unread');assert.equal(status(null),'unread,unread,unread');
  const te=detect('మీ బిల్లు ₹1,05,000.');
  assert.equal(compare(te,'మీ బిల్లు ఒక లక్ష ఐదువేలు రూపీస్')[0].status,'ok');assert.equal(compare(te,'మీ బిల్లు 1 లక్ష 5 వేలు')[0].status,'unread');assert.equal(compare(te,'మీ బిల్లు ఒక లక్ష యాభై వేలు రూపీస్')[0].heard,'150000');
  const twice=detect('Codes 000194 and 000194');assert.deepEqual(compare(twice,'codes 000194').map(d=>d.status),['ok','unread']);
});
test('safer wording changes only risky details and keeps every value',()=>{
  const text='आपकी ट्रेन 11:45 PM पर है। कोड 007401 है। ₹1,500 दें।',item={text,language:'hi-IN',details:detect(text)},fix=suggestFix(item);
  assert.equal(fix.text,'आपकी ट्रेन रात 11:45 पर है। कोड शून्य शून्य, सात चार, शून्य एक है। ₹1,500 दें।');assert.equal(evaluate(item,fix.text).matched,true);
  assert.equal(suggestFix({text:'Pay ₹1,500',language:'en-IN',details:detect('Pay ₹1,500')}),null);
});
test('checking a message generates three takes, stores a finding and tests its fix',async()=>{
  const cfg=settings({ENABLE_LIVE_API:'true',SARVAM_API_KEY:'mock'}),said=[];
  const w=benchmark(cfg,async item=>{said.push(item.text);return {audio:'YXVkaW8=',transcript:item.text.includes('సున్నా')?'ఖాతా 1200000345':'ఖాతా 120000345'};},{path:':memory:',env:{},relisten:async item=>({verbatim:item.text.includes('సున్నా')?'ఖాతా ఒకటి రెండు సున్నా సున్నా సున్నా సున్నా సున్నా మూడు నాలుగు ఐదు':'ఖాతా ఒకటి రెండు సున్నా సున్నా సున్నా సున్నా మూడు నాలుగు ఐదు',prism:.9})});
  const done=async b=>{for(let i=0;i<200&&b.state!=='finished';i++)await new Promise(r=>setTimeout(r,2));return b;};
  try{
    const message={text:'మీ ఖాతా 12000 00345',language:'te-IN'};
    assert.throws(()=>w.checkMessage(message),/Confirm/);assert.throws(()=>w.checkMessage({text:'hello',language:'en-IN',confirm:true}),/No amount/);assert.throws(()=>w.checkMessage({...message,language:'xx',confirm:true}),/choose a language/);
    const b=await done(w.checkMessage({...message,confirm:true}));assert.equal(b.tasks.length,3);const item=b.tasks[0].item;
    assert.equal((await w.recheck({caseId:item.id,confirm:true})).checked,3);
    const [d]=summarize(item,b.tasks);assert.deepEqual([d.level,d.changed,d.heard],['risky',3,['120000345']]);
    const f=await done(w.testFix({caseId:item.id,confirm:true}));await w.recheck({caseId:f.tasks[0].item.id,confirm:true});assert.equal(summarize(f.tasks[0].item,f.tasks)[0].level,'clear');
    const rows=findings(w.catalog().batches.flatMap(b=>b.tasks));assert.equal(rows.length,1);assert.equal(rows[0].title,'Message: 1 digit missing');assert.deepEqual([rows[0].fix.takes,rows[0].fix.correct],[3,3]);
    await done(w.checkMessage({...message,confirm:true}));assert.equal(w.catalog().cases.filter(c=>c.id===item.id).length,1);assert.equal(said.length,9);
  }finally{w.close();}
});
