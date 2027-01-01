import * as T from 'three'
import { frame } from './glsl.js'
import { riverX, riverW, TOP, FALLS_Z } from './world.js'

const world = 'varying vec3 vW; varying vec2 vUv; void main(){vUv=uv;vec4 w=modelMatrix*vec4(position,1.);vW=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}'

const river = frame + /* glsl */ `
varying vec3 vW; varying vec2 vUv; uniform float fallsZ;
float hgt(vec2 p){return vn(p*vec2(.9,.5))+.5*vn(p*vec2(2.1,1.2)+7.)+.16*vn(p*vec2(5.3,3.4)+3.);}
float surf(vec2 p,float flow){ // two overlapping phases hide the reset of the moving pattern
 float t=time*.45,a=fract(t),b=fract(t+.5);
 return mix(hgt(p-vec2(0.,flow*a*2.)+floor(t)*3.1),hgt(p-vec2(0.,flow*b*2.)+floor(t+.5)*5.7),abs(2.*a-1.));
}
void main(){
 vec2 suv=gl_FragCoord.xy/res; float d0=texture(tDepth,suv).r;
 if(d0<gl_FragCoord.z)discard;
 vec3 V=normalize(vW-eye); float dist=length(vW-eye);
 float churn=vW.y<1.?exp(-max(0.,vW.z-fallsZ-1.5)*.22):.4;
 float e=.06+dist*.006,k=mix(.055,.3,churn)/(1.+dist*.03),flow=mix(1.1,2.2,churn);
 float h=surf(vW.xz,flow);
 vec2 g=vec2(surf(vW.xz+vec2(e,0.),flow)-h,surf(vW.xz+vec2(0.,e),flow)-h)/e;
 vec3 N=normalize(vec3(-g.x*k,1.,-g.y*k));
 vec3 vp=(viewM*vec4(vW,1.)).xyz;
 vec3 behind=viewAt(suv,d0); float thick=length(behind-vp);
 vec2 ruv=clamp(suv+N.xz*.09*min(thick,1.)/(1.+dist*.1),.001,.999);
 float d1=texture(tDepth,ruv).r;
 if(d1<gl_FragCoord.z)ruv=suv;else thick=length(viewAt(ruv,d1)-vp);
 float sh=lit(vW+vec3(0.,.05,0.));
 vec3 trans=exp(-thick*vec3(.85,.42,.62));
 vec3 body=vec3(.028,.05,.026)*(.5+1.6*sh);
 vec3 under=texture(tScene,ruv).rgb*trans+body*(1.-trans);
 // Screen-space reflection, falling back to the shaded canopy with a gap of sky over the river.
 vec3 R=reflect(V,N); R.y=abs(R.y); vec3 vr=mat3(viewM)*R;
 float up=smoothstep(.55,1.,R.y)*smoothstep(.75,.2,abs(R.x));
 vec3 refl=mix(vec3(.03,.05,.022)+vec3(.05,.075,.025)*R.y,skyColor(R)*.55,up);
 float jit=ign(gl_FragCoord.xy),t=.25+.35*jit;
 for(int i=0;i<22;i++){
  vec3 q=vp+vr*t; vec4 c=projM*vec4(q,1.); vec2 uv=c.xy/c.w*.5+.5;
  if(c.w<0.||any(lessThan(uv,vec2(0.)))||any(greaterThan(uv,vec2(1.))))break;
  float dd=texture(tDepth,uv).r; vec3 s=viewAt(uv,dd); float gap=s.z-q.z;
  if(gap>0.&&gap<.4+t*.22){
   vec2 b=smoothstep(vec2(0.),vec2(.1),uv)*smoothstep(vec2(1.),vec2(.9),uv);
   refl=mix(refl,min(texture(tScene,uv).rgb,vec3(4.)),b.x*b.y);break;
  }
  t*=1.27;t+=.05;
 }
 float F=.02+.98*pow(1.-max(dot(-V,N),0.),5.);
 vec3 col=mix(under,refl,clamp(F,0.,.9));
 vec3 H=normalize(sunDir-V); col+=sunColor*sh*(pow(max(dot(N,H),0.),260.)*1.1+pow(max(dot(N,H),0.),90.)*.12);
 float lace=surf(vW.xz*1.9+3.,flow*1.7);
 float foam=smoothstep(.12,.0,thick)*smoothstep(.75,1.25,lace)*.3+smoothstep(1.5-churn*1.05,1.9-churn*.9,lace+.15*vn(vW.xz*22.))*smoothstep(.04,.3,churn);
 col=mix(col,vec3(.62,.68,.66)*(.28+1.5*sh),clamp(foam,0.,.93));
 gl_FragColor=vec4(col,smoothstep(0.,.07,thick));
}`

const falls = frame + /* glsl */ `
varying vec3 vW; varying vec2 vUv; uniform float layer;
void main(){
 vec2 suv=gl_FragCoord.xy/res; if(texture(tDepth,suv).r<gl_FragCoord.z)discard;
 float y=vUv.y,x=vUv.x; vec2 p=vec2(x*8.+layer*3.7+.35*sin(y*5.+x*9.),0.);
 float v=pow(y,.62);
 float n=fb(vec2(p.x*2.2,v*3.2-time*(1.5+layer*.25)))*.6+fb(vec2(p.x*7.,v*4.5-time*2.3))*.45;
 float rope=vn(vec2(p.x*1.15+layer*9.,v*.7-time*.25));
 float edge=smoothstep(0.,.13,x+(n-.5)*.16)*smoothstep(1.,.87,x-(n-.5)*.16);
 float a=smoothstep(.36-.12*y,.75,n*.72+rope*.42)*edge*mix(.75,1.,y)*smoothstep(0.,.05,y);
 float sh=lit(vW+vec3(0.,0.,.5));
 vec3 c=mix(vec3(.12,.17,.16),vec3(.72,.78,.78),smoothstep(.3,.85,n+.18*y))*(.62+1.5*sh);
 gl_FragColor=vec4(c,a*(layer>0.5?.65:.95));
}`

export function buildWater(scene, uniforms) {
  const make = (geo, fragmentShader, extra) => {
    const m = new T.Mesh(geo, new T.ShaderMaterial({ uniforms: { ...uniforms, ...extra }, vertexShader: world, fragmentShader, transparent: true, depthTest: false, depthWrite: false, side: T.DoubleSide }))
    m.frustumCulled = false
    scene.add(m)
    return m
  }
  const ribbon = (from, to, y) => {
    const n = Math.ceil(Math.abs(to - from)), pos = [], uv = [], idx = []
    for (let i = 0; i <= n; i++) {
      const z = from + ((to - from) * i) / n
      for (const s of [-1, 1]) pos.push(riverX(z) + s * (riverW(z) + 3), y, z), uv.push((s + 1) / 2, i / n)
      if (i < n) idx.push(2 * i, 2 * i + 2, 2 * i + 1, 2 * i + 1, 2 * i + 2, 2 * i + 3)
    }
    const g = new T.BufferGeometry().setIndex(idx)
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    return g
  }
  const z0 = { fallsZ: { value: FALLS_Z } }
  make(ribbon(FALLS_Z - 3.6, -190, TOP), river, z0)
  make(ribbon(FALLS_Z - 2, 200, 0), river, z0)
  for (const layer of [0, 1]) {
    const g = new T.PlaneGeometry(1, 1, 24, 40), p = g.attributes.position, uv = g.attributes.uv
    for (let i = 0; i < p.count; i++) {
      const s = uv.getX(i), t = 1 - uv.getY(i)
      const wide = 2.9 + t * 0.9 + layer * 0.3
      p.setXYZ(i, riverX(FALLS_Z) + (s * 2 - 1) * wide, TOP + 0.04 - (TOP + 0.3) * t * t, FALLS_Z - 4.4 + 5 * t + layer * 0.35 + Math.sin(s * 11 + layer) * 0.22 * t)
      uv.setY(i, t)
    }
    make(g, falls, { layer: { value: layer } })
  }
}
