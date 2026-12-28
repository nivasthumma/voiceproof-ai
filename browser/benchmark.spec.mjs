import {test,expect} from '@playwright/test';
import {once} from 'node:events';
import {readFileSync} from 'node:fs';
import {makeServer,settings} from '../server.mjs';

test('preview, confirm, investigate, listen and annotate a mocked paid batch',async({page,context})=>{
  let calls=0;
  const audio=readFileSync(new URL('../public/practice.wav',import.meta.url)).toString('base64');
  const srv=makeServer(settings({ENABLE_LIVE_API:'true',SARVAM_API_KEY:'test-only'}),async url=>{
    calls++;
    return Response.json(url.endsWith('text-to-speech')?{audios:[audio]}:{transcript:'15000'});
  },{path:':memory:',env:{}});
  srv.listen(0,'127.0.0.1');await once(srv,'listening');
  try{
    await page.goto('http://127.0.0.1:'+srv.address().port+'/benchmarks');
    await expect(page.locator('#count')).toHaveText('123 of 123 cases');
    await page.locator('#query').fill('te-01');await page.locator('#preview').click();
    await expect(page.locator('#estimate')).toContainText('1 generations');expect(calls).toBe(0);
    await page.locator('#start').click();
    await page.locator('#flags button').first().click();
    await expect(page.locator('#evidence')).toContainText('Expected: 1500');expect(calls).toBe(2);
    const opened=context.waitForEvent('page');await page.getByRole('button',{name:'Start blind review'}).click();
    const listener=await opened;
    await expect(listener.locator('#listenerTitle')).toHaveText('What detail did you hear?');
    await listener.locator('audio').evaluate(a=>a.play());await expect(listener.locator('#amount')).toBeEnabled({timeout:15000});
    await listener.locator('#amount').fill('1500');await listener.locator('#submit').click();
    await expect(listener.locator('#saved')).toBeVisible();
    // This button closes its own tab, so the click may reject. The close event is the assertion.
    const closed=listener.waitForEvent('close');await listener.locator('#return').click().catch(()=>{});await closed;
    await expect(page.locator('#evidence')).toContainText('Listeners: 1500');
    await page.locator('#evidence select').selectOption('Pending investigation');await page.getByRole('button',{name:'Save annotation'}).click();
    await expect(page.locator('#evidence')).toContainText('Review history: Pending investigation');
    await page.reload();await page.locator('#flags button').first().click();await expect(page.locator('#evidence')).toContainText('Listeners: 1500');
  }finally{srv.close();srv.closeAllConnections();}
});

