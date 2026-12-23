// Regenerate the single-file edition. Run with Node 22+, no package install.
import './listen/build.mjs'
import './at/build.mjs'
import { readFileSync, writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'
import { Script } from 'node:vm'
import { createHash } from 'node:crypto'
const rel = name => new URL(name, import.meta.url)
const binary = name => readFileSync(rel(name))
const source = name => binary(name).toString('utf8')
const plain = name => source(name+'.mjs')
  .replace(/^import .* from ['"][^'"]+['"] *$/gm, '')
  .replace(/^export /gm, '')
const core = ['src/match', 'src/carry', 'src/tracks', 'src/deliver']
const web = ['web/words', 'web/audio', 'web/plot', 'web/desk', 'web/player', 'web/finder', 'web/listening', 'web/app']
const app = "'use strict'\n"+[...core,...web].map(plain).join('\n;\n')
const worker = "'use strict'\n"+plain('src/match')+`
self.onmessage = ({data}) => {
  try {
    const map = align(data[0], data[1], progress => self.postMessage({progress}))
    self.postMessage({map})
  } catch {
    self.postMessage({error:true})
  }
}
`
new Script(app, {filename:'app'})
new Script(worker, {filename:'worker'})
const sample = {
  pair:['before.mp3','after.mp3'].map(name=>[name,binary('example/'+name).toString('base64')]),
  texts:['beach.en.srt','beach.zh.srt','beach.es.vtt','notes.txt','notes.zh.txt']
    .map(name=>[name,source('example/'+name)])
}
const vendor = binary('vendor/mediabunny.min.mjs')
if (createHash('sha256').update(vendor).digest('hex')!=='e3792bdb58f6ea8de3d74a30b380057661a7621447a54df21090a0b3c8da8d8b')
  throw Error('Expected the original Mediabunny 1.66.8 module')
const codec=gzipSync(vendor,{level:9}).toString('base64')
// Reuse the two large assets in the offline edition. Only the built-in
// example and codec are substituted into this static document at runtime.
let companion=source('listen/index.html')
for (const [data,slot] of [[sample.pair[0][1],'%%AUDIO%%'],[codec,'%%CODEC%%']]) {
  if(companion.includes(slot)||companion.split(data).length!==2)throw Error(slot)
  companion=companion.replace(data,slot)
}
const fields = {
  LISTEN:JSON.stringify(companion).replaceAll('<','\\u003c'),
  CSS: source('web/style.css'),
  SAMPLE: JSON.stringify(sample).replaceAll('<','\\u003c'),
  VENDOR: codec,
  WORKER: worker, APP: app
}
let html=source('web/shell.html')
for (const [key,content] of Object.entries(fields)) {
  const marker='/*'+key+'*/'
  if (html.split(marker).length!==2 || /<\/(?:style|script)\b/i.test(content)) throw Error(key)
  html=html.replace(marker,()=>content)
}
writeFileSync(rel('index.html'),html)
console.log('index.html · '+Buffer.byteLength(html)+' bytes')
