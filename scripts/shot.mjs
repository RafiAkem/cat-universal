// Usage: node scripts/shot.mjs <url> <out.png> <width> <height> [scale]
import {chromium} from 'playwright'
const [,,url,out,w,h,s]=process.argv,b=await chromium.launch({executablePath:process.env.CHROME||undefined})
const p=await b.newPage({viewport:{width:+w,height:+h},deviceScaleFactor:+(s||1)});await p.goto(url);await p.screenshot({path:out});await b.close()
