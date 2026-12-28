// Usage: node devices/test-tv-web.cjs build/web-<id>/app [silent-sample.mp4]
const {chromium,webkit}=require('playwright')
const assert=require('node:assert/strict')
const path=require('node:path'),fs=require('node:fs'),http=require('node:http')
const root=path.resolve(process.argv[2]),sample=process.argv[3]
const output=fs.mkdtempSync(path.resolve('build','tv-web-test-'))
function checkSession(){
 const script=new (require('node:vm').Script)(fs.readFileSync(path.join(root,'session.js'),'utf8'))
 const session=new Map()
 const sessionStorage={getItem:key=>session.get(key)??null,setItem:(key,value)=>session.set(key,value)}
 function mode(search,userAgent='Desktop'){
  const window={}
  script.runInNewContext({window,URLSearchParams,location:{search,hash:''},navigator:{userAgent},sessionStorage,
   document:{documentElement:{classList:{add(){}}}}})
  return window.iskraPlatform
 }
 assert.equal(mode('?component=main','Android TV'),'tv')
 assert.equal(mode('','Android TV'),'web')
 assert.equal(mode('?component=main','Android TV'),'web')
 session.clear()
 assert.equal(mode('?component=main'),'web')
 session.set('iskra-tv-tab','yes')
 assert.equal(mode('?component=main'),'tv')
 assert.equal(mode(''),'web')
}
async function isolate(page,base,errors,stalled){
 page.on('pageerror',e=>errors.push(e.message.replace(/\?[^\s]+/g,'').slice(0,120)))
 await page.addInitScript(()=>{
  // WebKit bypasses page interception once a service worker controls the tab.
  // Keep catalogue fixtures local, including when a navigation cancels requests.
  const mock=uri=>{
   const url=new URL(uri,location.href)
   if(!/^https?:$/.test(url.protocol)||url.origin===location.origin)return null
   if(url.pathname==='/api/checker')return './mirror-test'
   if(url.hostname.startsWith('geo.'))return './region-test'
   const catalogue=/themoviedb\.org$/.test(url.hostname)||(/^tmdb\./.test(url.hostname)&&url.pathname==='/')
   return catalogue?'./catalogue-test.json':'./offline-test.json'
  }
  const fetch=window.fetch.bind(window),open=XMLHttpRequest.prototype.open
  window.fetch=(uri,opts)=>{
   const route=mock(uri.url||uri)
   if(!route)return fetch(uri,opts)
   const catalogue=route==='./catalogue-test.json'
   return Promise.resolve(new Response(catalogue?'{"results":[],"total_pages":0}':'{}',{
    status:catalogue?200:404,headers:{'Content-Type':'application/json'}
   }))
  }
  XMLHttpRequest.prototype.open=function(method,uri,...rest){
   return open.call(this,method,mock(uri)||uri,...rest)
  }
 })
 await page.route('**/*',route=>{
  const req=route.request(),url=new URL(req.url())
  if(stalled&&/\/(mirror|region)-test$/.test(url.pathname)){
   stalled.add(url.pathname)
   return
  }
  if(url.origin===new URL(base).origin||['blob:','data:'].includes(url.protocol))return route.continue()
  return route.abort()
 })
}
const mime={'.html':'text/html','.js':'application/javascript','.css':'text/css','.svg':'image/svg+xml','.webmanifest':'application/manifest+json','.wasm':'application/wasm','.png':'image/png','.mp4':'video/mp4'}
const server=http.createServer((req,res)=>{
 const url=new URL(req.url,'http://localhost')
 if(url.pathname==='/ISKRA/mirror-test'&&req.method==='POST'){
  let body=''
  req.on('data',chunk=>{body+=chunk})
  req.on('end',()=>res.end(new URLSearchParams(body).get('data')||''))
  return
 }
 if(url.pathname==='/ISKRA/region-test')return res.end('us')
 if(url.pathname==='/ISKRA/catalogue-test.json'||url.pathname==='/ISKRA/offline-test.json'){
  const catalogue=url.pathname==='/ISKRA/catalogue-test.json'
  res.writeHead(catalogue?200:404,{'Content-Type':'application/json'})
  return res.end(catalogue?'{"results":[],"total_pages":0}':'{}')
 }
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
 await isolate(page,base,errors)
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
  // An old cached shell can replace ?tv before an update is activated.
  await page.goto(base+'tv/')
  await page.evaluate(()=>document.querySelector('#play').addEventListener('click',e=>e.preventDefault(),{once:true}))
  await key('Enter')
  assert.equal(await page.evaluate(()=>sessionStorage.getItem('iskra-tv-tab')),'yes')
  if(engine==='chrome'){
   // Validate the paths that cannot rely on newer Chromium built-ins.
   await page.addInitScript(()=>{
    delete Object.hasOwn
    delete Array.prototype.at
    delete String.prototype.replaceAll
    delete Promise.allSettled
    delete Promise.any
    delete AbortSignal.timeout
    delete Object.getPrototypeOf(crypto).randomUUID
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
  await page.locator('nav [data-go=home]').first().focus()
  const before=await page.evaluate(()=>document.activeElement.outerHTML.slice(0,120))
  await key('ArrowRight')
  assert.notEqual(await page.evaluate(()=>document.activeElement.outerHTML.slice(0,120)),before)
  await page.locator('.tools [data-go=devices]').click()
  await page.waitForSelector('[data-mobile-code]')
  assert.equal(await page.locator('[data-scan],.ipEntry').count(),0)
  await shot('pair')
  const dismiss=page.locator('#cinemaDialog .cancel')
  const rect=await dismiss.boundingBox()
  await dismiss.focus()
  const focused=await dismiss.boundingBox()
  assert.ok(Math.abs(rect.x-focused.x)<3&&Math.abs(rect.y-focused.y)<3,'Focus moved the close button')
  await dismiss.click()
  await page.waitForSelector('dialog[open]',{state:'detached'})
  await page.locator('.tools [data-go=devices]').click()
  await page.waitForSelector('[data-mobile-code]')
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
   await key('Enter')
   await page.waitForFunction(()=>document.querySelector('#pocketVideo video')?.paused)
   await key('ArrowRight')
   await page.waitForFunction(()=>document.querySelector('#pocketVideo video')?.currentTime>2)
   await key('ArrowLeft')
   await page.waitForFunction(()=>document.querySelector('#pocketVideo video')?.currentTime<2)
   await key('Enter')
   await page.waitForFunction(()=>document.querySelector('#pocketVideo video')?.paused===false)
   await key('Escape')
   await page.waitForSelector('#pocketVideo',{state:'detached'})
  }
  await page.reload({waitUntil:'domcontentloaded'})
  await page.waitForSelector('#cinema .tools')
  await page.waitForSelector('#dawn',{state:'detached'})
  assert.equal(await page.evaluate(()=>window.iskraPlatform),'tv')
  await page.goto(base,{waitUntil:'domcontentloaded'})
  await page.waitForSelector('#cinema .tools')
  await page.waitForSelector('#dawn',{state:'detached'})
  assert.equal(await page.evaluate(()=>window.iskraPlatform),'web')
  assert.deepEqual(errors,[])
  console.log(engine,'Web TV, navigation, pairing form and video sources OK')
 }catch(e){
  console.error(engine,page.url(),errors,await page.locator('body').innerText({timeout:1500}).then(t=>t.slice(0,300)).catch(()=>'?'))
  await shot('error').catch(()=>{})
  throw e
 }finally{await page.close()}
}
async function slowCatalogue(browser,base){
 const page=await browser.newPage({viewport:{width:854,height:480},serviceWorkers:'block'})
 const errors=[],stalled=new Set()
 await isolate(page,base,errors,stalled)
 try{
  await page.goto(base+'?tv',{waitUntil:'domcontentloaded'})
  await page.locator('#cinema .tools .jobsIcon').click({timeout:12500})
  await page.locator('.pocketAdd').waitFor({timeout:4000})
  assert.equal(await page.locator('.pocketInstall,.pocketInstallMac').count(),0)
  assert.equal(stalled.size,2)
  assert.equal(await page.locator('#webLaunchHelp').count(),0)
  assert.deepEqual(errors,[])
  console.log('TV library opens while both catalogue probes are pending')
 }finally{await page.close()}
}
async function macInstall(browser,base,engine){
 const userAgent='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/'+(engine==='chrome'
  ?'537.36 (KHTML, like Gecko) Chrome/132.0.0.0 Safari/537.36'
  :'605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15')
 const page=await browser.newPage({userAgent,viewport:{width:1180,height:740},locale:'ru-RU'})
 const errors=[]
 await isolate(page,base,errors)
 try{
  await page.goto(base+'?mac',{waitUntil:'domcontentloaded'})
  const panel=page.locator('dialog[open] .macInstall')
  await panel.waitFor({timeout:25000})
  await page.waitForSelector('#dawn',{state:'detached'})
  assert.doesNotMatch(await page.locator('body').innerText(),/(?:Type|Reference|Syntax)Error:/)
  assert.match(await panel.innerText(),engine==='chrome'?/Chrome/:/Добавить в Dock/)
  await page.screenshot({path:path.join(output,engine+'-install-mac.png')})
  if(engine==='chrome'){
   await page.evaluate(()=>{
    const e=new Event('beforeinstallprompt',{cancelable:true})
    window.promptCount=0
    e.prompt=async()=>{window.promptCount++}
    e.userChoice=Promise.resolve({outcome:'dismissed'})
    dispatchEvent(e)
   })
   assert.equal(await page.evaluate(()=>window.promptCount),0)
   await panel.locator('[data-install]').click()
   assert.equal(await page.evaluate(()=>window.promptCount),1)
  }
  assert.equal(await panel.locator('[data-install]').isVisible(),false)
  await panel.locator('[data-continue]').click()
  await page.locator('.jobsIcon').click()
  await page.locator('.pocketInstallMac').click()
  await panel.waitFor()
  await page.keyboard.press('Escape')
  await panel.waitFor({state:'detached'})
  await page.goto(base,{waitUntil:'domcontentloaded'})
  await page.waitForSelector('#cinema .tools')
  await page.waitForSelector('#dawn',{state:'detached'})
  assert.equal(await panel.count(),0)
  assert.deepEqual(errors,[])
  console.log(engine,'Mac installation guide, manual action and normal launch OK')
 }finally{await page.close()}
}
async function macOffline(browser,base){
 const page=await browser.newPage({viewport:{width:1366,height:820},locale:'ru-RU'})
 page.setDefaultTimeout(30000)
 const errors=[]
 await isolate(page,base,errors)
 try{
  const open=async()=>{
   await page.goto(base,{waitUntil:'domcontentloaded'})
   await page.waitForSelector('#cinema .tools')
   await page.waitForSelector('#dawn',{state:'detached'})
   await page.waitForFunction(()=>navigator.serviceWorker.controller)
   await page.locator('.jobsIcon').click()
   await page.locator('.pocketStatus.ready').waitFor()
  }
  await open()
  await page.locator('.pocketAdd').click()
  await page.locator('[data-pick=file]').click()
  await page.locator('.pocketFile input').setInputFiles(sample)
  await page.locator('.pocketForm [data-save]').click()
  await page.locator('.pocketWatch').first().waitFor()
  await open()
  await page.locator('.pocketWatch').first().click()
  await page.waitForFunction(()=>document.querySelector('#pocketVideo video')?.currentTime>.15)
  await page.evaluate(()=>document.querySelector('#pocketVideo video').currentTime=4)
  await page.waitForFunction(()=>document.querySelector('#pocketVideo video')?.currentTime>4.1)
  assert.deepEqual(errors,[])
  console.log('Mac WebKit: imported H.264, reopened library, local playback and seek OK')
 }catch(e){
  console.error(await page.evaluate(()=>{const v=document.querySelector('#pocketVideo video');return [v?.currentSrc.split(':')[0],v?.error?.code,v?.readyState,document.querySelector('.pocketError')?.textContent]}),errors)
  throw e
 }finally{await page.close()}
}
async function main(){
 console.log(output)
 checkSession()
 const base='http://127.0.0.1:'+server.address().port+'/ISKRA/'
 for(const engine of ['chrome','webkit']){
  const browser=await (engine==='chrome'?chromium.launch({headless:true,chromiumSandbox:true,executablePath:process.env.CHROME,args:['--mute-audio']}):webkit.launch({headless:true}))
  try{
   await check(browser,base,engine)
   if(engine==='chrome')await slowCatalogue(browser,base)
   await macInstall(browser,base,engine)
   if(process.platform==='darwin'&&engine==='webkit'&&sample)await macOffline(browser,base)
  }finally{await browser.close()}
 }
}
server.listen(0,'127.0.0.1',()=>main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>server.close()))
