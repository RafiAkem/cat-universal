// Browser checks against the production build with a fake AI server.
import http from 'http'
import fs from 'fs'
import assert from 'assert'
import {spawn} from 'child_process'
import {chromium} from 'playwright'
// Fake AI: replies are queued per test, requests are recorded
const queue=[],seen=[]
const ai=http.createServer((q,s)=>{let b='';q.on('data',d=>b+=d);q.on('end',()=>{seen.push({auth:q.headers.authorization,body:JSON.parse(b)});const r=queue.shift()??{status:500};s.writeHead(r.status??200,{'content-type':'application/json'});s.end(JSON.stringify({choices:[{message:{content:r.content}}]}))})}).listen(0,'127.0.0.1')
await new Promise(r=>ai.once('listening',r))
const port=4300+Math.floor(Math.random()*500),base=`http://127.0.0.1:${port}/`
const app=spawn('node',['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{env:{...process.env,AI_API_KEY:'test-key',AI_BASE_URL:`http://127.0.0.1:${ai.address().port}`,AI_MODEL:'fake',AI_DAILY_LIMIT:'14'},stdio:['ignore','ignore','inherit']})
process.on('exit',()=>app.kill())
for(let i=0;i<60;i++){try{if((await fetch(base)).ok)break}catch{}await new Promise(r=>setTimeout(r,250))}
const b=await chromium.launch({executablePath:process.env.CHROME||undefined,args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}),errors=[]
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
// The plain verdict beside the jumpers, for people who do not read the graph
const says=()=>p.locator('.result b').textContent();assert.equal(await says(),'Pengaturan ini cocok');await p.locator('[aria-label^=JP3] button[aria-pressed=false]').click();assert.equal(await says(),'Pengaturan ini belum cocok');assert.match(await p.locator('.result').textContent(),/Lepas JP3/);await p.getByRole('button',{name:'Kembalikan'}).click();assert.equal(await says(),'Pengaturan ini cocok');await p.getByRole('button',{name:'Tunjukkan JP1 di papan'}).click();assert.equal(await p.locator('#part-list').inputValue(),'JP1');console.log('ok verdict and showing a jumper on the board')
const m=await open(390,844,'?radio=yaesu6');await m.waitForTimeout(500);const wide=()=>m.evaluate(()=>document.documentElement.scrollWidth-innerWidth);assert.equal(await wide(),0,'mobile overflow');await m.screenshot({path:'.shots/phone.png',fullPage:true});console.log('ok mobile')
const px=()=>m.evaluate(()=>parseFloat(getComputedStyle(document.body).fontSize)),small=await px();await m.getByRole('button',{name:'Tulisan sangat besar'}).click();assert(await px()>small*1.3);assert.equal(await wide(),0,'overflow with large text');await m.reload();await m.waitForSelector('[data-testid=cmd]');assert(await px()>small*1.3,'text size is remembered');await m.screenshot({path:'.shots/phone-large.png',fullPage:true});console.log('ok large text')
// Manual reader
const manual='ACC connector. TTL level. Negative logic. 9600 bps, 8N2.\nPin 1 GND ground.\nPin 2 TXD output to the computer.\nPin 3 RXD input from the computer.\nPin 4 PTT, ground to transmit.'
const pin=(n,role,label,quote)=>({pin:n,role,label,direction_stated:true,quote})
const good={radio:'Radio Uji',plug:'DIN 6 pin',pins:[pin(1,'ground','GND','Pin 1 GND ground'),pin(2,'data_from_radio','TXD','Pin 2 TXD output to the computer'),pin(3,'data_to_radio','RXD','Pin 3 RXD input from the computer'),pin(4,'ptt_input','PTT','Pin 4 PTT, ground to transmit')],pin_numbers_printed:true,socket_purpose:'control',level:'ttl_5v',level_quote:'TTL level',logic:'inverted',logic_quote:'Negative logic',wiring:'two_wire',baud:9600,baud_quote:'9600 bps',format:'8N2'}
const reply=x=>({content:'```json\n'+JSON.stringify(x)+'\n```'})
const a=await open(1280,900);const other=()=>a.locator('.radios label',{hasText:'Radio lain'}).click(),ask=async x=>{await a.fill('#manual',x);await a.getByRole('button',{name:'Baca manual'}).click()}
await other();await ask('Interface untuk Yaesu FT-857, ada PTT');await a.waitForFunction(()=>document.querySelector('[data-testid=radio]')?.textContent==='00 00 00 00 03');assert.equal(seen.length,0);console.log('ok built-in match without AI')
await other();await a.fill('#manual','');await a.getByRole('button',{name:'Baca manual'}).click();assert.match(await a.locator('.reader [role=alert]').textContent(),/Tulis tipe radio/);await ask('Alinco DX-SR8');await a.locator('.reader [role=alert]').waitFor();assert.match(await a.locator('.reader [role=alert]').textContent(),/belum ada di daftar/);assert.equal(seen.length,0);console.log('ok unknown model asks for manual')
queue.push({content:'sorry'},reply(good));await ask(manual);await a.getByTestId('found').waitFor()
assert.equal(seen.length,2);assert.equal(seen[0].auth,'Bearer test-key');assert(await a.getByRole('button',{name:'Centang semua dulu'}).isDisabled())
await a.screenshot({path:'.shots/reader.png',fullPage:false})
for(const c of await a.locator('.fact input').all())await c.check()
await a.getByRole('button',{name:'Pakai setting ini'}).click();await a.waitForSelector('[data-testid=cmd]',{timeout:20000});assert.deepEqual(await read(a),['55 00 A3 0F 03','Perintah terbaca','01 40 74 00 C1','Jawaban terbaca'])
assert.deepEqual(await a.locator('.pins tbody tr').evaluateAll(r=>r.map(x=>x.innerText.split('\t').slice(0,2).map(y=>y.trim()).join('='))),['GND=Pin 1','DATA OUT=Pin 2','DATA IN=Pin 3','PTT=Pin 4']);console.log('ok manual to live simulation, after one bad reply')
await a.waitForTimeout(400);await a.screenshot({path:'.shots/custom.png'})
await a.locator('[aria-label^=JP2] button[aria-pressed=false]').click();await a.waitForFunction(()=>document.querySelector('[data-testid=reply]')?.textContent==='Jawaban tidak terbaca',null,{timeout:20000});console.log('ok wrong jumper fails live')
await other();queue.push(reply({...good,logic_quote:'Data lines are inverted'}));await ask(manual);await a.getByText('Belum bisa dipakai').waitFor();assert.equal(await a.locator('.fact input').count(),0);assert.equal(await a.getByRole('button',{name:'Pakai setting ini'}).count(),0);console.log('ok invented quote is blocked')
await a.setInputFiles('#photo','.shots/kenwood.png');await a.getByRole('button',{name:'Hapus foto kenwood.png'}).click();assert.equal(await a.locator('.photos li').count(),0);await a.setInputFiles('#photo','.shots/icom.png');await a.fill('#manual','');queue.push(reply(good));await a.getByRole('button',{name:'Baca manual'}).click();await a.getByText('Cocokkan dengan manual').waitFor();assert.match(seen.at(-1).body.messages[1].content[1].image_url.url,/^data:image\/jpeg;base64,/);console.log('ok photo upload')
const post=(u,b)=>fetch(base+'api/'+u,{method:'POST',body:typeof b==='string'?b:JSON.stringify(b)}).then(r=>r.status)
assert.equal(await post('simulate',{baud:9600,inverted:true,oneWire:false,jumpers:[1,1,0,'1;x']}),400);assert.equal(await post('simulate',{baud:1,inverted:true,oneWire:false,jumpers:[1,1,0,1]}),400);assert.equal(await post('profile','{'),400);assert.equal(await post('profile',{text:'x'.repeat(30001)}),400);assert.equal(await post('profile',{images:['http://169.254.169.254/']}),400);assert.equal(await post('profile','x'.repeat(9_100_000)),400);for(let i=0;i<10;i++){await post('profile','x'.repeat(9_100_000));assert.equal(await post('profile','{'),400)}console.log('ok bad input rejected')
queue.push({status:402});assert.equal(await post('profile',{text:manual}),502);let last=0;for(let i=0;i<12;i++){queue.push(reply(good));last=await post('profile',{text:manual})}assert.equal(last,429);console.log('ok upstream error and rate limit')
const from=ip=>fetch(base+'api/profile',{method:'POST',headers:{'x-real-ip':ip},body:JSON.stringify({text:manual})});let capped=null;for(let i=0;i<8&&!capped;i++){queue.push(reply(good));const r=await from('10.0.0.'+i);if(r.status===429)capped=(await r.json()).error}assert.match(capped??'',/hari ini/);console.log('ok daily budget across visitors')
const am=await open(390,844);await am.locator('.radios label',{hasText:'Radio lain'}).click();assert.equal(await am.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);await am.screenshot({path:'.shots/reader-phone.png',fullPage:true})
// The 422 and 4xx probes above log expected network errors
assert.deepEqual(errors.filter(e=>!/422/.test(e)),[]);console.log('all passed');await b.close();ai.close();app.kill()
