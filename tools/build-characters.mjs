import {NodeIO,Document} from '@gltf-transform/core'
import {ALL_EXTENSIONS,EXTTextureWebP} from '@gltf-transform/extensions'
import {weldPrimitive,simplifyPrimitive,prune,dedup,resample,textureCompress,meshopt} from '@gltf-transform/functions'
import {MeshoptSimplifier,MeshoptEncoder,MeshoptDecoder} from 'meshoptimizer'
import sharp from 'sharp'
import {fileURLToPath} from 'node:url'
const T=await import(new URL('../node_modules/three/build/three.module.js',import.meta.url))
const S=(process.env.WORK??fileURLToPath(new URL('../sources',import.meta.url)))+'/',OUT=process.argv[3]
await Promise.all([MeshoptSimplifier.ready,MeshoptEncoder.ready,MeshoptDecoder.ready])
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder,'meshopt.encoder':MeshoptEncoder})
const who=process.argv[2],doc=await io.read(S+'chars/'+who+'.glb'),root=doc.getRoot(),scene=root.listScenes()[0],buf=root.listBuffers()[0]
const nodes=Object.fromEntries(root.listNodes().map(n=>[n.getName(),n])),short=n=>n.replace(/^mixamorig:?/,'')
const v3=(...a)=>new T.Vector3(...a),clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x)),sm=(a,b,x)=>{x=clamp((x-a)/(b-a));return x*x*(3-2*x)}
const world=n=>new T.Matrix4().fromArray(n.getWorldMatrix())
const base=nodes['Fitted body'].getSkin(),joints=base.listJoints(),order=joints.map(j=>j.getName())
for(const s of root.listSkins())if(s.listJoints().some((j,i)=>j.getName()!==order[i]))throw Error('skins differ')
const J=Object.fromEntries(joints.map((j,i)=>[short(j.getName()),i])),P=k=>v3().setFromMatrixPosition(world(joints[J[k]]))

// --- read a primitive to plain arrays, in model space
const read=(prim,color)=>{
  const g=k=>prim.getAttribute(k),n=g('POSITION').getCount(),o={p:[],n:[],uv:[],j:[],w:[],c:[],i:Array.from(prim.getIndices()?.getArray()??Array.from({length:n},(_,i)=>i))}
  for(let i=0;i<n;i++){o.p.push(...g('POSITION').getElement(i,[]));o.n.push(...g('NORMAL').getElement(i,[]));o.uv.push(...(g('TEXCOORD_0')?.getElement(i,[])??[0,0]));if(g('JOINTS_0')){o.j.push(...g('JOINTS_0').getElement(i,[]));o.w.push(...g('WEIGHTS_0').getElement(i,[]))}if(color)o.c.push(...color)}
  return o
}
const join=l=>{const o={p:[],n:[],uv:[],j:[],w:[],c:[],i:[]};for(const a of l){const k=o.p.length/3;for(const q of ['p','n','uv','j','w','c'])for(const v of a[q])o[q].push(v);for(const v of a.i)o.i.push(v+k)}return o}
const acc=(type,arr)=>doc.createAccessor().setType(type).setArray(arr).setBuffer(buf)
const write=(a,mat)=>{const pr=doc.createPrimitive().setMaterial(mat).setIndices(acc('SCALAR',new Uint32Array(a.i))).setAttribute('POSITION',acc('VEC3',new Float32Array(a.p))).setAttribute('NORMAL',acc('VEC3',new Float32Array(a.n))).setAttribute('TEXCOORD_0',acc('VEC2',new Float32Array(a.uv))).setAttribute('JOINTS_0',acc('VEC4',new Uint16Array(a.j))).setAttribute('WEIGHTS_0',acc('VEC4',new Float32Array(a.w)));if(a.c.length)pr.setAttribute('COLOR_0',acc('VEC3',new Float32Array(a.c)));return pr}
// Split corners stop the simplifier, so join them first: loosely for cloth, by position alone for hardware.
const fuse=(a,hard)=>{const key=new Map(),to=[],o={p:[],n:[],uv:[],j:[],w:[],c:[],i:[]}
  for(let i=0;i<a.p.length/3;i++){const k=[...a.p.slice(i*3,i*3+3).map(v=>Math.round(v*2e4)),...(hard?[]:[...a.n.slice(i*3,i*3+3).map(v=>Math.round(v*3)),...a.uv.slice(i*2,i*2+2).map(v=>Math.round(v*200))])].join();let q=key.get(k)
    if(q===undefined){key.set(k,q=o.p.length/3);for(const [n,m] of [['p',3],['n',3],['uv',2],['j',4],['w',4],['c',3]])if(a[n].length)o[n].push(...a[n].slice(i*m,i*m+m))}else for(let e=0;e<3;e++)o.n[q*3+e]+=a.n[i*3+e];to.push(q)}
  for(let i=0;i<o.n.length;i+=3){const l=Math.hypot(o.n[i],o.n[i+1],o.n[i+2])||1;for(let e=0;e<3;e++)o.n[i+e]/=l}
  for(let i=0;i<a.i.length;i+=3){const t=a.i.slice(i,i+3).map(v=>to[v]);if(t[0]!==t[1]&&t[1]!==t[2]&&t[0]!==t[2])o.i.push(...t)}return o}
const mesh=(name,prims,skin=base)=>{const m=doc.createMesh(name);prims.forEach(p=>m.addPrimitive(p));const n=doc.createNode(name).setMesh(m).setSkin(skin);scene.addChild(n);return n}
const slim=(p,ratio,error=.004)=>{weldPrimitive(p,{});simplifyPrimitive(p,{simplifier:MeshoptSimplifier,ratio,error,lockBorder:false});return p}
const mat=(name,hex,rough,metal=0)=>doc.createMaterial(name).setBaseColorFactor([...new T.Color(hex).toArray(),1]).setRoughnessFactor(rough).setMetallicFactor(metal).setDoubleSided(true)
const parts=name=>Object.fromEntries(nodes[name].getMesh().listPrimitives().map(p=>[p.getMaterial().getName(),p]))
const rgb=p=>p.getMaterial().getBaseColorFactor().slice(0,3)

// --- garments
const trim=mat('trim','#ffffff',.66),metal=mat('metal','#ffffff',.42,.55)
const dress=(name,keep,small,ratio)=>{const q=parts(name),out=[]
  for(const [k,r] of Object.entries(keep)){const m=q[k].getMaterial();out.push(slim(write(fuse(read(q[k])),m),r))}
  for(const [m,list] of small)out.push(slim(write(fuse(join(list.map(k=>read(q[k],rgb(q[k])))),true),m),ratio,.01));return mesh(name,out)}
dress('Lace-up boots',{upper:.35,facing:.2,rubber:.3},[[trim,['cords','thread']],[metal,['hardware']]],.16)
dress('Cargo jeans',{whole:.34,waistband:.4,pockets:.35},[[trim,['seams','stitches','straps']],[metal,['hardware']]],.14)
const parts0=parts('Eyelet belt')
dress('Eyelet belt',{whole:.3},[[metal,['eyelets','buckle']]],.15)
const sp=parts('Field shirt'),shirtMat=sp.frontLeft.getMaterial(),cloth=Object.entries(sp).filter(([k])=>k!=='buttons').map(([,p])=>read(p)),shirt=join(cloth)
// Tuck the shirt in: ease its bottom hand's width down and inwards, behind the belt.
const beltTop=Math.max(...read(parts0.whole).p.filter((_,i)=>i%3===1)),tuck=a=>{for(let i=0;i<a.p.length/3;i++){let arm=0;for(let k=0;k<4;k++)if(/Arm|Hand/.test(order[a.j[i*4+k]]))arm+=a.w[i*4+k];if(arm>.3)continue
  const t=1-sm(beltTop-.01,beltTop+.1,a.p[i*3+1]);a.p[i*3]*=1-.15*t;a.p[i*3+2]=(a.p[i*3+2]-P('Hips').z)*(1-.15*t)+P('Hips').z;a.p[i*3+1]-=.065*t}return a}
tuck(shirt)
// Skin weights copied from the body are noisy where cloth stands off it (collar, armpit, hem): average them over neighbours.
{const key=new Map(),id=[],n=shirt.p.length/3;for(let i=0;i<n;i++){const k=shirt.p.slice(i*3,i*3+3).map(v=>Math.round(v*5e3)).join();if(!key.has(k))key.set(k,key.size);id.push(key.get(k))}
 const N=key.size,K=joints.length,near=Array.from({length:N},()=>new Set());for(let i=0;i<shirt.i.length;i+=3){const t=shirt.i.slice(i,i+3).map(v=>id[v]);for(const x of t)for(const y of t)if(x!==y)near[x].add(y)}
 let W=new Float32Array(N*K);const cnt=new Float32Array(N);for(let i=0;i<n;i++){cnt[id[i]]++;for(let k=0;k<4;k++){let j=shirt.j[i*4+k];if(j===J.Head)j=J.Neck;W[id[i]*K+j]+=shirt.w[i*4+k]}}
 for(let v=0;v<N;v++)for(let k=0;k<K;k++)W[v*K+k]/=cnt[v]
 for(let r=0;r<40;r++){const X=new Float32Array(N*K);for(let v=0;v<N;v++){const m=near[v].size||1;for(let k=0;k<K;k++)X[v*K+k]=W[v*K+k]*.4;for(const u of near[v])for(let k=0;k<K;k++)X[v*K+k]+=W[u*K+k]*.6/m}W=X}
 for(let i=0;i<n;i++){const o=Array.from(W.subarray(id[i]*K,id[i]*K+K),(w,k)=>[w,k]).sort((a,b)=>b[0]-a[0]).slice(0,4),t=o.reduce((a,b)=>a+b[0],0);o.forEach(([w,k],q)=>{shirt.j[i*4+q]=k;shirt.w[i*4+q]=w/t})}}

// --- patches that lie on the shirt: cast a grid of rays at it
const tri=[];for(let i=0;i<shirt.i.length;i+=3)tri.push(shirt.i.slice(i,i+3))
const V=i=>v3(shirt.p[i*3],shirt.p[i*3+1],shirt.p[i*3+2]),ray=new T.Ray(),hitAt=v3()
const cast=(o,d)=>{ray.set(o,d);let best=null,dist=1e9;for(const t of tri){const [a,b,c]=t.map(V);if(Math.min(a.distanceTo(o),1e9)>1.2)continue;if(ray.intersectTriangle(a,b,c,false,hitAt)){const q=hitAt.distanceTo(o);if(q<dist){dist=q;const near=[a,b,c].map((v,k)=>[v.distanceTo(hitAt),t[k]]).sort((x,y)=>x[0]-y[0])[0][1];best={p:hitAt.clone(),v:near}}}}return best}
// centre + u*right + v*down, thrown along -out; rim drops back to the cloth so it reads as sewn on
const patch=({c,right,down,out,w,h,lift=.004,nu=8,nv=8,uvs=1,color,point=0})=>{
  const o={p:[],n:[],uv:[],j:[],w:[],c:[],i:[]},grid=[]
  for(let a=0;a<=nv+2;a++)for(let b=0;b<=nu+2;b++){
    const rim=!a||!b||a===nv+2||b===nu+2,u=clamp((b-1)/nu),v=clamp((a-1)/nv),sag=point*Math.max(0,1-Math.abs(u-.5)*2)*v
    const s=c.clone().addScaledVector(right,(u-.5)*w).addScaledVector(down,(v-.5)*h+sag),hit=cast(s.addScaledVector(out,.35),out.clone().negate())
    if(!hit)return null
    grid.push(hit.p.addScaledVector(out,rim?.0006:lift));o.uv.push(u*uvs,v*uvs)
    for(let k=0;k<4;k++){o.j.push(shirt.j[hit.v*4+k]);o.w.push(shirt.w[hit.v*4+k])}if(color)o.c.push(...color)
  }
  const W=nu+3,flip=right.clone().cross(down).dot(out)>0
  for(let a=0;a<nv+2;a++)for(let b=0;b<nu+2;b++){const q=a*W+b;o.i.push(...(flip?[q,q+1,q+W,q+1,q+W+1,q+W]:[q,q+W,q+1,q+1,q+W,q+W+1]))}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(grid.flatMap(x=>x.toArray()),3));g.setIndex(o.i);g.computeVertexNormals()
  o.p=Array.from(g.attributes.position.array);o.n=Array.from(g.attributes.normal.array);return o
}
const need=(x,n)=>{if(!x)throw Error('patch missed the shirt: '+n);return x}
const X=v3(1,0,0),D=v3(0,-1,0),Z=v3(0,0,1),big=who==='AS'?1.12:1,sh=P('LeftArm'),chest=P('Spine2').y*.35+sh.y*.65-.035,px=sh.x*(who==='AS'?.45:.52)
const extra=[],details=[],btn=[]
for(const s of [1,-1]){
  extra.push(need(patch({c:v3(s*px,chest-.04*big,0),right:X,down:D,out:Z,w:.098*big,h:.115*big,lift:.0055,uvs:3}),'pocket'))
  extra.push(need(patch({c:v3(s*px,chest+.006*big,0),right:X,down:D,out:Z,w:.106*big,h:.032*big,lift:.0095,nv:4,uvs:3,point:.012}),'flap'))
  btn.push(need(patch({c:v3(s*px,chest-.012*big,0),right:X,down:D,out:Z,w:.009,h:.009,lift:.0125,nu:2,nv:2,color:new T.Color('#3b2c1e').toArray()}),'button'))
  const along=v3(s,-.25,0).normalize(),a=P(s>0?'LeftShoulder':'RightShoulder').lerp(P(s>0?'LeftArm':'RightArm'),.62)
  const ep=patch({c:v3(a.x,sh.y,a.z),right:v3(s,0,0),down:v3(0,0,s),out:v3(0,1,0),w:.085*big,h:.036,lift:.006,nu:7,nv:3,uvs:3});if(ep)extra.push(ep)
}
const art=async(name,w,h,svg)=>doc.createTexture(name).setMimeType('image/png').setImage(await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">${svg}</svg>`)).png().toBuffer())
const tape=mat('name tape','#ffffff',.9).setBaseColorTexture(await art('tape',256,64,`<rect width="256" height="64" fill="#2f3320"/><rect x="5" y="5" width="246" height="54" fill="none" stroke="#a79a63" stroke-width="3" stroke-dasharray="8 4"/><text x="128" y="47" font-family="Helvetica" font-weight="bold" font-size="42" letter-spacing="6" text-anchor="middle" fill="#e5dcb0">${who}</text>`))
const badge=mat('ranger patch','#ffffff',.9).setBaseColorTexture(await art('badge',256,300,`<path d="M10 12H246V170Q246 250 128 290Q10 250 10 170Z" fill="#21371f" stroke="#c2a95a" stroke-width="12"/><path d="M128 212C60 170 78 104 128 74C178 104 196 170 128 212Z" fill="#6fa544"/><path d="M128 84V246" stroke="#21371f" stroke-width="7"/><text x="128" y="58" font-family="Helvetica" font-weight="bold" font-size="33" letter-spacing="3" text-anchor="middle" fill="#ecdca0">RANGER</text>`))
details.push(write(need(patch({c:v3(-px,chest+.042*big,0),right:X,down:D,out:Z,w:.078*big,h:.0195*big,lift:.004,nv:2}),'tape'),tape))
{const a=P('LeftArm').lerp(P('LeftForeArm'),.36),dir=P('LeftForeArm').sub(P('LeftArm')).normalize(),out=v3(0,0,1).cross(dir).negate().normalize();if(out.x<0)out.negate()
 details.push(write(need(patch({c:a,right:v3(0,0,-1),down:dir,out,w:.058*big,h:.068*big,lift:.003}),'badge'),badge))}
const ride=b=>{for(let i=0;i<b.p.length/3;i++){let q=0,best=9;for(let v=0;v<shirt.p.length/3;v++){const d=(shirt.p[v*3]-b.p[i*3])**2+(shirt.p[v*3+1]-b.p[i*3+1])**2+(shirt.p[v*3+2]-b.p[i*3+2])**2;if(d<best){best=d;q=v}}for(let k=0;k<4;k++){b.j[i*4+k]=shirt.j[q*4+k];b.w[i*4+k]=shirt.w[q*4+k]}}return b}
mesh('Field shirt',[slim(write(fuse(join([shirt,...extra])),shirtMat),1),slim(write(join([ride(tuck(read(sp.buttons,new T.Color('#3b2c1e').toArray()))),...btn]),trim),.4,.01),...details])

// --- body: drop skin that the uniform hides, keep a few face shapes
const body=nodes['Fitted body'].getMesh().listPrimitives()[0]
{const pos=body.getAttribute('POSITION'),jt=body.getAttribute('JOINTS_0'),wt=body.getAttribute('WEIGHTS_0'),e=[],f=[],hands=['Left','Right'].map(s=>P(s+'Hand')),neck=P('Neck').y
 const show=Array.from({length:pos.getCount()},(_,i)=>{jt.getElement(i,e);wt.getElement(i,f);const n=short(order[e[f.indexOf(Math.max(...f))]]);pos.getElement(i,e);const q=v3(...e);return /Hand|Head|Neck/.test(n)||/ForeArm/.test(n)&&hands.some(h=>h.distanceTo(q)<.055)||q.y>neck-.015&&Math.abs(q.x)<.085})
 const ix=body.getIndices().getArray(),keep=[];for(let i=0;i<ix.length;i+=3)if(show[ix[i]]&&show[ix[i+1]]&&show[ix[i+2]])keep.push(ix[i],ix[i+1],ix[i+2]);body.setIndices(acc('SCALAR',new Uint32Array(keep)))}
const wanted=['eyeBlinkLeft','eyeBlinkRight','mouthSmileLeft','mouthSmileRight','browInnerUp']
for(const name of ['Fitted body','Individual brow hairs','Articulated lashes','Right eye','Left eye']){
  const m=nodes[name].getMesh(),names=m.getExtras().targetNames,eye=/eye$/.test(name),use=eye?[]:wanted
  for(const p of m.listPrimitives()){const t=p.listTargets();t.forEach((x,i)=>{if(!use.includes(names[i]))p.removeTarget(x);else x.listSemantics().forEach(k=>k!=='POSITION'&&k!=='NORMAL'&&x.setAttribute(k,null))})
    for(const k of p.listSemantics())if(k.startsWith('_')||['TANGENT','TEXCOORD_1'].includes(k))p.setAttribute(k,null)
    slim(p,{'Fitted body':.42,'Individual brow hairs':.6,'Articulated lashes':.6}[name]??.5,.0006)}
  m.setWeights(use.map(()=>0)).setExtras({targetNames:names.filter(n=>use.includes(n))})
}

// --- hat: an oval field hat sized to this head, band tilted down at the back
const hairNode=nodes['Baked hair cards'],hp=hairNode.getMesh().listPrimitives()[0],hair=read(hp),hm=world(hairNode),hn=new T.Matrix3().getNormalMatrix(hm)
const hc=[];for(let i=0;i<hair.p.length/3;i++){const q=v3(...hair.p.slice(i*3,i*3+3)).applyMatrix4(hm),n=v3(...hair.n.slice(i*3,i*3+3)).applyMatrix3(hn).normalize();hair.p.splice(i*3,3,...q.toArray());hair.n.splice(i*3,3,...n.toArray());hc.push(...hp.getAttribute('COLOR_0').getElement(i,[]).slice(0,3))}
hair.c=hc
const ec=root.listNodes().filter(n=>/eye$/.test(n.getName())).map(n=>{const p=n.getMesh().listPrimitives()[0].getAttribute('POSITION');return (p.getMin([])[1]+p.getMax([])[1])/2})[0]
const H=J.Head,tilt=z=>.2*z,bandY=ec+.041;let x1=0,z1=-1,z0=1,top=0
{const bp=body.getAttribute('POSITION'),e=[];const see=(x,y,z)=>{if(z>-.125){if(Math.abs(y-tilt(z)-bandY)<.02){x1=Math.max(x1,Math.abs(x));z1=Math.max(z1,z);z0=Math.min(z0,z)}top=Math.max(top,y)}}
 for(const i of new Set(body.getIndices().getArray()))see(...bp.getElement(i,e));top=Math.max(top,bandY+.085)}
const A=x1+.0085,B=(z1-z0)/2+.0085,cz=(z1+z0)/2,crown=top+.022
// hair above the band has to fit inside the crown
for(let i=0;i<hair.p.length;i+=3){const [x,y,z]=hair.p.slice(i,i+3),k=Math.hypot(x/(A-.006),(z-cz)/(B-.006));if(y-tilt(z)>bandY-.012&&k>1&&z>-.16){hair.p[i]=x/k;hair.p[i+2]=cz+(z-cz)/k}if(hair.p[i+1]>crown-.008)hair.p[i+1]=crown-.008}
// strands the hat would press over the face
{const keep=[];for(let i=0;i<hair.i.length;i+=3){const t=hair.i.slice(i,i+3);if(!t.some(k=>{const y=hair.p[k*3+1],z=hair.p[k*3+2];return z>cz+.07&&Math.abs(hair.p[k*3])<.05&&y-tilt(z)<bandY+.004}))keep.push(...t)}hair.i=keep}
{const prof=[[1,-.004,0],[1.02,.014,0],[1.0,.045,0],[.95,.07,0],[.86,crown-bandY-.006,0],[.6,crown-bandY+.002,0],[0,crown-bandY-.008,0]],brim=[[1,-.004],[1,0,.004],[1,-.002,.03],[1,-.007,.058],[1,-.009,.084],[1,-.0125,.0845],[1,-.0105,.058],[1,-.0055,.03],[1,-.006,0]],seg=48
 const lathe=(rows,f)=>{const o={p:[],n:[],uv:[],j:[],w:[],c:[],i:[]};rows.forEach((r,a)=>{for(let s=0;s<=seg;s++){const t=s/seg*2*Math.PI;o.p.push(...f(r,t));o.uv.push(s/seg*12,a*.9);o.j.push(H,0,0,0);o.w.push(1,0,0,0)}});for(let a=0;a<rows.length-1;a++)for(let s=0;s<seg;s++){const q=a*(seg+1)+s;o.i.push(q,q+1,q+seg+1,q+1,q+seg+2,q+seg+1)}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(o.p,3));g.setIndex(o.i);g.computeVertexNormals();o.n=Array.from(g.attributes.normal.array);for(let a=0;a<rows.length;a++)for(let k=0;k<3;k++){const q=a*(seg+1)*3+k;const m=(o.n[q]+o.n[q+seg*3])/2;o.n[q]=o.n[q+seg*3]=m}return o}
 const at=(x,y,z)=>[x,y+tilt(z),z]
 const c=lathe(prof,([k,y],t)=>{const dent=k<.9?-.011*Math.exp(-((Math.sin(t)*k)**2)*9):0;return at(Math.sin(t)*A*k,bandY+y+dent,cz+Math.cos(t)*B*k)})
 const b=lathe(brim,([,y,r=0],t)=>at(Math.sin(t)*(A+r),bandY+y+(r/.074)**2*.013*Math.sin(t)**2-(r/.074)*.007*Math.cos(t)**2,cz+Math.cos(t)*(B+r)))
 const band=lathe([[1.028,.001],[1.034,.003],[1.034,.021],[1.022,.023]],([k,y],t)=>at(Math.sin(t)*A*k,bandY+y,cz+Math.cos(t)*B*k))
 const felt=shirtMat.clone().setName('hat').setBaseColorFactor([...new T.Color('#5d5436').toArray(),1])
 mesh('Field hat',[write(join([c,b]),felt),write(band,mat('hat band','#33241a',.6))])}

// --- hair: skinned, with a three-bone ponytail for JS
const hairMat=hp.getMaterial();hairMat.setExtension('KHR_materials_anisotropy',null).setAlphaMode('MASK').setAlphaCutoff(.3)
const ibm=m=>m.clone().invert().toArray(),hs=doc.createSkin('hair').addJoint(joints[H]),mats=[...ibm(world(joints[H]))];hair.j=[];hair.w=[]
let tails=[]
if(who==='JS'){let low=9;for(let i=0;i<hair.p.length;i+=3)low=Math.min(low,hair.p[i+1]);const tieY=ec+.02,len=(tieY-low)/3;let par=joints[H],pw=world(joints[H])
  for(let k=0;k<3;k++){const w=new T.Matrix4().makeTranslation(0,tieY-len*k,-.135-.008*k),l=pw.clone().invert().multiply(w),p=v3(),q=new T.Quaternion(),s=v3();l.decompose(p,q,s);const n=doc.createNode('Tail'+(k+1)).setTranslation(p.toArray()).setRotation(q.toArray());par.addChild(n);hs.addJoint(n);mats.push(...ibm(w));par=n;pw=w;tails.push(n)}
  for(let i=0;i<hair.p.length;i+=3){const y=hair.p[i+1],z=hair.p[i+2],a=Math.max(sm(-.112,-.14,-z*-1),y<ec-.07?1:0)*(z<-.06?1:0),t=clamp((tieY-y)/len,0,2.999),k=Math.floor(t),f=sm(.55,1,t-k),b=Math.min(k+1,2);hair.j.push(0,k+1,b+1,0);hair.w.push(1-a,a*(1-f),a*f,0)}
}else for(let i=0;i<hair.p.length;i+=3){hair.j.push(0,0,0,0);hair.w.push(1,0,0,0)}
hs.setInverseBindMatrices(acc('MAT4',new Float32Array(mats)))
mesh('Hair',[write(hair,hairMat)],hs)
for(const n of ['Baked hair cards','Teeth'])nodes[n].dispose()
for(const n of root.listNodes())if(n.getMesh()&&['Lace-up boots','Cargo jeans','Eyelet belt','Field shirt'].includes(n.getName())&&n===nodes[n.getName()])n.dispose()

// --- motion capture from three.js' Soldier, moved bone by bone onto this skeleton
const src=await io.read(S+'src3/Soldier.glb'),sr=src.getRoot(),sn=Object.fromEntries(sr.listNodes().map(n=>[short(n.getName()),n]))
const clips=Object.fromEntries(sr.listAnimations().map(a=>[a.getName(),a]))
const tracks=a=>a.listChannels().map(c=>{const s=c.getSampler(),path=c.getTargetPath(),t=Array.from(s.getInput().getArray()),o=s.getOutput(),K=path==='rotation'?T.QuaternionKeyframeTrack:T.VectorKeyframeTrack,v=[];for(let i=0;i<o.getCount();i++)v.push(...o.getElement(i,[]));const f=new K('x.'+(path==='rotation'?'quaternion':'position'),t,v).createInterpolant();return {n:c.getTargetNode(),path,f,end:t.at(-1)}})
const pose=(tr,t)=>{for(const {n,path,f} of tr){const v=Array.from(f.evaluate(t));if(path==='rotation')n.setRotation(v);if(path==='translation')n.setTranslation(v);if(path==='scale')n.setScale(v)}}
const Q=m=>{const q=new T.Quaternion();m.decompose(v3(),q,v3());return q},sw=k=>world(sn[k]),sp3=k=>v3().setFromMatrixPosition(sw(k))
pose(tracks(clips.TPose),0)
const fwd=sp3('LeftToeBase').sub(sp3('LeftFoot')),F=new T.Quaternion().setFromAxisAngle(v3(0,1,0),-Math.atan2(fwd.x,fwd.z))
const map=Object.keys(J).filter(k=>sn[k]),child={Arm:'ForeArm',ForeArm:'Hand',Hand:'HandMiddle1',UpLeg:'Leg',Leg:'Foot'},srcRef={},dstRef={}
for(const k of map){srcRef[k]=F.clone().multiply(Q(sw(k)));dstRef[k]=Q(world(joints[J[k]]))
  const m=k.match(/^(Left|Right)(Arm|ForeArm|Hand|UpLeg|Leg)$/),fin=k.match(/^(.*Hand[A-Z][a-z]+)([12])$/),c=m?m[1]+child[m[2]]:fin?fin[1]+(+fin[2]+1):null
  if(c&&sn[c]&&J[c]!==undefined){const a=P(c).sub(P(k)).normalize(),b=sp3(c).sub(sp3(k)).applyQuaternion(F).normalize();dstRef[k]=new T.Quaternion().setFromUnitVectors(a,b).multiply(dstRef[k])}}
const ratio=(P('Hips').y-P('LeftFoot').y)/(sp3('Hips').y-sp3('LeftFoot').y),hip0=sp3('Hips'),dhip=P('Hips'),hipPar=world(joints[J.Hips].getParentNode()).invert(),parent=joints.map(j=>joints.indexOf(j.getParentNode()))
const restQ=joints.map(j=>new T.Quaternion(...j.getRotation())),restP=joints.map(j=>v3(...j.getTranslation()))
const m2=k=>/^(Left|Right)(Arm|ForeArm)$/.test(k),calm=restQ.map(q=>q.clone()),restW=Q(world(joints[J.Hips]))
for(const sd of ['Left','Right'])for(const [k,ax,an] of [['Arm',v3(0,0,1),-.3],['ForeArm',v3(1,0,0),-.22]]){const i=J[sd+k],w=Q(world(joints[i])),p=Q(world(joints[parent[i]]));calm[i]=p.invert().multiply(new T.Quaternion().setFromAxisAngle(ax,an*(ax.z?(sd==='Left'?1:-1):1)).multiply(w))}
const stats={sole:-.033}
for(const name of ['Idle','Walk','Run']){
  const tr=tracks(clips[name]),end=Math.max(...tr.map(t=>t.end)),n=Math.round(end*30),time=Array.from({length:n+1},(_,i)=>i/n*end),rot=joints.map(()=>[]),hips=[],feet=[]
  for(const t of time){pose(tr,t);const W=[],WP=[];
    joints.forEach((j,i)=>{const k=short(j.getName()),pq=parent[i]<0?Q(hipPar.clone().invert()):W[parent[i]]
      if(sn[k]){W[i]=F.clone().multiply(Q(sw(k))).multiply(srcRef[k].clone().invert()).multiply(dstRef[k]);const m=k.match(/^(Left|Right)Arm$/);if(m)W[i].premultiply(new T.Quaternion().setFromAxisAngle(v3(0,0,1),(m[1]==='Left'?1:-1)*.1))}
      else W[i]=pq.clone().multiply(restQ[i])
      if(name==='Idle'&&parent[i]>=0){ // the capture stands rifle-ready: keep its breathing and sway, settle the stance
        const own=pq.clone().invert().multiply(W[i]),ease=restQ[i].clone();if(m2(k))ease.copy(calm[i]);W[i]=pq.clone().multiply(own.slerp(ease,.78))}
      else if(name==='Idle')W[i].slerp(restW,.78)
      const l=pq.clone().invert().multiply(W[i]).normalize(),pr=rot[i].slice(-4);if(pr.length&&pr[0]*l.x+pr[1]*l.y+pr[2]*l.z+pr[3]*l.w<0)l.set(-l.x,-l.y,-l.z,-l.w);rot[i].push(l.x,l.y,l.z,l.w)
      WP[i]=parent[i]<0?dhip.clone().add(sp3('Hips').sub(hip0).applyQuaternion(F).multiplyScalar(ratio*(name==='Idle'?.22:1))):restP[i].clone().applyQuaternion(pq).add(WP[parent[i]])
      if(parent[i]<0)hips.push(...WP[i].clone().applyMatrix4(hipPar).toArray())})
    feet.push(['Left','Right'].map(s=>WP[J[s+'ToeBase']]))}
  // ground speed: how fast a planted toe slides backwards under the body
  const sp=[];for(let i=1;i<feet.length;i++)for(const s of [0,1]){const a=feet[i-1][s],b=feet[i][s];sp.push([b.y,(a.z-b.z)/(time[i]-time[i-1])])}
  const low=sp.sort((a,b)=>a[0]-b[0]).slice(0,Math.ceil(sp.length*.3)).map(x=>x[1]).sort((a,b)=>a-b);stats[name]={speed:+low[low.length>>1].toFixed(3),toe:+Math.min(...feet.flat().map(f=>f.y)).toFixed(3),length:+end.toFixed(3)}
  const an=doc.createAnimation(name),inp=acc('SCALAR',new Float32Array(time)),ch=(node,path,type,arr)=>{const s=doc.createAnimationSampler().setInput(inp).setOutput(acc(type,new Float32Array(arr)));an.addSampler(s).addChannel(doc.createAnimationChannel().setSampler(s).setTargetNode(node).setTargetPath(path))}
  joints.forEach((j,i)=>ch(j,'rotation','VEC4',rot[i]));ch(joints[J.Hips],'translation','VEC3',hips)
}
stats.restToe=+P('LeftToeBase').y.toFixed(3);stats.restHips=+dhip.y.toFixed(3)
for(const n of root.listNodes())n.setExtras({});nodes[who].setExtras(stats)
await doc.transform(dedup(),prune(),resample(),textureCompress({encoder:sharp,targetFormat:'webp',resize:[1024,1024],quality:86}),meshopt({encoder:MeshoptEncoder,level:'medium'}))
await io.write(OUT,doc)
let tris=0;for(const m of root.listMeshes())for(const p of m.listPrimitives()){const c=p.getIndices().getCount()/3;tris+=c;console.log('  ',m.getName(),p.getMaterial().getName(),c)}
console.log(who,tris,'tris',JSON.stringify(stats),'band',bandY.toFixed(3),'hat',A.toFixed(3),B.toFixed(3),'tails',tails.length)
