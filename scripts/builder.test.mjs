// Usage: node scripts/builder.test.mjs [save|board|help]. Without a part, all three run at the same time.
// Browser checks of the circuit builder against the production build with a fake AI: saving, part info and the PCB editor.
import http from 'http'
import fs from 'fs'
import os from 'os'
import path from 'path'
import assert from 'assert'
import {spawn} from 'child_process'
import {chromium} from 'playwright'
const part=process.argv[2]
if(!part){const codes=await Promise.all(['save','board','help'].map(x=>new Promise(r=>spawn('node',[process.argv[1],x],{stdio:'inherit'}).on('close',r))));process.exit(codes.some(c=>c!==0)?1:0)}
const circuits=JSON.parse(fs.readFileSync('eval/circuits.json','utf8'))
let hold=false,asked=0,advice=[],helped=[]
const ai=http.createServer((q,s)=>{let b='';q.on('data',d=>b+=d);q.on('end',()=>{const say=t=>{s.writeHead(200,{'content-type':'text/event-stream'});s.end('data: '+JSON.stringify({choices:[{delta:{content:t}}]})+'\n\ndata: [DONE]\n\n')},m=JSON.parse(b).messages;if(/arrange parts/.test(m[0].content)){helped.push(JSON.parse(m[1].content));const a=advice.shift();if(a)say(JSON.stringify(a));else{s.writeHead(402);s.end()}return}asked++;s.writeHead(200,{'content-type':'text/event-stream'});if(hold)return;s.end('data: '+JSON.stringify({choices:[{delta:{content:JSON.stringify(circuits.ptt)}}]})+'\n\ndata: [DONE]\n\n')})}).listen(0,'127.0.0.1')
await new Promise(r=>ai.once('listening',r))
const port=5100+Math.floor(Math.random()*300)+{save:0,board:300,help:600}[part],base=`http://127.0.0.1:${port}/`,data=fs.mkdtempSync(path.join(os.tmpdir(),'cat-data-'));let app
// Its own temp folder too: the instant fake AI would spoil the real time estimates
const start=async()=>{app=spawn('node',['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{env:{...process.env,CIRCUIT_AI_API_KEY:'k',CIRCUIT_AI_BASE_URL:`http://127.0.0.1:${ai.address().port}`,CIRCUIT_AI_MODEL:'fake',CIRCUIT_DATA_DIR:data,TMPDIR:data},stdio:['ignore','ignore','inherit']});for(let i=0;i<80;i++){try{if((await fetch(base,{signal:AbortSignal.timeout(3000)})).ok)return}catch{}await new Promise(r=>setTimeout(r,250))}throw new Error('server did not start')}
const stop=()=>new Promise(r=>{app.once('exit',r);app.kill()})
process.on('exit',()=>{app?.kill();fs.rmSync(data,{recursive:true,force:true})})
await start()
const b=await chromium.launch({executablePath:process.env.CHROME||undefined,args:['--use-gl=swiftshader','--enable-unsafe-swiftshader']}),errors=[]
const ctx=await b.newContext({viewport:{width:1280,height:900}}),p=await ctx.newPage();p.on('pageerror',e=>errors.push(e.message))
fs.mkdirSync('.shots',{recursive:true})
const ready=()=>p.getByTestId('result').waitFor({timeout:30000}),verdict=t=>p.waitForFunction(x=>document.querySelector('[data-testid=verdict] b')?.textContent===x,t,{timeout:25000}),GOOD='Susunan ini lolos pemeriksaan',BAD='Susunan ini belum bisa dipakai'
let id='';const make=async()=>{await p.goto(base+'buat');await p.fill('#need','PTT radio lewat optocoupler');await p.getByRole('button',{name:'Buat rangkaian',exact:true}).click();await ready();id=new URL(p.url()).searchParams.get('id')}
// Editor tools
const file=n=>p.request.get(`${base}api/circuit/${id}/${n}`).then(r=>r.text()),svg=p.getByTestId('editor').locator('svg'),box=r=>p.locator(`.item[data-ref=${r}] .shape`).boundingBox(),mid=q=>[q.x+q.width/2,q.y+q.height/2]
const drag=async(r,x,y,hold)=>{const [a,c]=mid(await box(r));await p.mouse.move(a,c);await p.mouse.down();await p.mouse.move((a+x)/2,(c+y)/2);await p.mouse.move(x,y,{steps:4});if(!hold)await p.mouse.up()}
if(part==='save'){
// Saving
await p.goto(base+'buat');await p.fill('#need','PTT radio lewat optocoupler');await p.reload();assert.equal(await p.inputValue('#need'),'PTT radio lewat optocoupler');console.log('ok draft survives a refresh')
await p.getByRole('button',{name:'Buat rangkaian',exact:true}).click();await p.getByTestId('progress').waitFor();await p.waitForFunction(()=>location.search.includes('id='));await p.reload();await ready();assert.equal(asked,1);console.log('ok refresh while it is being made')
await p.reload();await ready();id=new URL(p.url()).searchParams.get('id');await stop();await start();await p.reload();await ready();console.log('ok finished circuit survives a server restart')
await p.goto(base+'buat');await p.getByTestId('saved').getByRole('button').first().click();await ready();assert.equal(new URL(p.url()).searchParams.get('id'),id);console.log('ok earlier circuit opens from the list')
// A restart in the middle of a design says so and keeps the request
hold=true;await p.goto(base+'buat');await p.fill('#need','LED kedip sekali per detik');await p.getByRole('button',{name:'Buat rangkaian',exact:true}).click();await p.getByTestId('progress').waitFor();await p.waitForFunction(()=>location.search.includes('id='));await stop();await start();await p.reload();await p.locator('.problem').waitFor();assert.match(await p.locator('.problem').textContent(),/dimulai ulang/);assert.equal(await p.inputValue('#need'),'LED kedip sekali per detik');console.log('ok interrupted design is explained')
}
if(part==='board'){await make()
// Part info, from the 3D board and from the list
await p.waitForSelector('.canvas canvas');await p.waitForTimeout(800);const view=await p.locator('.canvas canvas').boundingBox();let hits=new Set()
for(let y=.25;y<.8;y+=.06)for(let x=.25;x<.8;x+=.035){await p.mouse.click(view.x+view.width*x,view.y+view.height*y);const v=await p.locator('#part-list').inputValue();if(v)hits.add(v)}
assert(hits.size===7,'3D clicks found only '+[...hits]);await p.selectOption('#part-list','U1');assert.match(await p.getByTestId('part').textContent(),/U1: Optocoupler CNY17-4/);await p.getByRole('button',{name:'Perbesar',exact:true}).click();await p.waitForTimeout(300);await p.locator('.work').screenshot({path:'.shots/info.png'});console.log('ok 3D parts explain themselves',[...hits].join(' '))
// Editor
await svg.scrollIntoViewIfNeeded();await verdict(GOOD);const before=await file('pcb.svg');await p.getByTestId('editor').screenshot({path:'.shots/editor.png'})
let sent=0;p.on('request',r=>r.url().endsWith('/layout')&&sent++)
await drag('R1',...mid(await box('LED1')),true);await verdict(BAD);assert.match(await p.getByTestId('verdict').textContent(),/bertabrakan/);await p.getByTestId('editor').screenshot({path:'.shots/editor-clash.png'});await p.mouse.up();await p.waitForTimeout(1300);assert.equal(sent,0);assert.equal(await file('pcb.svg'),before);console.log('ok a clash shows while dragging, and nothing is sent')
await p.getByRole('button',{name:'Urungkan'}).click();await verdict(GOOD)
await drag('R1',...mid(await box('J2')),false);assert.match(await p.getByTestId('verdict').textContent(),/garis isolasi/);await p.getByRole('button',{name:'Urungkan'}).click();await verdict(GOOD);console.log('ok crossing the isolation line is refused')
const [rx,ry]=mid(await box('R1'));await p.locator('.item[data-ref=R1]').focus();await p.keyboard.press('ArrowDown');await verdict('Posisinya aman');await p.keyboard.press('ArrowDown');await p.waitForTimeout(1500);await p.keyboard.press('ArrowUp');await verdict(GOOD);const after=await file('pcb.svg');assert.notEqual(after,before);assert.notEqual(mid(await box('R1'))[1],ry);console.log('ok a good move is routed, a newer move replaces the old one, and the files follow')
await p.getByRole('button',{name:'Perbesar papan'}).click();await verdict('Posisinya aman');await verdict(GOOD);assert.match(await p.getByTestId('result').textContent(),/59 x 48 mm|x \d+ mm/);await p.reload();await ready();await svg.scrollIntoViewIfNeeded();await verdict(GOOD);assert.notEqual(await file('pcb.svg'),after);await p.getByTestId('editor').screenshot({path:'.shots/editor-moved.png'});console.log('ok changed board survives a refresh')
await p.route('**/layout',r=>r.fulfill({status:422,json:{error:'Jalur tembaga belum bisa dibuat dengan susunan ini.',nets:['PTT']}}));await p.locator('.item[data-ref=R3]').focus();await p.keyboard.press('ArrowRight');await verdict(BAD);assert.match(await p.getByTestId('verdict').textContent(),/macet: PTT/);assert(await p.locator('.stuck').count()>0);await p.unroute('**/layout');await p.getByRole('button',{name:'Urungkan'}).click();await verdict(GOOD);console.log('ok a routing failure names the connection')
const post=b=>fetch(`${base}api/circuit/${id}/layout`,{method:'POST',body:JSON.stringify(b)}).then(r=>r.status);assert.equal(await post({w:55}),400);assert.equal((await fetch(base+'api/circuit/..%2f..%2fetc')).status,404);console.log('ok bad layouts refused')
const m=await b.newPage({viewport:{width:390,height:844}});await m.goto(base+'buat?id='+id);await m.getByTestId('result').waitFor();await m.waitForTimeout(1200);assert.equal(await m.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,'mobile overflow');await m.screenshot({path:'.shots/builder-phone.png',fullPage:true});console.log('ok mobile')
await m.goto(base);await m.waitForSelector('.canvas canvas');await m.waitForTimeout(800);const hv=await m.locator('.canvas canvas').boundingBox(),home=new Set();for(let y=.3;y<.75;y+=.08)for(let x=.1;x<.95;x+=.08){await m.mouse.click(hv.x+hv.width*x,hv.y+hv.height*y);const v=await m.locator('#part-list').inputValue();if(v)home.add(v)}assert(home.size>=12,'home board '+[...home]);await m.selectOption('#part-list','U1');assert.match(await m.getByTestId('part').textContent(),/6N137.*Meneruskan data dari komputer ke radio/);assert.equal(await m.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);const known=JSON.parse(fs.readFileSync('public/data/board.json','utf8')).parts.map(x=>x.n).sort();assert.deepEqual((await m.locator('#part-list option').allTextContents()).slice(1).sort(),known);console.log('ok every part of the CAT board is explained',home.size)
}
if(part==='help'){await make();await verdict(GOOD)
// An odd number of half grid steps once left the editor waiting forever
{const k=(await svg.evaluate(e=>e.getScreenCTM().a));await svg.evaluate(e=>e.scrollIntoView({block:'center'}));await p.waitForTimeout(150);const [a,c]=mid(await box('R3'));await drag('R3',a+.635*k*1.05,c+.635*k*3.05,false);await verdict('Posisinya aman');await verdict(GOOD);console.log('ok a small mouse move finishes')}
// AI helper: the reply is checked, applied changes pass, and people get a suggestion without the AI too
const aid=p.getByTestId('aid'),crash=async()=>{await svg.evaluate(e=>e.scrollIntoView({block:'center'}));await p.waitForTimeout(150);await drag('R1',...mid(await box('LED1')),false);await verdict(BAD)}
await crash();advice=[{why:'x',choice:99,because:'x'},{why:'R1 menimpa LED1, jadi keduanya tidak bisa dipasang.',choice:2,because:'Komponennya tetap dekat.'}];await p.getByRole('button',{name:'Minta saran AI'}).click();await aid.getByText('R1 menimpa LED1').waitFor()
assert.equal(helped.length,2);assert.match(helped[0].problems[0],/bertabrakan/);const said=await aid.textContent();assert(said.includes(helped[0].options[1].change),said);assert(await p.locator('.idea rect').count()>0);await p.getByTestId('editor').screenshot({path:'.shots/aid.png'})
await aid.getByRole('button',{name:'Lihat saran lain'}).click();assert(!(await aid.textContent()).includes(helped[0].options[1].change));await aid.getByRole('button',{name:'Terapkan'}).click();await verdict(GOOD);assert.equal(await aid.count(),0);console.log('ok AI advice is explained, applied and passes the copper check')
await crash();await p.getByRole('button',{name:'Minta saran AI'}).click();await aid.getByText('AI sedang tidak tersedia').waitFor();await aid.getByRole('button',{name:'Terapkan'}).click();await verdict(GOOD);console.log('ok a suggestion works without the AI')
await p.route('**/layout',r=>r.fulfill({status:422,json:{error:'Jalur tembaga belum bisa dibuat dengan susunan ini.',nets:['PTT']}}));await p.locator('.item[data-ref=R3]').focus();await p.keyboard.press('ArrowRight');await verdict(BAD);advice=[{why:'Ruang untuk PTT sempit.',choice:1,because:'Ruangnya lebih lega.'}];await p.getByRole('button',{name:'Minta saran AI'}).click();await aid.getByText('Ruang untuk PTT sempit').waitFor();assert.match(await aid.textContent(),/Perbesar papan/);await p.unroute('**/layout');await aid.getByRole('button',{name:'Terapkan'}).click();await verdict(GOOD);console.log('ok a routing failure gets a roomier board')
}
assert.deepEqual(errors,[]);console.log('all passed: '+part);await b.close();ai.closeAllConnections();ai.close();await stop();process.exit(0)
