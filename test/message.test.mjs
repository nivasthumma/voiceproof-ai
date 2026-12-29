import test from 'node:test';
import assert from 'node:assert/strict';
import {benchmark} from '../bench-server.mjs';
import {settings,draftMessages} from '../server.mjs';
import {detect,skipped,compare,guessLanguage,summarize} from '../public/message.mjs';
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
  assert.equal(compare(te,'మీ బిల్లు ఒక లక్ష ఐదువేలు రూపీస్')[0].status,'ok');assert.equal(compare(te,'మీ బిల్లు 1 లక్ష 5 వేలు')[0].status,'ok');assert.equal(compare(te,'మీ బిల్లు ఒక లక్ష యాభై వేలు రూపీస్')[0].heard,'150000');
  const twice=detect('Codes 000194 and 000194');assert.deepEqual(compare(twice,'codes 000194').map(d=>d.status),['ok','unread']);
});
test('safer wording changes only risky details and keeps every value',()=>{
  const text='आपकी ट्रेन 11:45 PM पर है। कोड 007401 है। ₹1,500 दें।',item={text,language:'hi-IN',details:detect(text)},fix=suggestFix(item);
  assert.equal(fix.text,'आपकी ट्रेन रात 11:45 पर है। कोड शून्य शून्य, सात चार, शून्य एक है। ₹1,500 दें।');assert.equal(evaluate(item,fix.text).matched,true);
  assert.equal(suggestFix({text:'Pay ₹1,500',language:'en-IN',details:detect('Pay ₹1,500')}),null);
});
test('everyday formats are detected, and skipped numbers are reported',()=>{
  for(const [text,want] of [['Meet at 5 PM',[['time','17:00']]],['Meet at 10.30 am',[['time','10:30']]],['Come at 12 a.m. today',[['time','00:00']]],['शाम 5 बजे आइए',[['time','17:00']]],
    ['Due 15 Jan',[['date','01-15']]],['Due Jan 15th',[['date','01-15']]],['15 జనవరి లోపు',[['date','01-15']]],['Due 3rd of April 2027',[['date','2027-04-03']]],
    ['Loan of ₹1.5 lakh',[['currency','150000']]],['₹2 crore 50 lakh',[['currency','25000000']]],['5 thousand rupees',[['currency','5000']]],['Pay ₹99 and 50 paise',[['currency','99.5']]],
    ['IFSC SBIN0001234',[['code','SBIN0001234']]],['Car TS09AB1234',[['code','TS09AB1234']]],['Pay ₹1,500.Thanks',[['currency','1500']]],['₹2k',[]],['31 Feb',[]],['15 days left',[]]])assert.deepEqual(found(text),want,text);
  assert.deepEqual(skipped('Token 7, pay ₹1,500 within 2 days'),['7','2']);assert.deepEqual(skipped('Pay ₹2k'),['2k']);assert.deepEqual(skipped('Due 31/02/2027'),['31/02/2027']);assert.deepEqual(skipped('OTP 000194'),[]);
});
test('correct speech written another way is not a false alarm, and real changes are caught',()=>{
  const status=(text,heard)=>compare(detect(text),heard).map(d=>d.status).join();
  for(const [text,heard] of [['Pay ₹99.50','Pay 99 rupees and 50 paise'],['Pay ₹99.50','pay ninety nine rupees and fifty paise'],['Meet at 11:45 PM','meet at eleven forty five PM'],['Meet at 5 PM','meet at five p.m.'],['Meet at 5 PM','Meet at 5:00 PM'],
    ['Loan ₹1,50,000','Loan 1.5 lakh rupees'],['Loan ₹1.5 lakh','Loan one lakh fifty thousand rupees'],['Due 15 Jan','Due January 15'],['Due 15 Jan','Due 15 January 2027'],['IFSC SBIN0001234','IFSC S B I N 0001234']])assert.equal(status(text,heard),'ok',text+' <- '+heard);
  for(const [text,heard] of [['Meet at 5 PM','Meet at 5 AM'],['शाम 5 बजे आइए','5 बजे आइए'],['Pay ₹99.50','Pay 99 rupees'],['Loan ₹1.5 lakh','Loan 1.5 crore rupees'],['Due 15 Jan','Due 16 January'],['IFSC SBIN0001234','IFSC SBIN001234']])assert.equal(status(text,heard),'changed',text+' <- '+heard);
  assert.equal(status('IFSC SBIN0001234','IFSC is something'),'unread');assert.equal(status('Loan ₹1.5 lakh','Loan 2 lakh 3 lakh'),'unread');
  const item={language:'hi-IN',text:'ट्रेन 5 PM पर है',details:detect('ट्रेन 5 PM पर है')};assert.equal(suggestFix(item).text,'ट्रेन शाम 5 बजे पर है');assert.equal(evaluate(item,suggestFix(item).text).matched,true);
});
test('deleting batches removes a pasted message only after its last use',async()=>{
  const w=benchmark(settings({ENABLE_LIVE_API:'true',SARVAM_API_KEY:'mock'}),async()=>({audio:'YXVkaW8=',transcript:'1234567890'}),{path:':memory:',env:{}}),send=()=>w.checkMessage({text:'Asha, account 1234567890',language:'en-IN',confirm:true});
  const done=async b=>{for(let i=0;i<200&&b.state!=='finished';i++)await new Promise(r=>setTimeout(r,2));return b;},kept=()=>JSON.stringify(w.catalog()).includes('Asha');
  try{const first=await done(send()),second=await done(send());w.purge({id:first.id,confirm:true});assert.equal(kept(),true);w.purge({id:second.id,confirm:true});assert.equal(kept(),false);assert.equal(w.catalog().cases.length,123);await done(send());assert.equal(kept(),true);}finally{w.close();}
});
test('transcripts that disagree ask for a listener instead of blaming the voice',()=>{
  const item={details:detect('Account 1200000345, pay ₹1,500')},t=(a,b)=>({transcript:'account '+a+' pay ₹1500',second:{verbatim:'account '+b+' pay ₹1500'}}),level=(...x)=>summarize(item,x).map(d=>d.level).join();
  assert.equal(level(t('1200000345','120000345')),'listener,clear');assert.equal(level(t('120000345','1200000345')),'listener,clear');
  assert.equal(level(t('120000345','120000345')),'risky,clear');assert.equal(level(t('1200000345','1200000345')),'clear,clear');assert.equal(level({transcript:'account 120000345 pay ₹1500'}),'risky,clear');
  assert.equal(summarize(item,[t('1200000345','120000345')])[0].disputed,1);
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
test('drafted messages use structured output and drop anything that cannot be checked',async()=>{
  const cfg=settings({ENABLE_LIVE_API:'true',SARVAM_API_KEY:'secret-key'});let sent;
  const reply=content=>async(url,o)=>{sent={url,body:JSON.parse(o.body)};return Response.json({choices:[{message:{content}}]});},ask=request=>draftMessages({industry:'bank',language:'te-IN'},cfg,request);
  const good='మీ ఖాతా 1200000345. బిల్లు ₹1,500.';
  assert.deepEqual(await ask(reply(JSON.stringify({messages:[good,good,'Your bill is ₹1,500','మీ బిల్లు 15/08/2024 లోపు','నమస్కారం',7,'మీ OTP 000194 '+'అ'.repeat(500)]}))),{messages:[good]});
  assert.equal(sent.url,'https://api.sarvam.ai/v2/chat/completions');assert.equal(sent.body.model,'sarvam-105b');assert.equal(sent.body.response_format.json_schema.strict,true);assert.equal(sent.body.reasoning_effort,null);assert.ok(!JSON.stringify(sent.body).includes('secret-key'));
  assert.match((await ask(reply(null))).error,/not readable|Try again/);assert.match((await ask(reply('not json'))).error,/not readable/);assert.match((await ask(reply('{"messages":["hello"]}'))).error,/No usable/);
  assert.match((await ask(async()=>new Response('secret-key',{status:402}))).error,/credit balance/);
});
test('drafting needs confirmation, valid choices and room in the credit limit',async()=>{
  const cfg=settings({ENABLE_LIVE_API:'true',SARVAM_API_KEY:'mock'});let calls=0;
  const w=benchmark(cfg,async()=>({}),{path:':memory:',env:{DAILY_CREDIT_LIMIT:'1',CREDITS_PER_RUN_CAP:'1'},write:async()=>{calls++;return {messages:['x']};}}),ok={industry:'bank',language:'te-IN',confirm:true};
  try{
    for(const bad of [{...ok,confirm:false},{...ok,industry:'constructor'},{...ok,language:'xx'}])await assert.rejects(w.draft(bad));
    assert.equal(calls,0);assert.deepEqual(await w.draft(ok),{messages:['x']});await assert.rejects(w.draft(ok),/Daily credit/);assert.equal(calls,1);
  }finally{w.close();}
});
