import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {once} from 'node:events';
import {makeServer,settings} from '../server.mjs';
const audio=readFileSync(new URL('../public/practice.wav',import.meta.url)).toString('base64');
async function serve(transcript,run){
  const server=makeServer(settings({ENABLE_LIVE_API:'true',SARVAM_API_KEY:'test'}),async url=>Response.json(url.endsWith('text-to-speech')?{audios:[audio]}:{transcript}),{path:':memory:',env:{}});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  try{await run('http://127.0.0.1:'+server.address().port);}finally{server.close();server.closeAllConnections();}
}
test('custom time prompt is validated, scored and reviewed as a typed value',async({page,context})=>{
  await serve('Your train leaves at 11:45 PM.',async base=>{
    page.on('dialog',d=>d.accept());
    await page.goto(base);await page.locator('.more summary').click();await page.locator('#create').click();await page.locator('#language').selectOption('en-IN');
    await page.locator('#customEditor summary').click();await page.locator('#customType').selectOption('time');
    await page.locator('#customText').fill('Your train leaves at 11:45 PM.');await page.locator('#customExpected').fill('late');
    await page.locator('#addPrompt').click();await expect(page.locator('#message')).toContainText('11:45 PM or 23:45');
    await page.locator('#customExpected').fill('11:45 PM');await page.locator('#addPrompt').click();
    await expect(page.locator('#prompt mark')).toHaveText('11:45 PM');await expect(page.locator('#message')).toBeHidden();
    await page.locator('#generate').click();await expect(page.locator('#asr')).toHaveText('23:45');
    const opened=context.waitForEvent('page');await page.locator('#start').click();const listener=await opened;
    await expect(listener.locator('#listenerTitle')).toHaveText('What detail did you hear?');
    await listener.locator('audio').evaluate(a=>a.play());await expect(listener.locator('#amount')).toBeEnabled({timeout:15000});
    await listener.locator('#amount').fill('23:45');await listener.locator('#submit').click();
    await expect(page.locator('#outcome')).toHaveText('Values agree');await expect(page.locator('#human')).toHaveText('23:45');
    const file=page.waitForEvent('download');await page.locator('#export').click();
    const report=JSON.parse(readFileSync(await (await file).path(),'utf8'));
    expect(report.transcriptValue).toBe('23:45');expect(report.reviews).toEqual(['23:45']);expect(report.currency).toBeUndefined();
  });
});
test('shared summary is readable on a phone and its link can be revoked',async({page,context})=>{
  await serve('15000',async base=>{
    page.on('dialog',d=>d.accept());
    const post=(action,data)=>page.request.post(base+'/api/bench/'+action,{headers:{origin:base},data});
    const plan=await (await post('preview',{ids:['te-01'],profiles:['baseline'],repetitions:1,concurrency:1})).json();await post('start',{id:plan.id,confirm:true});
    await expect.poll(async()=>(await (await page.request.get(base+'/api/bench')).json()).batches[0].state).toBe('finished');
    await page.goto(base+'/insights');await expect(page.locator('#invitations')).toHaveText('No open links.');
    await page.locator('#share').click();await expect(page.locator('#link')).toBeVisible();const link=await page.locator('#link').getAttribute('href');
    const guest=await context.newPage();await guest.goto(link);
    await expect(guest.locator('#title')).toHaveText('Benchmark report');
    await expect(guest.getByRole('region',{name:'Languages'})).toContainText('Telugu');await expect(guest.getByRole('region',{name:'Languages'})).toContainText('0% (0/1)');
    await expect(guest.locator('pre')).toHaveCount(0);
    expect(await guest.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await guest.screenshot({path:test.info().outputPath('report.png'),fullPage:true});
    await page.locator('#closeDialog').click();await expect(page.locator('#invitations')).toContainText('Benchmark summary');
    await page.locator('#invitations button').click();await expect(page.locator('#invitations')).toHaveText('No open links.');
    await guest.reload();await expect(guest.locator('#guide')).toContainText('unavailable');
  });
});
test('listening session settles a finding from one link per listener',async({page,context})=>{
  await serve('000001942',async base=>{
    const post=(action,data)=>page.request.post(base+'/api/bench/'+action,{headers:{origin:base},data});
    const plan=await (await post('preview',{ids:['te-b03'],profiles:['configured'],repetitions:2,concurrency:2})).json();await post('start',{id:plan.id,confirm:true});
    await expect.poll(async()=>(await (await page.request.get(base+'/api/bench')).json()).batches[0].state).toBe('finished');
    await page.goto(base+'/findings');await expect(page.locator('#cases h2')).toHaveText('1. Phone number: 1 digit missing');await expect(page.locator('.verdict')).toHaveText('Needs listeners');
    for(let n=0;n<2;n++){
      await page.locator('#session').click();await expect(page.locator('#link')).toBeVisible();const href=await page.locator('#link').getAttribute('href');
      const guest=await context.newPage();await guest.goto(href);await expect(guest.locator('#title')).toHaveText('Clip 1 of 1');await expect(guest.locator('body')).not.toContainText('1942');
      await guest.locator('audio').evaluate(a=>a.play());await expect(guest.locator('#submit')).toBeEnabled({timeout:15000});
      await guest.locator('#answer').fill('00000 01942');await guest.locator('#submit').click();await expect(guest.locator('#title')).toHaveText('Thank you for listening');await guest.close();
      await page.reload();
    }
    await expect(page.locator('.verdict')).toHaveText('Problem is in the transcription (2 listeners agree)');
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
  });
});
test('published finding becomes a public challenge with a reveal',async({page,context})=>{
  await serve('000001942',async base=>{
    page.on('dialog',d=>d.accept());
    const post=(action,data)=>page.request.post(base+'/api/bench/'+action,{headers:{origin:base},data});
    const plan=await (await post('preview',{ids:['te-b03'],profiles:['configured'],repetitions:1,concurrency:1})).json();await post('start',{id:plan.id,confirm:true});
    await expect.poll(async()=>(await (await page.request.get(base+'/api/bench')).json()).batches[0].state).toBe('finished');
    await page.goto(base+'/findings');await expect(page.locator('.fix')).toContainText('Not tested yet');
    await page.getByRole('button',{name:'Publish as public challenge'}).click();await expect(page.getByRole('button',{name:'Remove from public challenge'})).toBeVisible();
    await page.getByRole('button',{name:'Test this fix with 3 takes'}).click();await expect(page.locator('.fix')).toContainText('0 of 3 fresh takes came back correct');
    const guest=await context.newPage();await guest.goto(base+'/demo');
    await expect(guest.locator('#title')).toHaveText('Can you catch what the AI voice got wrong?');await expect(guest.locator('body')).not.toContainText('1942');
    await guest.locator('audio').evaluate(a=>a.play());await expect(guest.locator('#submit')).toBeEnabled({timeout:15000});
    await guest.locator('#answer').fill('000001942');await guest.locator('#submit').click();
    await expect(guest.locator('#title')).toHaveText('You heard something different');await expect(guest.locator('.reveal')).toContainText('Correct value: 0000001942');
    expect(await guest.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await guest.screenshot({path:test.info().outputPath('challenge.png'),fullPage:true});
  });
});
test('check my message shows a risky detail, then proves safer wording',async({page})=>{
  const speech=[];
  const server=makeServer(settings({ENABLE_LIVE_API:'true',SARVAM_API_KEY:'test'}),async(url,o)=>{
    if(url.endsWith('text-to-speech')){speech.push(JSON.parse(o.body).text);return Response.json({audios:[audio]});}
    if(url.endsWith('systemone'))return Response.json({answers:{same:{noul:.9}}});
    if(url.endsWith('chat/completions'))return Response.json({choices:[{message:{content:JSON.stringify({messages:['మీ ఖాతా 1200000345. బిల్లు ₹1,500.']})}}]});
    return Response.json({transcript:speech.at(-1).includes('సున్నా')?'ఖాతా 1200000345 బిల్లు ₹1,500':'ఖాతా 120000345 బిల్లు ₹1,500'});
  },{path:':memory:',env:{}});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  try{
    page.on('dialog',d=>d.accept());await page.goto('http://127.0.0.1:'+server.address().port+'/');await page.getByRole('link',{name:'Check my message'}).click();
    await page.locator('#language').selectOption('te-IN');await page.locator('#write').click();await page.getByRole('button',{name:'Use this message'}).click();await expect(page.locator('#text')).toHaveValue('మీ ఖాతా 1200000345. బిల్లు ₹1,500.');await expect(page.locator('#language')).toHaveValue('te-IN');await expect(page.locator('#found .chip')).toHaveCount(2);
    await page.locator('#run').click();await expect(page.locator('#result h2').first()).toContainText('Risky',{timeout:15000});
    await expect(page.locator('.detail.risky')).toContainText('120000345 in 3 of 3');await expect(page.locator('.detail.clear')).toContainText('₹1,500');
    await page.getByRole('button',{name:'Test this wording with 3 takes'}).click();await expect(page.locator('#result h2').last()).toHaveText('No problem found in 3 takes',{timeout:15000});
    expect(speech).toHaveLength(6);expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
    await page.screenshot({path:test.info().outputPath('check.png'),fullPage:true});
  }finally{server.close();server.closeAllConnections();}
});
