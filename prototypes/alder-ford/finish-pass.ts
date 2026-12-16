import * as T from 'three';

// Orthographic camera: one depth unit always covers the same world distance.
// Opposite samples remove the constant slope of a flat road or bridge.
export function finishPass(renderer:T.WebGLRenderer, profile:'low'|'balanced'|'high'|'ultra'){
  if(profile==='low'||profile==='balanced')return {target:null,paint:(_camera:T.OrthographicCamera,draw:()=>void,_pressure?:number)=>draw(),dispose(){}};
  // Shade subpixels, including leaf cutouts, specular highlights and normal maps.
  // Limit the additional working set for high-DPI monitors and large windows.
  const ultra=profile==='ultra';
  const limit=Math.min(renderer.capabilities.maxTextureSize,renderer.getContext().getParameter(renderer.getContext().MAX_RENDERBUFFER_SIZE));
  const hdr=renderer.extensions.has('EXT_color_buffer_float');
  const target=new T.WebGLRenderTarget(1,1,{
    type:hdr?T.HalfFloatType:T.UnsignedByteType,
    depthTexture:new T.DepthTexture(1,1),
    samples:ultra?0:Math.min(4,renderer.capabilities.maxSamples),
  });
  const scene=new T.Scene(), lens=new T.OrthographicCamera(-1,1,1,-1,0,2);
  const inverse=new T.Vector2(), view=new T.Vector2();
  const material=new T.ShaderMaterial({
    uniforms:{pressure:{value:0},resolveStep:{value:new T.Vector2()},frame:{value:target.texture},depthMap:{value:target.depthTexture},inverseSize:{value:inverse},
      worldUV:{value:view},rangeZ:{value:120}},
    depthTest:false,depthWrite:false,
    vertexShader:`varying vec2 coord;
    void main(){coord=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader:`
    varying vec2 coord;
    uniform sampler2D frame,depthMap;
    uniform vec2 inverseSize,worldUV,resolveStep;
    uniform float rangeZ,pressure;
    void main(){
      // Resolve in scene-linear space. Zero offset at native scale.
      vec2 slant=vec2(resolveStep.x,-resolveStep.y);
      vec3 center=(texture2D(frame,coord+resolveStep).rgb+texture2D(frame,coord-resolveStep).rgb+
                   texture2D(frame,coord+slant).rgb+texture2D(frame,coord-slant).rgb)*.25;
      float here=texture2D(depthMap,coord).r;
      float occlusion=0.;
      vec3 bloom=vec3(0.);
      const int count=${profile==='ultra'?12:8};
      for(int i=0;i<count;i++){
        if(pressure>1.5 && i>=4)break;
        float f=(float(i)+.5)/(pressure>1.5?4.:float(count));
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
      // Keep local contrast in midtones without ringing at silhouettes.
      vec3 detail=center-neighbors;
      vec3 c=center+clamp(.32*detail/(1.+12.*abs(detail)),-.12*center,.15*center);
      float samples=pressure>1.5?4.:float(count);
      c*=1.-.92*occlusion/samples;
      c+=.15*bloom/samples;
      float luminance=dot(c,vec3(.2126,.7152,.0722));
      c=mix(vec3(luminance),c,.92);
      c*=mix(vec3(.83,.99,1.14),vec3(1.065,1.018,.967),smoothstep(.036,.5,luminance));
      // Soft shoulder retains texture in bright walls and practical lights.
      c=max(vec3(0.),c*1.13)+vec3(.0006,.001,.0017);
      vec3 over=max(c-.46,0.);
      c=c-over+over/(1.+over/.54);
      // Aerial perspective affects only distant geometry beyond the
      // focal plane of the village camera. Leave the play area sharp.
      float air=smoothstep(39.,53.,here*rangeZ);
      c=mix(c,vec3(.32,.43,.5),air*.21*smoothstep(.0,.08,luminance));
      c*=1.-.48*dot(coord-.5,coord-.5);
      gl_FragColor=vec4(c,1.);
      #include <colorspace_fragment>
    }`
  });
  const quad=new T.Mesh(new T.PlaneGeometry(2,2),material);
  quad.frustumCulled=false;scene.add(quad);
  return {
    target,
    paint(camera:T.OrthographicCamera,draw:()=>void,pressure=0){
      renderer.getDrawingBufferSize(inverse);
      const w=inverse.x,h=inverse.y;
      if(!w||!h)return;
      const scale=ultra?Math.max(1,Math.min(pressure===0?2:pressure===1?1.4:1,limit/Math.max(w,h),Math.sqrt(8400000/(w*h)))):1;
      const width=Math.floor(w*scale),height=Math.floor(h*scale);
      if(width!==target.width||height!==target.height){
        target.setSize(width,height);
        renderer.domElement.dataset.fordRender=width+'x'+height;
      }
      material.uniforms.pressure.value=pressure;
      material.uniforms.resolveStep.value.set(.5*(1/w-1/width),.5*(1/h-1/height));
      inverse.set(1/w,1/h);
      view.set(1/(camera.right-camera.left),1/(camera.top-camera.bottom));
      material.uniforms.rangeZ.value=camera.far-camera.near;
      const previous=renderer.getRenderTarget();
      try{renderer.setRenderTarget(target);draw()}
      finally{renderer.setRenderTarget(previous)}
      renderer.render(scene,lens);
    },
    dispose(){delete renderer.domElement.dataset.fordRender;quad.geometry.dispose();target.dispose();material.dispose()}
  };
}
