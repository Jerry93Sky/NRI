import * as T from 'three';

// Orthographic camera: one depth unit always covers the same world distance.
// Opposite samples remove the constant slope of a flat road or bridge.
export function finishPass(renderer:T.WebGLRenderer, profile:'low'|'balanced'|'high'|'ultra'){
  if(profile==='low'||profile==='balanced')return {paint:(_camera:T.OrthographicCamera,draw:()=>void)=>draw(),dispose(){}};
  const hdr=renderer.extensions.has('EXT_color_buffer_float');
  const target=new T.WebGLRenderTarget(1,1,{
    type:hdr?T.HalfFloatType:T.UnsignedByteType,
    depthTexture:new T.DepthTexture(1,1),
    samples:Math.min(4,renderer.capabilities.maxSamples),
  });
  const scene=new T.Scene(), lens=new T.OrthographicCamera(-1,1,1,-1,0,2);
  const inverse=new T.Vector2(), view=new T.Vector2();
  const material=new T.ShaderMaterial({
    uniforms:{frame:{value:target.texture},depthMap:{value:target.depthTexture},inverseSize:{value:inverse},
      worldUV:{value:view},rangeZ:{value:120}},
    depthTest:false,depthWrite:false,
    vertexShader:`varying vec2 coord;
    void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`
    varying vec2 coord;
    uniform sampler2D frame,depthMap;
    uniform vec2 inverseSize,worldUV;
    uniform float rangeZ;
    void main(){
      vec3 center=texture2D(frame,coord).rgb;
      float here=texture2D(depthMap,coord).r;
      float occlusion=0.;
      vec3 bloom=vec3(0.);
      const int count=${profile==='ultra'?12:8};
      for(int i=0;i<count;i++){
        float f=(float(i)+.5)/float(count);
        float angle=float(i)*2.399963;
        vec2 axis=vec2(cos(angle),sin(angle));
        float r=.017+f*f*.27;
        vec2 offset=axis*worldUV*r;
        float a=(here-texture2D(depthMap,coord+offset).r)*rangeZ;
        float b=(here-texture2D(depthMap,coord-offset).r)*rangeZ;
        float ridge=max(a,b);
        float curve=max(0.,a+b);
        occlusion+=smoothstep(.006,.013+.34*r,curve)*smoothstep(.007,.67*r+.02,ridge)
          *(1.-smoothstep(.11,.47+r,ridge));
        vec3 sampleLight=texture2D(frame,coord+axis*inverseSize*(1.5+f*10.)).rgb;
        bloom+=max(vec3(0.),sampleLight-.68)*min(1.,3./max(.1,sampleLight.r));
      }
      vec3 neighbors=(texture2D(frame,coord+vec2(inverseSize.x,0.)).rgb+texture2D(frame,coord-vec2(inverseSize.x,0.)).rgb+
        texture2D(frame,coord+vec2(0.,inverseSize.y)).rgb+texture2D(frame,coord-vec2(0.,inverseSize.y)).rgb)*.25;
      vec3 c=center+clamp(.38*(center-neighbors),-.17*center,.22*center);
      c*=1.-.83*occlusion/float(count);
      c+=.24*bloom/float(count);
      float luminance=dot(c,vec3(.2126,.7152,.0722));
      c=mix(vec3(luminance),c,1.09);
      c*=mix(vec3(.92,.995,1.09),vec3(1.09,1.015,.94),smoothstep(.045,.6,luminance));
      c=max(vec3(.002,.003,.004),c*1.055-.004);
      c*=1.-.35*dot(coord-.5,coord-.5);
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`
  });
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),material);
  quad.frustumCulled=false;scene.add(quad);
  return {
    paint(camera:T.OrthographicCamera,draw:()=>void){
      renderer.getDrawingBufferSize(inverse);
      target.setSize(inverse.x,inverse.y);
      inverse.set(1/inverse.x,1/inverse.y);
      view.set(1/(camera.right-camera.left),1/(camera.top-camera.bottom));
      material.uniforms.rangeZ.value=camera.far-camera.near;
      const previous=renderer.getRenderTarget();
      try{renderer.setRenderTarget(target);draw()}
      finally{renderer.setRenderTarget(previous)}
      renderer.render(scene,lens);
    },
    dispose(){quad.geometry.dispose();target.dispose();material.dispose()}
  };
}
