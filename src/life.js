import * as T from 'three'
import { frame } from './glsl.js'
import { riverX, height, rng } from './world.js'

// Dust and gnats that show up only where a shaft of sun catches them.
export function buildMotes(scene, uniforms) {
  const r = rng(4), n = 2600, g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(Array.from({ length: n * 3 }, r), 3))
  const box = 'vec3 box=vec3(26.,11.,26.);'
  const m = new T.ShaderMaterial({
    uniforms, transparent: true, depthTest: false, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: frame + `varying float vA,vZ; void main(){${box}
      vec3 p=position*box+vec3(sin(time*.31+position.y*40.),sin(time*.23+position.x*50.)*.6-time*.05,cos(time*.27+position.z*45.))*.5;
      p=mod(p-eye,box)-box*.5+eye; vec4 v=viewM*vec4(p,1.); gl_Position=projM*v; vZ=v.z;
      vA=lit(p)*smoothstep(13.,5.,-v.z)*smoothstep(.4,1.4,-v.z)*(.35+.65*fract(position.x*91.));
      gl_PointSize=clamp(res.y*.0055/-v.z,1.2,5.)*(.6+fract(position.z*77.));}`,
    fragmentShader: frame + `varying float vA,vZ; void main(){
      if(viewAt(gl_FragCoord.xy/res,texture(tDepth,gl_FragCoord.xy/res).r).z>vZ)discard;
      gl_FragColor=vec4(sunColor*.16*vA*smoothstep(.5,.1,length(gl_PointCoord-.5)),1.);}`,
  })
  const p = new T.Points(g, m)
  p.frustumCulled = false
  scene.add(p)
}

// Blue morphos over the water, and leaves drifting down from the canopy.
export function buildLife(scene) {
  const flap = { value: 0 }, r = rng(31)
  const wings = new T.PlaneGeometry(0.17, 0.15, 2, 1).rotateX(-Math.PI / 2)
  const wingMat = new T.MeshStandardMaterial({ map: wingTexture(), alphaTest: 0.5, side: T.DoubleSide, roughness: 0.35, metalness: 0.25 })
  wingMat.onBeforeCompile = (s) => {
    s.uniforms.flap = flap
    s.vertexShader = 'uniform float flap;\n' + s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float wa=.25+1.05*sin(flap*(15.+mod(float(gl_InstanceID),3.)*3.)+float(gl_InstanceID)*2.); transformed.y+=abs(position.x)*sin(wa); transformed.x*=cos(wa);`)
  }
  const flies = new T.InstancedMesh(wings, wingMat, 16)
  const leafMat = new T.MeshStandardMaterial({ color: 0x8a6a2c, side: T.DoubleSide, roughness: 0.7 })
  const leaf = new T.CircleGeometry(0.06, 6).scale(0.55, 1, 1)
  const fall = new T.InstancedMesh(leaf, leafMat, 70)
  const seeds = Array.from({ length: 70 }, () => [r(), r(), r(), r()])
  flies.frustumCulled = fall.frustumCulled = false
  flies.castShadow = true
  scene.add(flies, fall)
  const o = new T.Object3D(), p = new T.Vector3(), q = new T.Vector3()
  const route = (i, t, out) => {
    const [a, b, c, d] = seeds[i], z = -44 + a * 100 + 7 * Math.sin(t * 0.13 + b * 9) + 2 * Math.sin(t * 0.61 + c * 7)
    const x = riverX(z) + 4.5 * Math.sin(t * 0.21 + d * 9) + 1.1 * Math.sin(t * 0.9 + a * 9)
    return out.set(x, Math.max(0.3, height(x, z)) + 0.9 + 0.7 * Math.sin(t * 0.5 + b * 6) + 0.16 * Math.sin(t * 5 + c * 6) + c, z)
  }
  return (t, eye) => {
    flap.value = t
    for (let i = 0; i < 16; i++) {
      route(i, t, p)
      o.position.copy(p)
      o.lookAt(route(i, t + 0.15, q))
      o.updateMatrix()
      flies.setMatrixAt(i, o.matrix)
    }
    seeds.forEach(([a, b, c, d], i) => {
      const life = (t * (0.035 + 0.02 * a) + b) % 1, turn = t * (0.8 + c) + d * 9
      const x = Math.floor(eye.x / 40 + 0.5 - (a - 0.5)) * 40 + (a - 0.5) * 40, z = Math.floor(eye.z / 40 + 0.5 - (c - 0.5)) * 40 + (c - 0.5) * 40
      o.position.set(x + Math.sin(turn) * 0.8, Math.max(0, height(x, z)) + 15 * (1 - life), z + Math.cos(turn * 0.8) * 0.8)
      o.rotation.set(Math.sin(turn * 1.7), turn, Math.cos(turn * 1.3))
      o.updateMatrix()
      fall.setMatrixAt(i, o.matrix)
    })
    flies.instanceMatrix.needsUpdate = fall.instanceMatrix.needsUpdate = true
  }
}

function wingTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')
  for (const s of [-1, 1]) {
    g.setTransform(s, 0, 0, 1, 64, 0)
    for (const [colour, k] of [['#0b0a0c', 1], ['#1668d8', 0.8], ['#3fb0ff', 0.45]]) {
      g.fillStyle = colour
      g.beginPath()
      g.ellipse(4 + 28 * k, 42, 28 * k, 34 * k, 0.75, 0, 7)
      g.ellipse(4 + 20 * k, 88, 20 * k, 27 * k, -0.5, 0, 7)
      g.fill()
    }
    g.fillStyle = '#0b0a0c'
    g.fillRect(-1, 34, 3, 60)
  }
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  return t
}
