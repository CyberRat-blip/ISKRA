// Mirror the release metadata needed by clients when the public GitHub API is rate limited.
const path=require('node:path'),fs=require('node:fs'),crypto=require('node:crypto')
const {version:v}=require('../desktop/cross/package.json')
const [artifacts,pages,mode]=process.argv.slice(2)
if(!artifacts||!pages||mode&&mode!=='--mac-only'||!/^\d+\.\d+\.\d+$/.test(v))throw Error('Expected a release directory and a GitHub Pages directory [--mac-only]')
const macOnly=mode==='--mac-only',index=path.join(pages,'updates.json')
const otherNames=tag=>['ISKRA-Devices-'+tag+'-win-x64.exe','ISKRA-TV-'+tag+'.apk','ISKRA-Phone-'+tag+'.apk',
 'ISKRA-'+tag+'-Linux-arm64.tar.gz','ISKRA-'+tag+'-Linux-x64.tar.gz']
const other=otherNames(v)
const names=macOnly?[]:other.slice()
for(const arch of ['arm64','x64'])names.push('ISKRA-'+v+'-macOS-'+arch+'.zip')
async function main(){
 const assets=[]
 for(const name of names){
  const file=path.join(artifacts,name),hash=crypto.createHash('sha256')
  const stat=fs.lstatSync(file)
  if(!stat.isFile()||!stat.size)throw Error('Invalid release file '+name)
  for await(const chunk of fs.createReadStream(file))hash.update(chunk)
  assets.push({name,size:stat.size,state:'uploaded',digest:'sha256:'+hash.digest('hex'),
   browser_download_url:'https://github.com/CyberRat-blip/ISKRA/releases/download/v'+v+'/'+name})
 }
 const rows=[{tag_name:'v'+v,assets}]
 if(macOnly){
  // Each installed app checks its own architecture. Retain other systems
  // at their published versions when only the Mac build changes.
  const old=JSON.parse(fs.readFileSync(index,'utf8'))
  const missing=new Set(other)
  for(const row of old){
   if(!/^v\d+\.\d+\.\d+$/.test(row.tag_name)||row.draft)throw Error('Invalid release in updates.json')
   const previous=otherNames(row.tag_name.slice(1))
   const remaining=row.assets.filter(item=>{
    const index=previous.indexOf(item.name)
    if(index<0)return false
    if(item.state!=='uploaded'||!Number.isSafeInteger(item.size)||item.size<1||!/^sha256:[0-9a-f]{64}$/.test(item.digest)||
     item.browser_download_url!=='https://github.com/CyberRat-blip/ISKRA/releases/download/'+row.tag_name+'/'+item.name)throw Error('Invalid prior asset '+item.name)
    missing.delete(other[index])
    return true
   })
   if(remaining.length)rows.push({tag_name:row.tag_name,assets:remaining})
  }
  if(missing.size)throw Error('Missing prior platform entries')
 }
 fs.writeFileSync(index,JSON.stringify(rows,null,2)+'\n')
}
main().catch(error=>{console.error(error);process.exitCode=1})
