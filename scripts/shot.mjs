import {createRequire} from 'module'
const {chromium}=createRequire('/home/akem/projects/pcb-ai-demo/')('playwright')
const [,,url,out,w,h,s]=process.argv,b=await chromium.launch({executablePath:process.env.HOME+'/.cache/ms-playwright/chromium_headless_shell-1234/chrome-headless-shell-linux64/chrome-headless-shell'})
const p=await b.newPage({viewport:{width:+w,height:+h},deviceScaleFactor:+(s||1)});await p.goto(url);await p.screenshot({path:out});await b.close()
