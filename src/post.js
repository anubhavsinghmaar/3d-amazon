import * as T from 'three'
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { frame, screenVertex } from './glsl.js'
import { FALLS_Z, riverX } from './world.js'

// Half-resolution contact shading from depth alone.
const ao = frame + `varying vec2 vUv;
vec2 snap(vec2 u){return (floor(u*res)+.5)/res;} // half-size pixels fall on the seam between depth texels
void main(){
 vec2 at=snap(vUv);
 float d=texture(tDepth,at).r; if(d>=1.){gl_FragColor=vec4(1.);return;}
 vec3 p=viewAt(at,d); vec2 px=1./res;
 vec3 r=viewAt(at+vec2(px.x,0.),texture(tDepth,at+vec2(px.x,0.)).r)-p,l=p-viewAt(at-vec2(px.x,0.),texture(tDepth,at-vec2(px.x,0.)).r);
 vec3 u=viewAt(at+vec2(0.,px.y),texture(tDepth,at+vec2(0.,px.y)).r)-p,b=p-viewAt(at-vec2(0.,px.y),texture(tDepth,at-vec2(0.,px.y)).r);
 vec3 n=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(b.z)<abs(u.z)?b:u));
 float R=1.1,rad=min(R*projM[1][1]*.5/-p.z,.16),o=0.,j=ign(gl_FragCoord.xy);
 for(int i=0;i<9;i++){
  float a=(float(i)+j)*2.39996,q=(float(i)+.5)/9.; vec2 s=at+vec2(cos(a)*res.y/res.x,sin(a))*rad*q; s=snap(s);
  vec3 v=viewAt(s,texture(tDepth,s).r)-p; float vv=dot(v,v);
  o+=max(0.,dot(v,n)/sqrt(vv+1e-4)-.12)*smoothstep(R*R*2.,0.,vv);
 }
 gl_FragColor=vec4(vec3(clamp(1.-o/9.*2.6,0.,1.)),1.);
}`
const occlude = frame + `varying vec2 vUv; uniform sampler2D tAO;
void main(){
 float d=texture(tDepth,vUv).r; vec3 c=texture(tScene,vUv).rgb;
 if(d>=1.){gl_FragColor=vec4(skyColor(normalize(mat3(invV)*viewAt(vUv,d))),1.);return;}
 float z=viewAt(vUv,d).z,s=0.,w=0.;
 for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){
  vec2 u=vUv+vec2(i,j)*2.2/res; float k=exp(-abs(viewAt(u,texture(tDepth,u).r).z-z)*4.)+1e-4;
  s+=k*texture(tAO,u).r;w+=k;
 }
 float lum=dot(c,vec3(.3,.6,.1));
 gl_FragColor=vec4(min(c,vec3(5.))*mix(s/w,1.,smoothstep(.25,1.6,lum)*.7),1.);
}`
// Humid air marched through the sun's shadow map: this is where the light shafts come from.
const air = frame + `varying vec2 vUv; uniform vec3 fall; uniform float wetAir;
float density(vec3 p){
 float m=.006+.011*exp(-max(p.y,0.)*.16);
 m*=.55+.9*vn(p.xz*.09+vec2(time*.05,p.y*.13));
 vec3 q=(p-fall)*vec3(.11,.17,.085); return (m+.04*exp(-dot(q,q)))*wetAir;
}
void main(){
 float d=texture(tDepth,vUv).r; vec3 v=viewAt(vUv,d); float far=d>=1.?160.:length(v);
 vec3 dir=normalize(mat3(invV)*v); float reach=min(far,62.),j=ign(gl_FragCoord.xy);
 float c=dot(dir,sunDir),g=.72,hg=(1.-g*g)/pow(1.+g*g-2.*g*c,1.5)/(4.*PI);
 vec3 sun=sunColor*(hg*1.7+.06),sum=vec3(0.); float T_=1.; const int N=22;
 for(int i=0;i<N;i++){
  float a=float(i)/float(N),b=float(i+1)/float(N); a*=a;b*=b;
  float t=mix(a,b,j)*reach,dt=(b-a)*reach; vec3 p=eye+dir*t; float k=density(p),s=exp(-k*dt);
  vec3 amb=vec3(.15,.225,.16)*mix(.35,1.3,smoothstep(0.,26.,p.y));
  sum+=T_*(1.-s)*(amb+sun*lit(p)); T_*=s;
 }
 if(far>reach){
  vec3 p=eye+dir*mix(reach,far,.4); float s=exp(-density(p)*(far-reach)*(d>=1.?.35:1.15));
  sum+=T_*(1.-s)*(vec3(.16,.235,.18)*mix(.6,1.5,smoothstep(0.,26.,p.y))+sun*.4); T_*=s;
 }
 gl_FragColor=vec4(sum,T_);
}`
const join = frame + `varying vec2 vUv; uniform sampler2D tAir; uniform vec2 airRes;
void main(){
 float z=viewAt(vUv,texture(tDepth,vUv).r).z,w=0.; vec4 s=vec4(0.);
 for(int i=-2;i<=2;i++)for(int j=-2;j<=2;j++){
  vec2 u=vUv+vec2(i,j)/airRes; float zz=viewAt(u,texture(tDepth,u).r).z;
  float k=exp(-abs(zz-z)/(.35-z*.05))+1e-4; s+=k*texture(tAir,u);w+=k;
 }
 s/=w; gl_FragColor=vec4(texture(tScene,vUv).rgb*s.a+s.rgb,1.);
}`
// Lens and print: slight fringing, filmic curve, warm lights over cool shadows, grain.
const film = `varying vec2 vUv; uniform sampler2D tScene; uniform vec2 res; uniform float time,exposure;
vec3 curve(vec3 v){v=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777)*v;
 vec3 a=v*(v+.0245786)-.000090537,b=v*(.983729*v+.432951)+.238081;
 return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602)*(a/b),0.,1.);}
float n(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
void main(){
 vec2 q=vUv-.5; float r2=dot(q,q); vec2 off=q*r2*.0045,px=1./res;
 vec3 c=vec3(texture2D(tScene,vUv+off).r,texture2D(tScene,vUv).g,texture2D(tScene,vUv-off).b);
 vec3 soft=(texture2D(tScene,vUv+vec2(px.x,0.)).rgb+texture2D(tScene,vUv-vec2(px.x,0.)).rgb+texture2D(tScene,vUv+vec2(0.,px.y)).rgb+texture2D(tScene,vUv-vec2(0.,px.y)).rgb)*.25;
 c=max(c+clamp(c-soft,-.12,.12)*.45,0.);
 c=curve(c*exposure); float l=dot(c,vec3(.2126,.7152,.0722));
 c*=mix(vec3(.93,1.,1.03),vec3(1.04,1.,.93),smoothstep(.04,.6,l));
 c=mix(vec3(l),c,1.06)*(1.-r2*.62);
 c=mix(12.92*c,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));
 float g=n(gl_FragCoord.xy+floor(time*24.)*17.13)+n(gl_FragCoord.xy*.5+floor(time*24.)*9.7)-1.;
 gl_FragColor=vec4(c+g*.022*(1.-l*.6),1.);
}`

export function buildPost(renderer, uniforms) {
  const target = (samples = 0) => new T.WebGLRenderTarget(4, 4, { type: T.HalfFloatType, samples, depthBuffer: samples > 0 })
  const main = target(4), a = target(), b = target(), half = target(), fog = target()
  main.depthTexture = new T.DepthTexture(4, 4, T.UnsignedIntType)
  uniforms.tDepth.value = main.depthTexture
  const pass = (fragmentShader, extra) => {
    const own = { ...uniforms, tScene: { value: null }, ...extra }
    const quad = new FullScreenQuad(new T.ShaderMaterial({ uniforms: own, vertexShader: screenVertex, fragmentShader, depthTest: false, depthWrite: false }))
    return (source, to) => {
      own.tScene.value = source
      renderer.setRenderTarget(to)
      quad.render(renderer)
    }
  }
  const airRes = { value: new T.Vector2() }
  const doAO = pass(ao), doOcclude = pass(occlude, { tAO: { value: half.texture } })
  const doAir = pass(air, { fall: { value: new T.Vector3(riverX(FALLS_Z), 1.2, FALLS_Z + 3) }, wetAir: { value: 1 } })
  const doJoin = pass(join, { tAir: { value: fog.texture }, airRes }), exposure = { value: 1.9 }
  const doFilm = pass(film, { exposure })
  const bloom = new UnrealBloomPass(new T.Vector2(4, 4), 0.1, 0.6, 1.8)
  return {
    exposure, main,
    resize(w, h) {
      for (const t of [main, a, b]) t.setSize(w, h)
      for (const t of [half, fog]) t.setSize(w >> 1, h >> 1)
      airRes.value.set(w >> 1, h >> 1)
      bloom.setSize(w, h)
      uniforms.res.value.set(w, h)
    },
    render(scene, overlay, motes, camera) {
      renderer.setRenderTarget(main)
      renderer.render(scene, camera)
      renderer.autoClear = false // everything from here on is layered over that frame
      doAO(null, half)
      doOcclude(main.texture, a)
      doOcclude(main.texture, b)
      // Water reads the finished frame in `a` and draws over its copy in `b`.
      uniforms.tScene.value = a.texture
      renderer.setRenderTarget(b)
      renderer.render(overlay, camera)
      doAir(null, fog)
      doJoin(b.texture, a)
      renderer.setRenderTarget(a)
      renderer.render(motes, camera)
      bloom.render(renderer, null, a, 0, false)
      doFilm(a.texture, null)
      renderer.autoClear = true
    },
  }
}
