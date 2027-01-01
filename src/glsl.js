// Shared by every pass that reads the rendered frame.
export const frame = /* glsl */ `
uniform sampler2D tScene,tDepth; uniform vec2 res; uniform mat4 invP,invV,projM,viewM; uniform vec3 eye,sunDir,sunColor; uniform float time;
uniform highp sampler2DShadow tShadow; uniform mat4 shadowM;
const float PI=3.14159265;
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=mat2(1.6,1.2,-1.2,1.6)*p;a*=.5;}return s;}
vec3 viewAt(vec2 uv,float d){vec4 p=invP*vec4(vec3(uv,d)*2.-1.,1.);return p.xyz/p.w;}
float lit(vec3 w){vec3 c=(shadowM*vec4(w,1.)).xyz;if(any(greaterThan(abs(c-.5),vec3(.495))))return .45;return texture(tShadow,vec3(c.xy,c.z-.0012));}
vec3 skyColor(vec3 d){
 float s=max(dot(d,sunDir),0.),y=max(d.y,0.);
 vec3 c=mix(vec3(.72,.82,.86),vec3(.16,.36,.72),pow(y,.55))*1.5;
 vec2 q=d.xz/(d.y+.12)*1.1+time*.004;
 float cloud=smoothstep(.42,.75,fb(q))*smoothstep(0.,.2,d.y);
 c=mix(c,vec3(1.9,1.86,1.78)*(.75+.35*fb(q*2.3+4.)),cloud*.8);
 return c+sunColor*(.09*pow(s,8.)+.5*pow(s,90.)+9.*smoothstep(.9993,.9998,s));
}`
export const screenVertex = 'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}'
