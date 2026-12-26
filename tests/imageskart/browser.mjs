// Local Vite production preview only, never the public website.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const origin='http://127.0.0.1:4173';
const browser=await chromium.launch({headless:true,...(process.env.CHROME_BIN ? {executablePath:process.env.CHROME_BIN} : {})});
try {
  const page=await browser.newPage({viewport:{width:1440,height:900},serviceWorkers:'block',locale:'en-US'});
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/pdf-edit/') && r.request().method()==='GET'?r.continue():r.abort());
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(origin+'/pdf-edit/edit');
  await page.locator('input[type=file][accept=".pdf"]').first().setInputFiles('tests/imageskart/sample.pdf');
  const ribbon=page.getByTestId('foxit-ribbon');
  const viewport=page.getByTestId('pdf-zoom-viewport');
  await viewport.locator('canvas').first().waitFor({state:'visible'});
  const button=name=>ribbon.getByRole('button',{name,exact:true});
  const tab=name=>ribbon.getByRole('tab',{name,exact:true}).click();
  const mode=async name=>page.waitForFunction(n=>document.querySelector('[data-testid="pdf-zoom-viewport"]')?.dataset.navigation===n,name);
  await tab('View');
  await button('Zoom In').click();
  await page.waitForFunction(()=>{const v=document.querySelector('[data-testid="pdf-zoom-viewport"]');return v.scrollHeight>v.clientHeight+120});
  await viewport.evaluate(v=>v.scrollTop=0);
  await button('Hand').click();
  await mode('hand');
  const box=await viewport.boundingBox();
  const x=box.x+box.width/2,y=box.y+box.height/2;
  await page.mouse.move(x,y);await page.mouse.down();
  await page.mouse.move(x,y-70,{steps:6});await page.mouse.up();
  assert.ok(await viewport.evaluate(v=>v.scrollTop>35));
  await button('AutoScroll').click();
  await mode('auto');
  await button('Hand').click();
  await mode('hand');
  for(let i=0;i<3;i++){
    await tab('Edit');
    await button('Edit Text').click();
    assert.equal(await viewport.getAttribute('data-navigation'),null);
    assert.equal(await button('Edit Text').getAttribute('aria-pressed'),'true');
    await tab('Home');
    if(i<2)await button('Hand').click();
  }
  await button('Find/Replace').click();
  const search=page.locator('.ik-find-field').first();
  await search.waitFor();
  for(const dark of [false,true]){
    await page.evaluate(d=>document.documentElement.classList.toggle('dark',d),dark);
    await page.waitForTimeout(400);
    const colors=await search.evaluate(el=>{
      const s=getComputedStyle(el);
      return [s.color,getComputedStyle(el,'::placeholder').color,s.backgroundColor,getComputedStyle(document.querySelector('[data-ik-tabs]')).backgroundColor];
    });
    const bg=dark?'rgb(19, 32, 30)':'rgb(255, 255, 255)';
    assert.equal(colors[2],bg);assert.equal(colors[3],bg);
    assert.notEqual(colors[0],bg);assert.notEqual(colors[1],bg);
  }
  await tab('Edit');
  await button('Edit Objects').click();
  const frame=page.frameLocator('[data-ik-objects] iframe');
  await frame.locator('#list').waitFor({state:'visible',timeout:45000});
  const value=await frame.locator('#list option').evaluateAll(options=>options.find(o=>o.text.startsWith('Image '))?.value);
  assert.ok(value);
  await frame.locator('#list').selectOption(value);
  await frame.locator('#more summary').click();
  await frame.locator('[data-op=up]').click();
  const download=page.waitForEvent('download');
  await frame.locator('#save').click();
  const pdf=readFileSync(await (await download).path());
  assert.equal(pdf.subarray(0,5).toString(),'%PDF-');
  assert.ok(!pdf.equals(readFileSync('tests/imageskart/sample.pdf')));
  assert.deepEqual(errors,[]);
  console.log('Production ribbon, pan, mode switch, search themes and object export PASS');
} finally {await browser.close()}
