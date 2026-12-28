// Usage: node devices/test-tv-web.cjs build/web-<id>/app [silent-sample.mp4]
const {chromium,webkit}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path'),fs=require('node:fs'),http=require('node:http')
const root=path.resolve(process.argv[2]),sample=process.argv[3]
const output=fs.mkdtempSync(path.resolve('build','tv-web-test-'))
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.wasm':'application/wasm','.png':'image/png','.mp4':'video/mp4'}
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost')
 let name=decodeURIComponent(url.pathname.slice('/ISKRA/'.length))
 if(!name||name.endsWith('/'))name+='index.html'
 const video=sample&&name==='sample.mp4'
 const file=video?path.resolve(sample):path.resolve(root,name)
 if(!url.pathname.startsWith('/ISKRA/')||!video&&!file.startsWith(root+path.sep)||!fs.statSync(file,{throwIfNoEntry:false})?.isFile()){
  res.writeHead(404);return res.end()
 }
 const size=fs.statSync(file).size
 let start=0,end=size-1
 const range=/^bytes=(\d+)-(\d*)$/.exec(req.headers.range||'')
 if(range){
  start=+range[1];if(range[2])end=Math.min(end,+range[2])
  res.setHeader('Content-Range','bytes '+start+'-'+end+'/'+size)
 }
 res.writeHead(range?206:200,{'Content-Type':mime[path.extname(file)]||'application/octet-stream','Accept-Ranges':'bytes','Content-Length':end-start+1})
 fs.createReadStream(file,{start,end}).pipe(res)
})
async function check(browser,base,engine){
 const errors=[]
 const page=await browser.newPage({locale:'ru-RU',viewport:{width:1280,height:720},userAgent:engine==='chrome'?'Mozilla/5.0 (Linux; Android 11; Android TV) AppleWebKit/537.36 Chrome/119.0.0.0 Safari/537.36':undefined})
 page.setDefaultTimeout(14000)
 page.on('pageerror',e=>errors.push(e.message.slice(0,120)))
 await page.route('**/*',route=>{
  const url=new URL(route.request().url())
  return url.origin===new URL(base).origin||['blob:','data:'].includes(url.protocol)?route.continue():route.abort()
 })
 const shot=id=>page.screenshot({path:path.join(output,engine+'-'+id+'.png'),fullPage:true})
 const key=k=>page.keyboard.press(k)
 const focus=()=>page.evaluate(()=>document.activeElement.id)
 const fit=async()=>{
  const d=await page.evaluate(()=>[document.documentElement.scrollWidth-innerWidth,document.documentElement.scrollHeight-innerHeight])
  assert.ok(d[0]<=1&&d[1]<=2,'Clipped layout: '+d)
 }
 try{
  await page.goto(base+'tv/')
  assert.equal(await focus(),'play')
  await page.waitForFunction(()=>document.querySelector('#start figure img').naturalWidth>0)
  const pixels=await page.evaluate(()=>{
   const img=document.querySelector('#start figure img'),c=document.createElement('canvas')
   c.width=c.height=246
   const ctx=c.getContext('2d');ctx.drawImage(img,0,0,246,246)
   return Array.from(ctx.getImageData(0,0,246,246).data)
  })
  assert.equal(require('jsqr')(new Uint8ClampedArray(pixels),246,246)?.data,'https://cyberrat-blip.github.io/ISKRA/tv/#install')
  for(const [width,height] of [[1920,1080],[1280,720],[854,480],[640,360]]){
   await page.setViewportSize({width,height})
   await fit()
   if(width===1280)await shot('start')
   await key('ArrowRight');assert.equal(await focus(),'setup')
   await key('Enter')
   await page.waitForSelector('#install:visible')
   if(width===854)await shot('install')
   await fit()
   await key('ArrowLeft')
   await key('ArrowLeft')
   assert.ok(await page.locator('#phone').isVisible())
   await fit()
   await key('ArrowRight');assert.ok(await page.locator('#usb').isVisible())
   await key('ArrowDown');assert.equal(await focus(),'apk')
   assert.match(await page.locator('#apk').getAttribute('href'),/^https:\/\/github.com\/CyberRat-blip\/ISKRA\/releases\/download\/v(\d+\.\d+\.\d+)\/ISKRA-TV-\1\.apk$/)
   await key('ArrowRight');assert.equal(await focus(),'server')
   await key('Escape');await page.waitForSelector('#start:visible')
   assert.equal(await focus(),'play')
  }
  await page.setViewportSize({width:390,height:844})
  await page.goto(base+'tv/#install')
  await page.waitForSelector('#apk:visible')
  await shot('phone')
  await fit()
  console.log(engine,'TV installer, phone, QR and remote OK')
  await page.setViewportSize({width:1280,height:720})
  if(engine==='chrome'){
   // Validate the paths that cannot rely on newer Chromium built-ins.
   await page.addInitScript(()=>{
    delete Object.hasOwn
    delete Array.prototype.at
    delete String.prototype.replaceAll
    delete Promise.allSettled
    delete Promise.any
    delete AbortSignal.timeout
    delete crypto.__proto__.randomUUID
   })
  }
  await page.addInitScript(()=>{
   localStorage.setItem('cinema-v2-local',JSON.stringify({history:[{id:7001,title:'Тестовый фильм',media_type:'movie',source:'tmdb'}]}))
  })
  await page.goto(base+'tv/')
  await key('Enter')
  await page.waitForURL(base+'?tv')
  await page.waitForSelector('#cinema .tools',{timeout:26000})
  await page.waitForSelector('#dawn',{state:'detached'})
  await page.waitForFunction(()=>document.activeElement.closest('#cinema'))
  assert.equal(await page.evaluate(()=>'ё.ё'.replaceAll('ё','е').replaceAll('.','-')+['X','T'].at(-1)),'е-еT')
  assert.deepEqual(await page.evaluate(()=>[window.iskraPlatform,window.iskraPWA,window.iskraWebBuild]),['tv',true,true])
  await shot('home')
  const before=await page.evaluate(()=>document.activeElement.outerHTML.slice(0,120))
  await key('ArrowRight')
  assert.notEqual(await page.evaluate(()=>document.activeElement.outerHTML.slice(0,120)),before)
  await page.locator('.tools [data-go=devices]').click()
  await page.waitForSelector('[data-mobile-code]')
  assert.equal(await page.locator('[data-scan],.ipEntry').count(),0)
  await shot('pair')
  await page.evaluate(()=>window.dispatchEvent(new KeyboardEvent('keydown',{keyCode:10009,bubbles:true,cancelable:true})))
  await page.waitForSelector('dialog[open]',{state:'detached'})
  await page.locator('nav [data-go=media]').click()
  await page.locator('.tile[data-key="movie_7001"] .tileOpen').first().click()
  await page.locator('.filmHero [data-go=play]').first().click()
  await page.waitForSelector('[data-pick=url]')
  await shot('sources')
  if(sample){
   await page.locator('[data-pick=url]').click()
   await page.locator('.pocketForm input[type=url]').fill(base+'sample.mp4')
   await page.locator('.pocketForm [data-play]').click()
   await page.waitForFunction(()=>Array.from(document.querySelectorAll('video')).some(v=>v.currentTime>0.2&&!v.paused))
   await shot('video')
  }
  assert.deepEqual(errors,[])
  console.log(engine,'Web TV, navigation, pairing form and video sources OK')
 }catch(e){
  console.error(engine,page.url(),errors,await page.locator('body').innerText({timeout:1500}).then(t=>t.slice(0,300)).catch(()=>'?'))
  await shot('error').catch(()=>{})
  throw e
 }finally{await page.close()}
}
async function main(){
 console.log(output)
 const base='http://127.0.0.1:'+server.address().port+'/ISKRA/'
 for(const engine of ['chrome','webkit']){
  const browser=await (engine==='chrome'?chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.CHROME,args:['--mute-audio']}):webkit.launch({headless:true}))
  try{await check(browser,base,engine)}finally{await browser.close()}
 }
}
server.listen(0,'127.0.0.1',()=>main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close()))
