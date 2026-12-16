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
 if(v.mat== -4. || v.mat== -9.){local.x+=.018*max(local.y,0.)*sin(g.time.x+v.origin.x+local.z*1.6);}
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
 let layer=u32(clamp(select(m,-m-10.,m< -17.),0.,127.));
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
 // Botanical sheet, aged hardware, bark and R93 costume regions.
 if(m== -9.){
 let leaf=textureSampleGrad(atlas,sam,i.uv,6,du*.64,dv*.64);
 if(leaf.a<.48){discard;}
 c*=leaf.rgb;
 n=normalize(n*.55+vec3f(0.,.74,0.));
 rough=.86;
 }
 if(m== -12.){
 let uv=vec2f(q.x+q.y,p.y*.46);
 c*=.39+textureSampleGrad(atlas,sam,uv,5,dx.xy,dy.xy).rgb*4.1;
 }
 if(m== -11.){metal=.68;rough=.36;c*=.6+noise(q*121.+p.y*37.);}
 if(m== -10.){c*=vec3f(1.43,1.05,.72)*(.64+.65*noise(vec2f(q.x+q.y,p.y*.16)*180.));rough=.54;}
 if(params.w>0.){
 let uv=i.uv;
 let weave=textureSampleGrad(atlas,sam,uv*26.,3,du*26.,dv*26.).rgb;
 let relief=pow(textureSampleGrad(atlas,sam,uv*26.,4,du*26.,dv*26.).rgb,vec3f(.4545))*2.-1.;

 if(uv.y<.46){
 let coat=smoothstep(.262,.312,uv.y)*smoothstep(.001,.012,c.b-c.r);
 let leather=1.-smoothstep(.112,.147,uv.y);
 let dye=select(vec3f(.58,1.28,1.07),vec3f(3.2,.65,.36),params.w>1.5);
 c=mix(c,dye*dot(c,vec3f(.45,.44,.11))*1.42,coat);
 // Two narrow woven borders with short, broken stitches at the tunic hem.
 let hem=abs(uv.y-.308);
 let border=1.-smoothstep(.0008,.0018,abs(hem-.003));
 let stitch=smoothstep(.15,.55,sin(uv.x*840.))*(1.-smoothstep(.0006,.0016,hem));
 c=mix(c,vec3f(.42,.244,.078),max(border*.69,stitch)*coat);
 c*=1.-.24*coat*smoothstep(.36,.44,uv.y);
 c*=mix(vec3f(.51)+weave*1.72,vec3f(1.38,.88,.62),leather);
 n=normalize(n+(t*relief.x+bit*relief.y)*factor*.61);
 rough=mix(.81,.37,leather);
 }else{
 let pores=noise(uv*1090.);
 c*=vec3f(1.19,1.11,1.03)*(.91+.17*pores);
 rough=.44+.16*pores;
 if(uv.x>.69&&uv.y<.81){rough=.23;}
 }
 }
 let grain=fb(q*5.+p.y);let patches=fb(q*.93);
 if(m== -3.){
 // Widen the paving smoothly at the crossroads, turn the rows around each bend.
 let approach=smoothstep(7.85,13.3,q.x)-smoothstep(2.,6.,-q.x);
 let lane=q.y-2.5-.48*approach*approach;
 let path=min(min(abs(lane)-1.04,abs(q.x+12.5)-.8),min(abs(q.x-13.3)-.95,abs(q.x+7.)-1.08+max(0.,-q.y)));
 let edge=smoothstep(-.23,.234,path+(patches-.5)*.51);
 let ground=textureSampleGrad(atlas,sam,q*.31,2,dx.xz*.31,dy.xz*.31).rgb;
 let grass=(vec3f(.023,.026,.008)+ground*vec3f(.65,.71,.36))*(.48+patches*.94)*(.47+grain*.83);
 let u=vec2f(q.x,lane)*vec2f(.265,.59)+vec2f(.026,.034)*(patches-.5)+.004*(grain-.5);
 let paving=textureSampleGrad(atlas,sam,u,0,dx.xz*vec2f(.216,.47),dy.xz*vec2f(.216,.47)).rgb;
 let value=dot(paving,vec3f(.29,.57,.14));
 let stone=.54*mix(paving,vec3f(value)*vec3f(.93,1.,1.16),.56)*(.65+.83*grain);
 let meadow=min(edge,smoothstep(.87,1.04,length((q-vec2f(14.1,1.2))/vec2f(3.42,4.81))+.13*(patches-.5)));
 c=mix(stone,grass,meadow)*(.76+noise(q*91.)*.44);
 let relief=textureSampleGrad(atlas,sam,u+.002,0,dx.xz*.22,dy.xz*.47).g-value;
 n=normalize(n+vec3f(relief*2.+grain*.18-.09,0.,relief+noise(q*47.)*.16-.08));
 rough=mix(.18+.245*grain,.91,meadow);
 }
 if(m== -4.){c*=.26+grain*.83;}
 if(m== -7.){
 let oak=textureSampleGrad(atlas,sam,i.uv,1,du*.67,dv*.67).rgb;
 let l=dot(oak,vec3f(.31,.56,.13));
 let worn=smoothstep(.21,.76,patches*.62+grain*.38);
 c=mix(oak*vec3f(.81,.94,1.03),vec3f(l)*vec3f(.88,.9,.95),worn*.85)*(.22+c*5.2);
 rough=.18+.24*grain;
 n=normalize(n+vec3f(l-.15,0.,grain-.5)*.32);
 }
 if(m== -13.){
 let uv=q*.49;
 let chip=textureSampleGrad(atlas,sam,uv,0,dx.xz*.35,dy.xz*.35).rgb;
 let lum=dot(chip,vec3f(.3,.57,.13));
 let height=smoothstep(-.004,.012,p.y);
 c*=vec3f(.86,.95,1.11)*(.206+lum*2.05+noise(q*92.)*.324)*(.36+.64*height);
 n=normalize(n+vec3f((grain-.5)*.24,0.,(lum-.14)*.39));
 rough=.155+grain*.31;
 }
 if(m== -8.){
 let u=q+p.y*vec2f(.435,1.);
 let f=fb(u*9.);
 c=mix(c,vec3f(.096,.109,.029),smoothstep(.48,.75,f)*max(n.y,0.))*(.29+f+.333*noise(u*61.));
 n=normalize(n+vec3f(grain-.5,f-.5,noise(u*31.)-.5)*.57);
 let flecks=noise(u*85.);
 let moss=smoothstep(.57,.74,patches*.6+f*.4+flecks*.13);
 c=mix(c,vec3f(.089,.103,.015),moss*.71)*(.57+flecks*.82);
 c*=.64+.36*smoothstep(-1.,-.66,p.y);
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
 let cloud=smoothstep(.15,.83,fb(q*.54+vec2f(2.1,1.))+.38*ripple.y);
 color+=vec3f(.068,.087,.133)*cloud*cloud*smoothstep(1.,6.,-q.y)*shade;
 let streak=pow(max(0.,b*1.28-.18),7.);
 color+=vec3f(.15,.235,.36)*streak*shade*smoothstep(.22,.62,patches);
 color*=1.-night*.56;
 }
 for(var j=0;j<12;j++){
 let a=g.lights[j];let delta=a.xyz-p;let r=dot(delta,delta);
 if(r<65. && a.w>0.){
 let light=normalize(delta);
 if(m== -13. || m== -7.){
 let spot=dot(normalize(view+light),n);
 color+=vec3f(.51,.222,.073)*g.time.y*pow(max(0.,spot),28.)*(.44+grain)*max(0.,1.-r/21.);
 }
 if(m== -2.){
 let diff=delta.xz+view.xz*delta.y/max(.15,view.y);
 let axis=normalize(view.xz);
 let width=dot(diff,vec2f(axis.y,-axis.x))+.48*(grain-.5);
 color+=vec3f(.87,.41,.145)*g.time.y*exp(-19.*width*width-.35*pow(abs(dot(diff,axis)),2.))*smoothstep(.41,.78,noise(q*vec2f(17.,62.)-g.time.x));
 }
 color+=vec3f(1.,.423,.112)*a.w*g.time.y*(.089*c+brdf(c,n,view,light,rough,metal))*max(0.,1.-r/17.)/(.34+r);
 }}
 if(m== -7.){color+=vec3f(.043,.07,.092)*pow(abs(n.y),8.)*pow(1.-rough,6.)*shade*(1.-night);}
 if(m== -13. || m== -7.){
 let wet=smoothstep(.23,.68,grain*.43+patches*.57)*(1.-smoothstep(.37,.69,rough));
 let sky=vec3f(.071,.099,.149)*pow(abs(n.y),6.)*(1.-night*.9);
 color+=sky*wet*(.28+shade*.37);
 }
 if(i.flag>0.){color=mix(color,select(vec3f(.02,.84,.58),vec3f(1.,.07,.024),i.flag>1.5),.57);}
 let fade=smoothstep(12.,23.,length(q-vec2f(1.,0.)));
 color=mix(color,mix(vec3f(.164,.209,.266),vec3f(.012,.036,.083),night),fade);
 return vec4f(color*1.08/(1.+color*.692),1.);
}
