import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {gzipSync} from 'node:zlib'
import {Script} from 'node:vm'
const at=s=>new URL(s,import.meta.url)
const raw=s=>readFileSync(at(s))
const source=s=>raw(s).toString('utf8')
const js=s=>source(s+'.mjs').replace(/^import .* from ['"][^'"]+['"] *$/gm,'').replace(/^export /gm,'')
const names=['../src/tracks','core','samples','picture','media','words','ui']
const app="'use strict'\n"+names.map(js).join('\n;\n')
new Script(app,{filename:'listen'})
const module=raw('../vendor/mediabunny.min.mjs')
if(createHash('sha256').update(module).digest('hex')!=='e3792bdb58f6ea8de3d74a30b380057661a7621447a54df21090a0b3c8da8d8b')throw Error('Expected original Mediabunny 1.66.8')
let html=source('shell.html')
for(const [tag,value] of Object.entries({
 CSS:source('style.css'),SCRIPT:app,CODEC:gzipSync(module,{level:9}).toString('base64'),
 SOUND:raw('../example/before.mp3').toString('base64')
})){
  const marker='/*'+tag+'*/'
  if(html.split(marker).length!==2||/<\/(?:style|script)\b/i.test(value))throw Error(tag)
  html=html.replace(marker,()=>value)
}
writeFileSync(at('index.html'),html)
console.log('listen/index.html', Buffer.byteLength(html),'bytes')
