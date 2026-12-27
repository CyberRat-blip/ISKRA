const revision='2da6d3b909b01e67', assets=["app.min.js","appearance.css","cinema.css","cinema.js","comfort.css","css/app.css","desktop.css","device-link.js","devices.js","file-writer.js","fonts/SegoeUI/SegoeUI-Bold.woff","fonts/SegoeUI/SegoeUI-BoldItalic.woff","fonts/SegoeUI/SegoeUI-Italic.woff","fonts/SegoeUI/SegoeUI-Light.woff","fonts/SegoeUI/SegoeUI-SemiBold.woff","fonts/SegoeUI/SegoeUI.woff","icons/iskra-mark.svg","icons/iskra.ico","icons/iskra.svg","index.html","iskra-180.png","iskra-192.png","iskra-512.png","iskra.css","lang/en.js","lang/meta.js","lang/ru.js","local.js","manifest.webmanifest","media.js","mobile-stream.js","paired-media.js","paired-worker.js","palette.js","player.css","player.js","pocket.css","pocket.js","portable.css","portrait.js","remote.js","server-input.js","session.js","shelf-db.js","sound.js","studio.css","vender/dash/dash.js","vender/hls/hls.js","vender/jquery/jquery.js","vender/keypad/keypad.js","vender/keypad/style.css","vender/navigator/navigator.js","vender/notify/notify.js","vender/qrcode/qrcode.js","vender/scrollbar/jquery.scrollbar.css","vender/scrollbar/jquery.scrollbar.js","vender/scrollbar/jquery.scrollbar.min.js","vendor/TweetNaCl-LICENSE.txt","vendor/jsQR.js","vendor/jsqr-LICENSE.txt","vendor/mediabunny-LICENSE.txt","vendor/mediabunny.js","vendor/nacl-fast.min.js","vendor/peerjs-LICENSE.txt","vendor/peerjs.min.js","webos/webOSTV.js","youtube.html"]
// The build prepends a revision and an explicit, same-origin asset list.
importScripts('./shelf-db.js','./paired-worker.js')
const scope=new URL(self.registration.scope)
const prefix='iskra-shell:'+scope.pathname+':',current=prefix+revision
const urls=assets.map(name=>new URL(name,scope).href)
const allowed=new Set(urls)
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(current)
 // Small batches avoid a burst of speculative requests on cellular data.
 for(let i=0;i<urls.length;i+=6){
  await cache.addAll(urls.slice(i,i+6).map(url=>new Request(url,{credentials:'omit',cache:'reload',redirect:'error'})))
 }
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==current)await caches.delete(key)
 await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url)
 if(url.origin!==scope.origin||!url.pathname.startsWith(scope.pathname)||!['GET','HEAD'].includes(req.method))return
 const path=url.pathname.slice(scope.pathname.length)
 const media=/^__video\/([0-9a-f-]{36})$/.exec(path)
 if(media){
  event.respondWith(IskraShelf.response(media[1],req).catch(()=>new Response(null,{status:503})))
  return
 }
 if(req.method!=='GET'||req.headers.has('range')||req.headers.has('authorization'))return
 const canonical=path===''?new URL('index.html',scope).href:url.origin+url.pathname
 if(!allowed.has(canonical))return
 event.respondWith(caches.open(current).then(cache=>cache.match(canonical)).then(hit=>hit||fetch(req)))
})
