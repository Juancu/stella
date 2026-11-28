import * as THREE from 'three';
import settings from '../nebula-settings.json';

const vertex = "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}";
const fragment = "precision highp float;varying vec2 vUv;uniform vec2 resolution;uniform float seed,scale,warp,detail,coverage,dust,stretch,angle,brightness,contrast,saturation,variation,vignette,stars,starSize,starLight,glow;uniform vec3 background,color1,color2,color3,color4;uniform float dustDensity,dustVolume,loopWidth,scrollOffset,scrollPhase,cloudTime,opacity,zoom,lookX,lookY;\nfloat hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}float fbm(vec2 p){float v=0.,a=.52;mat2 m=mat2(.8,.6,-.6,.8);for(int i=0;i<7;i++){v+=a*noise(p);p=m*p*2.04+17.3;a*=mix(.32,.57,detail);}return v;}\nfloat hash3(vec3 p){p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);}\nfloat noise3(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(hash3(i),hash3(i+vec3(1,0,0)),f.x),mix(hash3(i+vec3(0,1,0)),hash3(i+vec3(1,1,0)),f.x),f.y),mix(mix(hash3(i+vec3(0,0,1)),hash3(i+vec3(1,0,1)),f.x),mix(hash3(i+vec3(0,1,1)),hash3(i+vec3(1,1,1)),f.x),f.y),f.z);}\nfloat fbm3(vec3 p){float v=0.,a=.52;for(int i=0;i<6;i++){v+=a*noise3(p);p=p.yzx*2.04+17.3;a*=mix(.32,.57,detail);}return v;}\nvoid main(){vec2 uv=vUv;float aspect=resolution.x/resolution.y;vec2 suv=(uv-.5)/max(zoom,.001);float worldX=suv.x*aspect+lookX+(scrollPhase+scrollOffset)*loopWidth;float theta=6.28318530718*fract(worldX/loopWidth);float radius=loopWidth/6.28318530718;vec3 p=vec3(cos(theta)*radius/stretch,sin(theta)*radius/stretch,suv.y+lookY);float r=angle*.0174532925;p.xz=mat2(cos(r),sin(r),-sin(r),cos(r))*p.xz;p=p*scale+vec3(mod(seed,997.)*.137,mod(seed,991.)*.213,mod(seed,983.)*.117);vec3 t=vec3(cloudTime*.37,-cloudTime*.21,cloudTime*.29);vec3 q=vec3(fbm3(p+5.2+t),fbm3(p+vec3(8.3,2.8,4.1)-t),fbm3(p-9.2+t));vec3 w=p+warp*(q-.45)*3.;vec3 z=vec3(fbm3(w+12.+t),fbm3(w-7.-t),fbm3(w+23.+t));w+=warp*(z-.45)*1.7;float n=fbm3(w+t*.25);float broad=fbm3(p*.62+32.+t*.15);float density=smoothstep(.63-coverage*.48,.91-coverage*.42,n*.76+broad*.24);float fil=1.-abs(2.*fbm3(w*1.8+21.)-1.);float dustField=fbm3(w/dustVolume-23.+t*.3);float threshold=mix(.12,.85,dustDensity);float darkMask=1.-smoothstep(threshold-.12,threshold+.12,dustField);density*=1.-dust*darkMask;density=pow(max(density,0.),contrast);float hue=clamp(fbm3(w*variation*.65+vec3(31,72,19))*1.8-.35,0.,1.);vec3 c=mix(color1,color2,smoothstep(0.,.35,hue));c=mix(c,color3,smoothstep(.35,.68,hue));c=mix(c,color4,smoothstep(.68,1.,hue));float lum=dot(c,vec3(.2126,.7152,.0722));c=max(vec3(0),mix(vec3(lum),c,saturation));vec3 col=background+c*density*brightness*(.65+fil*.7);col+=c*pow(density,3.)*brightness*.45;float starPeriod=floor(loopWidth*180.);vec2 sp=vec2(worldX/loopWidth*starPeriod,uv.y*180.);vec2 cell=floor(sp);cell.x=mod(cell.x,starPeriod);float h=hash(cell+seed);vec2 offset=vec2(hash(cell+19.+seed),hash(cell+83.+seed))*.7+.15;float d=length(fract(sp)-offset);float starActive=step(1.-stars*.12,h)*step(.0001,stars);float size=starSize*mix(.025,.10,pow(hash(cell+3.),5.));float s=exp(-d*d/max(.000001,size*size));s+=glow*.22*exp(-d*d/max(.000001,size*size*12.));vec3 tint=mix(vec3(.65,.8,1.),vec3(1.,.78,.55),hash(cell+51.));col+=starActive*s*tint*starLight;col*=1.-vignette*smoothstep(.15,.72,length(uv-.5));float cover=smoothstep(.05,.45,density);float alpha=cover*opacity;gl_FragColor=vec4(clamp(col,0.,1.)*alpha,alpha);}";

export function createNebula() {
  const values = { ...settings, stars: 0 };
  const uniforms = {
    resolution: { value: new THREE.Vector2(1, 1) },
    scrollPhase: { value: 0 },
    cloudTime: { value: 0 },
    opacity: { value: 1 },
    zoom: { value: 1 },
    lookX: { value: 0 },
    lookY: { value: 0 },
  };
  for (const [key, value] of Object.entries(values)) {
    uniforms[key] = {
      value: typeof value === 'string' ? new THREE.Color(value).convertLinearToSRGB() : value,
    };
  }
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: vertex,
    fragmentShader: fragment,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    transparent: true,
    premultipliedAlpha: true,
  });
  const scene = new THREE.Scene();
  const camera = new THREE.Camera();
  scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material));
  let phase = 0;
  let cloudClock = 0;
  return {
    scene,
    camera,
    brightness: values.brightness,
    setOpacity(amount) { material.uniforms.opacity.value = amount; },
    setBrightness(amount) { material.uniforms.brightness.value = amount; },
    step(dt, width, height, lookX, lookY, zoom) {
      const loop = values.loopWidth || 1;
      phase = ((phase + dt * values.scrollSpeed / loop) % 1 + 1) % 1;
      cloudClock += dt * values.cloudSpeed;
      material.uniforms.scrollPhase.value = phase;
      material.uniforms.cloudTime.value = cloudClock;
      material.uniforms.lookX.value = lookX;
      material.uniforms.lookY.value = lookY;
      material.uniforms.zoom.value = zoom;
      material.uniforms.resolution.value.set(width, height);
    },
  };
}
