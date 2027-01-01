import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
const work=process.env.WORK??fileURLToPath(new URL('../sources',import.meta.url))
const require=createRequire(work+'/humanoit/package.json')
const {chromium}=require('playwright-core')
export const dir=work+'/chars/'
export const people={
  JS:{preset:'asian',cut:'tail',hair:'#2a1c15',eyes:'#5b3a20',skin:'#cf9d80',face:{cheekbone:10,jawWidth:-6,lowerLip:6,eyeSize:5},pose:'relaxed'},
  AS:{preset:'evan',cut:'sidePart',hair:'#1f1713',eyes:'#4a2f1b',skin:'#b98362',face:{},look:{}},
}
export async function open(id){
  const b=await chromium.launch({channel:'chrome',headless:true,args:['--use-angle=metal','--enable-gpu']})
  const p=await b.newPage({viewport:{width:1300,height:1000},acceptDownloads:true}),err=[]
  p.on('pageerror',e=>err.push(e.message));p.on('console',m=>m.type()==='error'&&err.push(m.text().slice(0,300)))
  const c=people[id]
  await p.goto('http://127.0.0.1:5872/editor.html?qa=1&preset='+c.preset)
  await p.waitForFunction(()=>window.forma&&!forma.loading&&document.documentElement.dataset.ready==='true',null,{timeout:60000})
  await p.evaluate(async({id,c})=>{
    const W=await import('/src/clothing/wardrobe.js'),H=await import('/src/hair-studio/curves.js'),S=await import('/src/clothing/sewn-presets.js')
    const cloth={cargo:{'*':'#3b3d2a',waistband:'#36382a',stitches:'#5d5b40',straps:'#2c2a20',hardware:'#6b6654'},
      boots:{'*':'#4a3020',facing:'#3f291b',rubber:'#1f1c19',thread:'#8d7350',hardware:'#8f8369',cords:'#2b2118'},eyeletBelt:{'*':'#3b271a',eyelets:'#9a8d6c',buckle:'#a8976a'}}
    forma.edit(s=>{s.name=id;s.pose='relaxed';s.wardrobe=W.createWardrobe()
      Object.assign(s.look,{clothing:true,hair:'studio',showHair:true,hairColor:c.hair,skin:c.skin,eyeColor:c.eyes,browColor:c.hair,groom:H.settings(c.cut)},c.look);Object.assign(s.head.values,c.face)
      for(const type of ['boots','cargo','eyeletBelt']){const it=W.addGarment(s.wardrobe,type);it.visible=true
        for(const [k,r] of Object.entries(it.regions)){r.material.color=cloth[type][k]??cloth[type]['*'];if(type==='eyeletBelt'&&k==='tails')r.material.opacity=0;if(type==='cargo'&&'weaveContrast' in r.material)r.material.weaveContrast=.04}}
    },'commit',{panel:true})
    await new Promise(r=>setTimeout(r,2500))
    const g=S.sewnPreset({id:'dressShirt',name:'Field shirt'},{body:forma.body,frame:forma.model})
    forma.edit(s=>{const sh=W.addGarment(s.wardrobe,'custom',{name:g.name,preset:'dressShirt',baseCoverage:'top',pattern:g.pattern,regions:g.regions});sh.visible=true
      for(const r of Object.values(sh.regions)){r.material.color='#85794f';r.material.weaveContrast=.12;r.material.weaveNormalStrength=.5}
      const belt=s.wardrobe.items.findIndex(i=>i.type==='eyeletBelt');s.wardrobe.items.unshift(...s.wardrobe.items.splice(belt,1))},'commit',{panel:true})
  },{id,c})
  await p.waitForTimeout(6000)
  return {b,p,err}
}
