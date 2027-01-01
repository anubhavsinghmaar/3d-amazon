import {open,dir} from './dress-characters.mjs'
import {writeFile} from 'node:fs/promises'
await Promise.all(['JS','AS'].map(async id=>{
  const t=Date.now(),{b,p,err}=await open(id)
  p.setDefaultTimeout(200000)
  const down=p.waitForEvent('download')
  const r=p.evaluate(async id=>{
    const {exportGame}=await import('/src/rig/local.js')
    forma.resolution=1024
    const bytes=await exportGame(forma,id,()=>{},{textures:true})
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([bytes]));a.download=id+'.glb';a.click();return bytes.byteLength
  },id).catch(e=>{console.log(id,'FAIL',e.message.slice(0,600));process.exit(1)})
  const n=await r;await (await down).saveAs(dir+id+'.glb');console.log(id,n,Date.now()-t,'ms',err.slice(0,3));await b.close()
}))
