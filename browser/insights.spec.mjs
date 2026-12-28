import {test,expect} from '@playwright/test';
import {readFileSync} from 'node:fs';
import {once} from 'node:events';
import {makeServer,settings} from '../server.mjs';
test('dashboard, blind link, feedback and report download from mocked evidence',async({page,context})=>{
  const audio=readFileSync(new URL('../public/practice.wav',import.meta.url)).toString('base64');
  const server=makeServer(settings({ENABLE_LIVE_API:'true',SARVAM_API_KEY:'test'}),async url=>Response.json(url.endsWith('text-to-speech')?{audios:[audio]}:{transcript:'15000'}),{path:':memory:',env:{}});
  server.listen(0,'127.0.0.1');await once(server,'listening');
  try{
    const base='http://127.0.0.1:'+server.address().port;
    const post=(action,body)=>page.request.post(base+'/api/bench/'+action,{headers:{origin:base},data:body});
    const preview=await (await post('preview',{ids:['te-01'],profiles:['baseline','configured'],repetitions:1,concurrency:2})).json();
    await post('start',{id:preview.id,confirm:true});
    await expect.poll(async()=> (await (await page.request.get(base+'/api/bench')).json()).batches[0].state).toBe('finished');
    await page.goto(base+'/insights');await expect(page.locator('#draft')).toContainText('Transcript discrepancy');
    await expect(page.locator('#languageTable')).toContainText('0% (0/2)');
    await page.locator('#invite').click();await expect(page.locator('#link')).toBeVisible();const link=await page.locator('#link').getAttribute('href');const guest=await context.newPage();await guest.goto(link);
    await guest.locator('audio').evaluate(a=>a.play());await expect(guest.locator('#answer')).toBeVisible();
    await guest.locator('#answer').fill('1500');await guest.locator('#submit').click();await expect(guest.locator('#title')).toHaveText('Thank you for listening');
    await page.reload();await expect(page.locator('#languageTable')).toContainText('100% (1/1)');
    const file=page.waitForEvent('download');await page.locator('#csv').click();expect((await file).suggestedFilename()).toContain('.csv');
    await page.locator('#pair').click();await expect(page.locator('#link')).toBeVisible();await guest.goto(await page.locator('#link').getAttribute('href'));await expect(guest.locator('audio')).toHaveCount(2);
  }finally{server.close();server.closeAllConnections();}
});
