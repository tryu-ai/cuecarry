import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {Script} from 'node:vm'
const path=file=>new URL(file,import.meta.url)
const raw=file=>readFileSync(path(file))
const text=file=>raw(file).toString('utf8').replace(/\r\n?/g,'\n')
const bundle=(names,start='')=>{
  const src="'use strict'\n"+start+names.map(n=>text(n+'.mjs').replace(/^import .* from ['"][^'"]+['"] *$/gm,'').replace(/^export /gm,'')).join('\n;\n')
  new Script(src)
  return src
}
const shared=['spectrum','mark','sheet']
const worker=bundle([...shared,'worker'])
const js='(()=>{\n'+bundle([...shared,'decode','media','ui'],'const workerSource='+JSON.stringify(worker)+'\n')+'\n})()'
new Script(js)
const hash=createHash('sha256').update(js).digest('base64')
let html=text('shell.html')
for(const [k,v] of Object.entries({
  JS:js,HASH:hash,CSS:text('style.css'),BEFORE:raw('../example/before.mp3').toString('base64'),
  AFTER:raw('../example/after.mp3').toString('base64')
})){
  const mark='/*'+k+'*/'
  if(html.split(mark).length!==2||/<\/(?:script|style)\b/i.test(v))throw Error(k)
  html=html.replace(mark,()=>v)
}
writeFileSync(path('index.html'),html)
console.log('Sound bookmarks',Buffer.byteLength(html),'bytes')
