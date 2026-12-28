const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path')
const script=fs.readFileSync(path.join(__dirname,'../desktop/Resources/web/updates.js'),'utf8')
const digest='a'.repeat(64),version=require('../desktop/cross/package.json').version
const files={
 'win-x64':v=>'ISKRA-Devices-'+v+'-win-x64.exe',
 'phone':v=>'ISKRA-Phone-'+v+'.apk','tv':v=>'ISKRA-TV-'+v+'.apk',
 ...Object.fromEntries(['Linux-arm64','Linux-x64','macOS-arm64','macOS-x64'].map(target=>
  [target,v=>'ISKRA-'+v+'-'+target+(target.startsWith('Linux')?'.tar.gz':'.zip')]))
}
function release(v,platform){
 const name=files[platform](v)
 return {tag_name:'v'+v,assets:[{name,state:'uploaded',digest:'sha256:'+digest,size:128,
  browser_download_url:'https://github.com/CyberRat-blip/ISKRA/releases/download/v'+v+'/'+name}]}
}
async function mount(target,rows,options={}){
 const actions=[],requests=[],alerts=[]
 const button={hidden:true,setAttribute(k,v){this[k]=v}}
 const window={iskraUpdateTarget:target,iskraCross:/^(macOS|Linux)/.test(target),
  iskraShell:{postMessage:s=>actions.push(s)},open:url=>actions.push(url),addEventListener(){},...options}
 const fetch=async(url,opts)=>{
  requests.push(url)
  assert.equal(opts.credentials,'omit')
  assert.equal(opts.referrerPolicy,'no-referrer')
  return {ok:!options.failFirst||requests.length>1,json:async()=>rows}
 }
 vm.runInNewContext(script,{window,location:{assign:url=>actions.push(url)},fetch,AbortController,setTimeout:()=>0,clearTimeout(){}})
 assert.equal(window.IskraUpdates.version,version)
 window.IskraUpdates.attach(button,s=>alerts.push(s))
 await new Promise(resolve=>setImmediate(resolve))
 return {button,actions,requests,alerts,window,click:()=>button.onclick({stopPropagation(){}})}
}
for(const target in files)test(target+' offers only its own newer asset and waits for a click',async()=>{
 const other=target==='tv'?'phone':'tv'
 const u=await mount(target,[release('6.1.0',other),release('5.9.9',target),release('5.10.0',target)])
 assert.equal(u.button.hidden,false)
 assert.match(u.button.title,/5\.10\.0/)
 assert.deepEqual(u.actions,[])
 assert.equal(u.requests.length,1)
 u.click()
 if(target==='tv'||target==='phone'){
  assert.deepEqual(u.actions,['/app-update/5.10.0/'+digest])
  u.window.iskraUpdateStatus('downloading');u.click()
  assert.equal(u.actions.length,1)
  u.window.iskraUpdateStatus('ready')
  assert.match(u.button.title,/Установить/)
 }else assert.deepEqual(u.actions,[target==='win-x64'?'/app-update/5.10.0':'update:5.10.0'])
})
test('no prompt for older, missing, draft, incomplete or redirected assets',async()=>{
 const a=release('6.0.0','phone'),b=release('6.1.0','phone'),c=release('6.2.0','phone')
 a.assets[0].browser_download_url='https://example.invalid/a.apk'
 b.assets[0].digest=null
 c.assets[0].state='open'
 const u=await mount('phone',[null,a,b,c,{...release('6.3.0','phone'),draft:true},
  release(version,'phone'),release('5.1.1','phone'),release('7.0.0-rc.1','phone'),release('8.1.1','tv')])
 assert.equal(u.button.hidden,true)
 assert.deepEqual(u.alerts,[])
})
test('Pages fallback, silent outage and paired clients',async()=>{
 const next=[release('5.10.0','tv')]
 const u=await mount('tv',next,{failFirst:true})
 assert.equal(u.requests.length,2)
 assert.match(u.requests[1],/github\.io\/ISKRA\/updates.json$/)
 assert.equal(u.button.hidden,false)
 const down=await mount('tv',null)
 assert.equal(down.button.hidden,true)
 assert.deepEqual(down.alerts,[])
 assert.deepEqual((await mount('tv',next,{iskraHome:'http://localhost:18765'})).requests,[])
})
test('Mac-only updates preserve every other platform and reject a partial index',t=>{
 const {spawnSync}=require('node:child_process')
 const {createHash}=require('node:crypto')
 const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'iskra-index-'))
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
 const index=path.join(dir,'updates.json'),read=()=>JSON.parse(fs.readFileSync(index,'utf8'))
 const write=rows=>fs.writeFileSync(index,JSON.stringify(rows))
 const run=(...args)=>spawnSync(process.execPath,[path.join(__dirname,'release-index.cjs'),dir,dir,...args],{encoding:'utf8'})
 const platforms=Object.keys(files),mac=platforms.filter(p=>p.startsWith('macOS-'))
 const prior={tag_name:'v5.2.1',assets:platforms.map(p=>release('5.2.1',p).assets[0])}
 const pinned=prior.assets.filter(item=>!item.name.includes('-macOS-'))
 for(const target of platforms)fs.writeFileSync(path.join(dir,files[target](version)),target)
 const full=run()
 assert.equal(full.status,0,full.stderr)
 const [latest]=read()
 assert.equal(latest.tag_name,'v'+version)
 assert.equal(latest.assets.length,platforms.length)
 write([prior])
 for(let i=0;i<2;i++){
  const partial=run('--mac-only')
  assert.equal(partial.status,0,partial.stderr)
  const rows=read()
  assert.equal(rows.length,2)
  assert.equal(rows[0].tag_name,'v'+version)
  assert.deepEqual(rows[1],{tag_name:prior.tag_name,assets:pinned})
  assert.equal(rows[0].assets.length,mac.length)
  for(const target of mac){
   const {name,size,digest,browser_download_url}=rows[0].assets.find(item=>item.name===files[target](version))
   assert.equal(size,target.length)
   assert.equal(digest,'sha256:'+createHash('sha256').update(target).digest('hex'))
   assert.equal(browser_download_url,'https://github.com/CyberRat-blip/ISKRA/releases/download/v'+version+'/'+name)
  }
 }
 for(const assets of [pinned.slice(1),pinned.map(a=>({...a,browser_download_url:'https://example.invalid'}))]){
  const saved=[{...prior,assets}]
  write(saved)
  assert.notEqual(run('--mac-only').status,0)
  assert.deepEqual(read(),saved)
 }
})
