import * as T from 'three'

const lib = /* glsl */ `
float jh(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float jn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(jh(i),jh(i+vec3(1,0,0)),f.x),mix(jh(i+vec3(0,1,0)),jh(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(jh(i+vec3(0,0,1)),jh(i+vec3(1,0,1)),f.x),mix(jh(i+vec3(0,1,1)),jh(i+vec3(1,1,1)),f.x),f.y),f.z);}
vec3 jungleP(){return transpose(mat3(viewMatrix))*(-vViewPosition-viewMatrix[3].xyz);}
`
const albedo = {
  leaf: '',
  pelt: '',
  // Moss creeps up trunks and settles on whatever faces the sky.
  bark: `
   float jm=smoothstep(.42,.72,jn(jp*1.3)*.6+jn(jp*6.)*.3+jn(jp*21.)*.16-.012*jp.y+.12*jup);
   diffuseColor.rgb=mix(diffuseColor.rgb*.85,vec3(.052,.088,.018)*(.55+.9*jn(jp*37.)),jm*.8);`,
  stone: `
   diffuseColor.rgb*=.62;
   float jm=smoothstep(.5,.8,jup*.62+jn(jp*1.7)*.45+jn(jp*9.)*.22-.12)*smoothstep(.12,.7,jp.y);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.048,.082,.016)*(.5+jn(jp*31.)),jm*.9);
   float jwet=smoothstep(.75,.05,jp.y+.3*jn(jp*3.));
   diffuseColor.rgb*=1.-.55*jwet;`,
}
// Adds what the tree library cannot know about: the canopy above, damp, moss and soft cutout edges.
export function jungle(material, kind) {
  const before = material.onBeforeCompile, key = material.customProgramCacheKey.bind(material)
  const own = Object.hasOwn(material, 'customProgramCacheKey')
  if (kind === 'leaf') material.alphaToCoverage = true
  material.onBeforeCompile = function (s, r) {
    before.call(this, s, r)
    if (s.uniforms.leafTransmission) Object.assign(s.uniforms, { leafTransmission: { value: 5 }, undersideMix: { value: 0 } })
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', lib + 'void main() {')
      .replace('diffuseColor.a = opacity;', '')
      .replace('#include <roughnessmap_fragment>', `
        vec3 jp=jungleP(); float jup=dot(viewMatrix[1].xyz,normalize(vNormal));
        ${albedo[kind]}
        #include <roughnessmap_fragment>
        ${kind === 'leaf' ? 'roughnessFactor=max(roughnessFactor*.9,.42);' : ''}
        ${kind === 'stone' ? 'roughnessFactor=mix(roughnessFactor,.18,jwet);' : ''}`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        float jcan=mix(.62,1.,smoothstep(0.,24.,jp.y));
        reflectedLight.indirectDiffuse*=jcan; reflectedLight.indirectSpecular*=jcan;
        // Light soaking down through the layers of the crown.
        ${kind === 'leaf' ? 'reflectedLight.indirectSpecular*=gl_FrontFacing?.7:.25; reflectedLight.directSpecular=min(reflectedLight.directSpecular,vec3(1.2)); reflectedLight.indirectDiffuse+=diffuseColor.rgb*vec3(.62,.8,.2)*(.12+1.1*smoothstep(2.,20.,jp.y));' : ''}`)
  }
  material.customProgramCacheKey = () => (own ? key() : '') + '-jungle-' + kind
  return material
}

export function groundMaterial(litter, mud, time) {
  const m = new T.MeshStandardMaterial({ map: litter.albedo, normalMap: litter.normal, roughness: 0.95, normalScale: new T.Vector2(1.6, 1.6) })
  for (const set of [litter, mud]) for (const t of Object.values(set)) t.anisotropy = 8
  m.onBeforeCompile = (s) => {
    s.uniforms.tMud = { value: mud.albedo }
    s.uniforms.time = time
    s.vertexShader = s.vertexShader
      .replace('void main() {', 'attribute vec2 zone; varying vec2 vZone; void main() { vZone=zone;')
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', 'uniform sampler2D tMud; uniform float time; varying vec2 vZone;' + lib + 'void main() {')
      .replace('#include <map_fragment>', `
        vec3 jp=jungleP(); float jup=dot(viewMatrix[1].xyz,normalize(vNormal));
        vec2 u2=mat2(.8,-.6,.6,.8)*vMapUv*.43;
        float big=jn(jp*.35),fine=jn(jp*2.7),tiny=jn(jp*15.);
        vec3 leafy=mix(texture2D(map,vMapUv).rgb,texture2D(map,u2).rgb,smoothstep(.35,.65,fine));
        vec3 earth=mix(texture2D(tMud,vMapUv).rgb,texture2D(tMud,u2).rgb,.5);
        float trail=smoothstep(1.35,.3,vZone.y+(fine-.5)*.9);
        float damp=smoothstep(1.7,.2,vZone.x+(fine-.5));
        vec3 col=leafy*(.55+.55*big);
        col=mix(col,earth*.8,max(trail*.75,damp));
        float moss=smoothstep(.5,.72,jn(jp*.8+7.)*.65+tiny*.2+fine*.22)*(1.-trail)*smoothstep(-.1,.5,jp.y);
        col=mix(col,vec3(.05,.085,.017)*(.45+1.1*tiny),moss*.85);
        // Rock wherever the slope is too steep for soil.
        float face=smoothstep(.78,.55,jup+(fine-.5)*.2);
        float strata=jn(vec3(jp.x*.35,jp.y*2.6,jp.z*.35))*.6+jn(jp*vec3(3.,9.,3.))*.4;
        vec3 rock=mix(vec3(.05,.048,.042),vec3(.21,.19,.155),strata)*(.6+.8*tiny);
        rock=mix(rock,vec3(.04,.072,.014)*(.4+tiny),smoothstep(.45,.7,jn(jp*1.1+3.)));
        col=mix(col,rock,face);
        float wet=max(smoothstep(.35,-.05,jp.y),damp*.6);
        col*=1.-.5*wet;
        if(jp.y<0.){ // light bent by the ripples
          vec2 q=jp.xz*1.7; float a=jn(vec3(q,time*.7)),b=jn(vec3(q*1.4+5.,-time*.6));
          col*=1.+3.5*pow(1.-abs(a-b),14.)*smoothstep(0.,-.25,jp.y);
        }
        diffuseColor.rgb=col;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.32,wet*.8);')
      .replace('#include <aomap_fragment>', 'float jcan=mix(.62,1.,smoothstep(0.,24.,jp.y)); reflectedLight.indirectDiffuse*=jcan; reflectedLight.indirectSpecular*=jcan;')
  }
  return m
}
