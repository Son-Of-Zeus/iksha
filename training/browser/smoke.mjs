import {chromium} from 'playwright-core';
const b=await chromium.launch({channel:'chrome',headless:true,chromiumSandbox:true});
try {
const page=await b.newPage();
page.on('pageerror',e=>console.log('ERROR',e.message));
page.on('console',m=>console.log(m.text().slice(0,480)));
await page.goto('http://127.0.0.1:4179/');
await page.waitForEvent('console',{predicate:m=>/^(RESULT|FAILED)/.test(m.text()),timeout:120000});
}finally{await b.close()}
