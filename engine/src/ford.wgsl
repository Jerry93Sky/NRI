struct Scene { vp:mat4x4f, sun:mat4x4f, eye:vec4f, time:vec4f, lights:array<vec4f,12> }
@group(0) @binding(0) var<uniform> g:Scene;
@group(1) @binding(0) var atlas:texture_2d_array<f32>;
@group(1) @binding(1) var sam:sampler;
@group(1) @binding(2) var shadows:texture_depth_2d;
@group(1) @binding(3) var cmp:sampler_comparison;
struct V {
 @location(0) p:vec3f,@location(1) n:vec3f,@location(2) uv:vec2f,@location(3) rgb:vec3f,@location(4) mat:f32,
 @location(5) origin:vec4f,@location(6) turn:vec4f
}
struct Out { @builtin(position) pos:vec4f, @location(0) world:vec3f,@location(1) n:vec3f,@location(2) uv:vec2f,@location(3) rgb:vec3f,@location(4) mat:f32,@location(5) flag:f32 }
fn rotate(a:vec3f,t:vec4f)->vec3f{return vec3f(a.x*t.x+a.z*t.y,a.y,a.z*t.x-a.x*t.y);}
fn point(v:V)->vec3f{var local=v.p;
 if(v.turn.z<0. && v.mat!= -6.){
 let swing=sin(g.time.x*12.)*sign(v.p.x);
 let ankle=1.-smoothstep(0.06,0.42,v.p.y);
 local.y+=0.027*abs(swing)+ankle*0.069*max(0.,cos(g.time.x*12.)*sign(v.p.x));
 local.z+=ankle*swing*0.149;
 }
 return v.origin.xyz+rotate(local,v.turn)*v.origin.w;}
@vertex fn shadow(v:V)->@builtin(position) vec4f{return g.sun*vec4f(point(v),1.);}
@vertex fn vs(v:V)->Out{
 let p=point(v);
 return Out(g.vp*vec4f(p,1.),p,rotate(v.n,v.turn),v.uv,v.rgb*v.turn.w,v.mat,v.turn.z);
}
fn hash(p:vec2f)->f32{
 let a=fract(vec3f(p.xyx)*0.1031);
 let b=a+dot(a,a.yzx+33.33);
 return fract((b.x+b.y)*b.z);
}
fn noise(p:vec2f)->f32{
 let a=floor(p);let f=fract(p);let t=f*f*(3.-2.*f);
 return mix(mix(hash(a),hash(a+vec2f(1,0)),t.x),mix(hash(a+vec2f(0,1)),hash(a+1.),t.x),t.y);
}
fn fb(p:vec2f)->f32{return 0.53*noise(p)+0.29*noise(p*3.1)+0.18*noise(p*11.);}
@fragment fn fs(i:Out)->@location(0) vec4f{
 let p=i.world;let q=p.xz;let night=g.time.y;let m=round(i.mat);
 let view=normalize(g.eye.xyz-p);
 var n=normalize(i.n);if(dot(n,view)<0.){n=-n;}
 let tex=textureSample(atlas,sam,i.uv,max(0,i32(select(m,-m-10.,m< -10.)-1.)));
 var c=i.rgb;
 if(m>0. || m< -10.){c*=tex.rgb;}
 let grain=fb(q*4.+p.y);
 let curve=fb(q*0.8);
 var rough=0.76;
 var emit=vec3f(0.);
 if(m== -3.){
 let path=min(min(abs(q.y-2.5)-1.04,abs(q.x+10.)-0.8),min(abs(q.x-8.)-0.75,abs(q.x+5.5)-1.04+max(0.,-q.y)));
 let edge=smoothstep(-0.15,0.27,path+(curve-0.5)*1.24);
 let mud=vec3f(0.35,0.224,0.112)*(0.51+grain);
 c=mix(mud,mix(vec3f(0.052,0.091,0.018),vec3f(0.31,0.36,0.073),curve)*(0.42+grain),edge);
 if(q.x>5. && q.x<12. && q.y> -3. && q.y<5.){
 var u=q*vec2f(2.1,3.8)+0.116*vec2f(grain,curve);u.x+=0.5*floor(u.y);
 let d=abs(fract(u)-0.5);let k=1.-smoothstep(0.387,0.495,max(d.x,d.y));
 c=vec3f(0.31,0.262,0.207)*(0.52+0.65*grain)*(0.53+k*(0.29+0.43*hash(floor(u))));
 }
 c*=0.68+noise(q*58.)*0.62;
 }
 if(m== -2.){
 let t=g.time.x;let r=vec2f(q.x*4.,q.y*2.-t*0.52);
 let a=fb(r);let b=fb(r*vec2f(1.7,3.7)+a+vec2f(0.,t*0.27));
 n=normalize(vec3f((a-0.5)*0.63,1.,(b-0.5)*0.56));
 let f=pow(1.-max(0.,dot(n,view)),3.);
 c=mix(vec3f(0.012,0.112,0.117),vec3f(0.106,0.425,0.396),a)+vec3f(0.43,0.69,0.86)*(f+smoothstep(0.71,0.86,b)*0.5);
 rough=0.19;
 }
 if(m== -4.){c*=0.48+grain*1.14;}
 if(m== -7.){let u=vec2f(q.x*57.+noise(q*5.)*1.7,q.y*3.+p.y);c*=(0.36+0.74*fb(u)+0.25*noise(q*54.));}
 if(m== -1.){c=vec3f(0.038,0.065,0.073);emit=vec3f(2.8,0.81,0.124)*night;}
 if(m== -5.){emit=vec3f(4.,1.43,0.23)*(0.06+night);}
 if(m== -6.){emit=c*1.24;}
 let sun=normalize(vec3f(-0.56,0.86,0.47));
 let l=g.sun*vec4f(p+n*0.009,1.);
 let uv=l.xy*vec2f(0.5,-0.5)+0.5;
 let visibility=textureSampleCompare(shadows,cmp,uv,l.z-0.00026);
 let hemi=0.68+0.32*n.y;
 let ambient=mix(vec3f(0.42,0.526,0.69),vec3f(0.079,0.142,0.265),night)*hemi;
 let key=mix(vec3f(1.62,1.235,0.79),vec3f(0.126,0.24,0.479),night)*visibility;
 var light=ambient+key*max(0.,dot(n,sun));
 for(var j=0;j<12;j++){
 let a=g.lights[j];let d=a.xyz-p;let r=dot(d,d);
 light+=night*vec3f(1.,0.421,0.113)*a.w*(0.18+max(dot(n,normalize(d)),0.))*max(0.,1.-r/13.)/(0.31+r);
 }
 let halfv=normalize(view+sun);
 let nh=max(0.,dot(n,halfv));let a=rough*rough;let spec=a*a/pow(1.+nh*nh*(a*a-1.),2.);
 var color=c*light+key*min(1.36,0.014*spec)+emit;
 if(i.flag>0.){color=mix(color,select(vec3f(0.05,1.,0.62),vec3f(1.,0.11,0.05),i.flag>1.5),0.52);}
 let fade=smoothstep(12.5,23.,length(q));
 color=mix(color,mix(vec3f(0.214,0.309,0.338),vec3f(0.014,0.041,0.087),night),fade);
 color=color*1.19/(1.+color*0.65);
 let screen=i.pos.xy/g.time.zw-0.5;
 return vec4f(color*(1.-0.66*dot(screen,screen)),1.);
}
