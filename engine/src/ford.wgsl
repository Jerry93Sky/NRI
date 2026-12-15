struct Scene { vp:mat4x4f, sun:mat4x4f, eye:vec4f, time:vec4f, lights:array<vec4f,12>,materials:array<vec4f,128> }
@group(0) @binding(0) var<uniform> g:Scene;
@group(1) @binding(0) var atlas:texture_2d_array<f32>;
@group(1) @binding(1) var sam:sampler;
@group(1) @binding(2) var shadows:texture_depth_2d;
@group(1) @binding(3) var cmp:sampler_comparison;
@group(1) @binding(4) var reflectedColor:texture_2d<f32>;
struct V {
 @location(0) p:vec3f,@location(1) n:vec3f,@location(2) uv:vec2f,@location(3) rgb:vec3f,@location(4) mat:f32,
 @location(5) origin:vec4f,@location(6) turn:vec4f
}
struct Out { @builtin(position) pos:vec4f, @location(0) world:vec3f,@location(1) n:vec3f,@location(2) uv:vec2f,@location(3) rgb:vec3f,@location(4) mat:f32,@location(5) flag:f32 }
fn rotate(a:vec3f,t:vec4f)->vec3f{return vec3f(a.x*t.x+a.z*t.y,a.y,a.z*t.x-a.x*t.y);}
fn point(v:V)->vec3f{var local=v.p;
 if(v.mat== -4.){local.x+=.018*max(local.y,0.)*sin(g.time.x+v.origin.x+local.z*1.6);}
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

@vertex fn reflected(v:V)->Out{
 let p=point(v);
 return Out(g.vp*vec4f(p.x,-2.142-p.y,p.z,1.),p,rotate(v.n,v.turn),v.uv,v.rgb*v.turn.w,v.mat,-5.);
}
fn visibility(uv:vec2f,z:f32)->f32{
 var shade=0.;
 for(var j=-1;j<=1;j++){
 for(var k=-1;k<=1;k++){
 shade+=textureSampleCompareLevel(shadows,cmp,uv+vec2f(f32(j),f32(k))*.000346,z);
 }}
 return shade/9.;
}
fn fresnel(c:f32,f0:vec3f)->vec3f{return f0+(1.-f0)*pow(1.-clamp(c,0.,1.),5.);}
fn brdf(color:vec3f,n:vec3f,v:vec3f,l:vec3f,r:f32,metal:f32)->vec3f{
 let h=normalize(l+v);let nl=max(dot(n,l),0.);let nh=max(dot(n,h),0.);let nv=max(dot(n,v),.001);
 let a2=r*r*r*r;
 let d=a2/(3.14159*pow(nh*nh*(a2-1.)+1.,2.));
 let k=(r+1.)*(r+1.)*.125;
 let geom=1./(4.*mix(nv,1.,k)*mix(nl,1.,k));
 let f=fresnel(dot(h,v),mix(vec3f(.041),color,metal));
 return (color*(1.-f)*(1.-metal)+min(f*d*geom,vec3f(2.4)))*nl;
}
@fragment fn fs(i:Out)->@location(0) vec4f{
 let p=i.world;let q=p.xz;let night=smoothstep(.57,1.,g.time.y);let m=round(i.mat);
 let view=normalize(g.eye.xyz-p);
 var n=normalize(i.n);if(dot(n,view)<0.){n=-n;}
 let layer=u32(clamp(select(m,-m-10.,m< -10.),0.,127.));
 let tex=textureSample(atlas,sam,i.uv,max(0,i32(layer)-1));
 let params=g.materials[layer];
 let normalData=textureSample(atlas,sam,i.uv,max(0,i32(params.x)-1));
 let du=dpdx(i.uv);let dv=dpdy(i.uv);let dx=dpdx(p);let dy=dpdy(p);
 let t=cross(dy,n)*du.x+cross(n,dx)*dv.x;
 let bit=cross(dy,n)*du.y+cross(n,dx)*dv.y;
 let factor=inverseSqrt(max(1e-12,max(dot(t,t),dot(bit,bit))));
 let luma=dot(tex.rgb,vec3f(.3,.55,.15));
 let bump=vec2f(dpdx(luma),dpdy(luma));
 if(i.flag< -4. && p.y< -1.064){discard;}
 var c=i.rgb;var rough=.76;var metal=0.;var emit=vec3f(0.);
 if(layer>0u){
 c*=tex.rgb;rough=max(.26,params.y);metal=params.z;
 if(params.x>0.){
 let nm=pow(normalData.xyz,vec3f(1./2.2))*2.-1.;
 n=normalize(n*nm.z+(t*nm.x+bit*nm.y)*factor*.87);
 }else{
 n=normalize(n-2.*(normalize(dx)*bump.x+normalize(dy)*bump.y));
 }}
 let grain=fb(q*5.+p.y);let patches=fb(q*.93);
 if(m== -3.){
 let path=min(min(abs(q.y-2.5)-1.04,abs(q.x+12.5)-.8),min(abs(q.x-13.3)-.95,abs(q.x+7.)-1.08+max(0.,-q.y)));
 let edge=smoothstep(-.176,.154,path+(patches-.5)*.469);
 let grass=mix(vec3f(.043,.047,.016),vec3f(.167,.163,.047),patches)*(.15+grain+noise(q*74.)*.67);
 var u=q*vec2f(3.96,5.67)+.42*vec2f(grain,patches);u.x+=.5*floor(u.y);
 let seed=hash(floor(u));
 let sh=fract(u)-.5;let d=abs(sh);let edgeDist=max(d.x,d.y)+.076*min(d.x,d.y);
 let curb=1.-smoothstep(.372,.514,edgeDist);
 let stone=mix(vec3f(.072,.071,.061),vec3f(.215,.202,.187),seed)*(.57+grain)*(.32+.68*curb);
 let meadow=min(edge,smoothstep(.87,1.04,length((q-vec2f(14.1,1.2))/vec2f(3.42,4.81))+.13*(patches-.5)));
 c=mix(stone,grass,meadow)*(.66+noise(q*91.)*.63);
 let rim=sh*(1.-curb)*.66;
 n=normalize(n+vec3f(rim.x+grain*.14-.07,0.,rim.y+noise(q*47.)*.11-.055));
 rough=mix(.13+.245*grain,.91,meadow);
 }
 if(m== -4.){c*=.46+grain*.88;}
 if(m== -7.){
 let grainUV=select(vec2f(p.x*39.,p.z*2.7),vec2f(p.z*63.+p.y*47.,p.x*3.),abs(n.x)<.3&&abs(n.y)<.64);
 let f=fb(grainUV+noise(q*6.));
 c=mix(c,vec3f(.125,.124,.12),.37)*(.08+1.12*f+.39*noise(q*113.));
 rough=.134+.18*grain;
 n=normalize(n+vec3f(f-.5,0.,grain-.5)*.38);
 }
 if(m== -8.){
 let u=q+p.y*vec2f(.435,1.);
 let f=fb(u*9.);
 c=mix(c,vec3f(.096,.109,.029),smoothstep(.48,.75,f)*max(n.y,0.))*(.29+f+.333*noise(u*61.));
 n=normalize(n+vec3f(grain-.5,f-.5,noise(u*31.)-.5)*.57);
 rough=.343+grain*.417;
 }
 if(m== -1.){c=vec3f(.065,.053,.041);emit=vec3f(2.7,.76,.128)*g.time.y;}
 if(m== -6.){c=vec3f(.33,.145,.01);emit=vec3f(1.,.51,.06);}
 if(m== -5.){emit=vec3f(5.,1.62,.246)*g.time.y;}
 let lightDir=normalize(vec3f(-.56,.86,.47));
 let l=g.sun*vec4f(p+n*.012,1.);
 let shade=visibility(l.xy*vec2f(.5,-.5)+.5,l.z-.000184);
 let hemi=.64+.36*n.y;
 let ambient=mix(vec3f(.54,.65,.87),vec3f(.084,.144,.291),night)*hemi;
 let key=mix(vec3f(.738,.64,.59),vec3f(.118,.198,.39),night)*shade;
 var color=c*ambient*(1.-.33*sin(g.time.y*3.14159))+key*brdf(c,n,view,lightDir,rough,metal)+emit;
 if(m== -2. && i.flag> -4.){
 let s=g.time.x*.326;
 let waves=vec2f(q.x*3.1,q.y*1.72-s);
 let a=fb(waves);let b=fb(waves*vec2f(3.7,2.1)+a+patches*2.7+vec2f(0.,s*.43));
 let h=fb(waves*vec2f(3.7,10.)+b);
 let ripple=vec2f(a-.5,b-.5)+.47*(h-.5);
 let uv=clamp(i.pos.xy/g.time.zw+ripple*vec2f(.023,.077),vec2f(.002),vec2f(.998));
 let sky=textureSampleLevel(reflectedColor,sam,uv,0.).rgb;
 let foam=smoothstep(.689,.846,h)*smoothstep(3.,4.22,abs(q.x-3.));
 let gloss=pow(max(0.,h-.39)*1.76,6.);
 color=mix(vec3f(.005,.018,.026)*(.51+shade),sky,.094+ripple.y*.213)+vec3f(.073,.124,.19)*(gloss*2.7+.05*a)*shade+foam*.32;
 let streak=pow(max(0.,b*1.28-.18),7.);
 color+=vec3f(.21,.33,.51)*streak*shade*smoothstep(.22,.62,patches);
 color*=1.-night*.56;
 }
 for(var j=0;j<12;j++){
 let a=g.lights[j];let delta=a.xyz-p;let r=dot(delta,delta);
 if(r<65. && a.w>0.){
 let light=normalize(delta);
 if(m== -2.){
 let diff=delta.xz+view.xz*delta.y/max(.15,view.y);
 let axis=normalize(view.xz);
 let width=dot(diff,vec2f(axis.y,-axis.x))+.48*(grain-.5);
 color+=vec3f(.87,.41,.145)*g.time.y*exp(-19.*width*width-.35*pow(abs(dot(diff,axis)),2.))*smoothstep(.41,.78,noise(q*vec2f(17.,62.)-g.time.x));
 }
 color+=vec3f(1.,.423,.112)*a.w*g.time.y*(.089*c+brdf(c,n,view,light,rough,metal))*max(0.,1.-r/17.)/(.34+r);
 }}
 if(m== -7.){color+=vec3f(.146,.19,.25)*pow(abs(n.y),8.)*pow(1.-rough,6.)*shade*(1.-night);}
 if(i.flag>0.){color=mix(color,select(vec3f(.02,.84,.58),vec3f(1.,.07,.024),i.flag>1.5),.57);}
 let fade=smoothstep(12.,23.,length(q-vec2f(1.,0.)));
 color=mix(color,mix(vec3f(.164,.209,.266),vec3f(.012,.036,.083),night),fade);
 return vec4f(color*1.08/(1.+color*.692),1.);
}
