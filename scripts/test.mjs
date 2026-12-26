// Browser checks against the static build in out/.
import http from 'http'
import fs from 'fs'
import path from 'path'
import assert from 'assert'
import {createRequire} from 'module'
const {chromium}=createRequire(process.env.PLAYWRIGHT_FROM??'/home/akem/projects/pcb-ai-demo/')('playwright')
const type={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.png':'image/png'}
const srv=http.createServer((q,s)=>{let f=path.join('out',decodeURIComponent(q.url.split('?')[0]));if(f.endsWith('/')||f==='out')f=path.join(f,'index.html');fs.readFile(f,(e,b)=>{s.writeHead(e?404:200,{'content-type':type[path.extname(f)]??'application/octet-stream'});s.end(b)})}).listen(0)
const base=`http://localhost:${srv.address().port}/`
const exe=process.env.CHROME??process.env.HOME+'/.cache/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell'
const b=await chromium.launch({executablePath:exe,args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}),errors=[]
const open=async(w,h,q='')=>{const p=await b.newPage({viewport:{width:w,height:h}});p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>m.type()==='error'&&errors.push(m.text()));p.on('response',r=>r.status()>=400&&errors.push(r.status()+' '+r.url()));await p.goto(base+q);await p.waitForSelector('[data-testid=cmd]');await p.waitForSelector('.canvas canvas');return p}
const read=p=>p.evaluate(()=>['radio','cmd','pc','reply'].map(k=>document.querySelector(`[data-testid=${k}]`).textContent))
const want={kenwood:['FA;','FA00007074000;'],yaesu6:['00 00 00 00 FA','01 40 74 00 01'],yaesu8:['00 00 00 00 03','01 40 74 00 01'],icom:['FE FE 58 E0 03 FD','FE FE 58 E0 03 FD FE FE E0 58 03 00 40 07 14 00 FD']}
fs.mkdirSync('.shots',{recursive:true})
const p=await open(1280,900)
for(const [i,id] of Object.keys(want).entries()){await p.locator('.radios label').nth(i).click();await p.waitForFunction(x=>document.querySelector('[data-testid=radio]')?.textContent===x,want[id][0])
  let r=await read(p);assert.deepEqual(r,[want[id][0],'Perintah terbaca',want[id][1],'Jawaban terbaca'],id)
  await p.waitForTimeout(400);await p.locator('.work').screenshot({path:`.shots/${id}.png`})
  for(const [n,k,bad] of [['JP1',1,'Perintah tidak terbaca'],['JP2',3,'Jawaban tidak terbaca']]){await p.locator(`[aria-label^=${n}] button[aria-pressed=false]`).click();r=await read(p);assert.equal(r[k],bad,id+' '+n);await p.getByRole('button',{name:'Kembalikan'}).click();r=await read(p);assert.equal(r[1]+r[3],'Perintah terbacaJawaban terbaca')}
  console.log('ok',id)}
await p.getByRole('button',{name:'Putar',exact:true}).click();await p.waitForTimeout(1500);const v=+await p.locator('.bar input').inputValue();assert(v>50&&v<500,'play position '+v)
await p.waitForFunction(()=>document.querySelector('.status').textContent==='Selesai',null,{timeout:15000});assert.equal((await read(p))[0],want.icom[0]);console.log('ok playback',v)
for(const f of await p.locator('.files a').evaluateAll(a=>a.map(x=>x.href))){const r=await p.request.get(f);assert(r.ok()&&(await r.body()).length>500,f)}console.log('ok downloads')
await p.goto(base+'?radio=yaesu8');await p.waitForFunction(()=>document.querySelector('[data-testid=radio]')?.textContent==='00 00 00 00 03');console.log('ok shared link')
await p.waitForTimeout(500);await p.screenshot({path:'.shots/desk.png',fullPage:true})
const m=await open(390,844,'?radio=yaesu6');await m.waitForTimeout(500);assert.equal(await m.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,'mobile overflow');await m.screenshot({path:'.shots/phone.png',fullPage:true});console.log('ok mobile')
assert.deepEqual(errors,[]);console.log('all passed');await b.close();srv.close()
