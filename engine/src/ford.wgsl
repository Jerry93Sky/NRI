struct Scene { vp:mat4x4f, sun:mat4x4f, eye:vec4f, time:vec4f, lights:array<vec4f,12>,materials:array<vec4f,128>,inv:mat4x4f,weather:vec4f,season:vec4f,solar:vec4f,storm:vec4f,options:vec4f }
@group(0) @binding(0) var<uniform> g:Scene;
@group(1) @binding(0) var atlas:texture_2d_array<f32>;
@group(1) @binding(1) var sam:sampler;
@group(1) @binding(2) var shadows:texture_depth_2d;
@group(1) @binding(3) var cmp:sampler_comparison;
@group(1) @binding(4) var reflectedColor:texture_2d<f32>;
@group(1) @binding(5) var roadColor:texture_2d<f32>;
struct V {
 @location(0) p:vec3f,@location(1) n:vec3f,@location(2) uv:vec2f,@location(3) rgb:vec3f,@location(4) mat:f32,
 @location(5) origin:vec4f,@location(6) turn:vec4f
}
struct Out { @builtin(position) pos:vec4f, @location(0) world:vec3f,@location(1) n:vec3f,@location(2) uv:vec2f,@location(3) rgb:vec3f,@location(4) mat:f32,@location(5) flag:f32 }
fn rotate(a:vec3f,t:vec4f)->vec3f{return vec3f(a.x*t.x+a.z*t.y,a.y,a.z*t.x-a.x*t.y);}
fn point(v:V)->vec3f{var local=v.p;
 let wind=1.+g.storm.w*1.3+g.storm.y*.39+g.weather.x*1.88+g.weather.z*.38;
 let gust=sin(g.time.x*1.54+v.origin.x+local.z*1.6)+.28*sin(g.time.x*3.1+local.x*2.7);
 if(v.mat== -4. || v.mat== -9. || v.mat== -16.){local.x+=.014*wind*max(local.y,0.)*gust;}
 if(v.mat== -19.){local.x+=.018*wind*gust;}
 if(v.mat== -18.){local.x+=.018*wind*v.uv.y*v.uv.y*gust;}
 if(v.mat== -17.){local.x+=.024*wind*v.uv.y*v.uv.y*(gust+.37);}
 if(v.mat== -17.){local.y-=g.storm.x*v.uv.y*.066;}
 if(v.mat== -3.){local.y+=g.storm.x*.054*smoothstep(1.16,1.8,abs(local.z-2.5))*(.48+.38*sin(local.x*4.+local.z));}
 return v.origin.xyz+rotate(local,v.turn)*v.origin.w;}
@vertex fn shadow(v:V)->@builtin(position) vec4f{if(v.mat== -16. || (v.mat== -4. && g.season.w>.65)){return vec4f(2.,2.,2.,1.);}return g.sun*vec4f(point(v),1.);}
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
 return Out(g.vp*vec4f(p.x,mix(-2.142,.022,g.weather.w)-p.y,p.z,1.),p,rotate(v.n,v.turn),v.uv,v.rgb*v.turn.w,v.mat,-5.);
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
// Trilinear sampling in a 128 x 32 x 128 static radiance volume.
fn probeSlice(xz:vec2f,y:f32)->vec4f{
 let tile=vec2f(y-8.*floor(y/8.),floor(y/8.)+4.*g.options.x);
 let uv=(tile*128.+clamp(xz,vec2f(.5),vec2f(127.5)))/1024.;
 return textureSampleLevel(atlas,sam,uv,i32(textureNumLayers(atlas))-1,0.);
}
fn irradiance(p:vec3f)->vec4f{
 let cell=p*4.+vec3f(64.,5.5,64.);
 let y=clamp(cell.y,0.,30.99);
 let baked=mix(probeSlice(cell.xz,floor(y)),probeSlice(cell.xz,floor(y)+1.),fract(y));
 return mix(baked,vec4f(.05,.05,.05,1.),smoothstep(14.,16.,max(abs(p.x),abs(p.z))));
}
@fragment fn fs(i:Out)->@location(0) vec4f{
 let p=i.world;let q=p.xz;let night=smoothstep(.57,1.,g.time.y);let roofTile=i.mat< -200.;let m=round(select(i.mat,i.mat+200.,roofTile));
 let view=normalize(g.eye.xyz-p);
 var n=normalize(i.n);if(dot(n,view)<0.){n=-n;}
 let layer=u32(clamp(select(m,-m-10.,m< -20.),0.,127.));
 let tex=textureSample(atlas,sam,i.uv,max(0,i32(layer)-1));
 let params=g.materials[layer];
 let normalData=textureSample(atlas,sam,i.uv,max(0,i32(params.x)-1));
 let du=dpdx(i.uv);let dv=dpdy(i.uv);let dx=dpdx(p);let dy=dpdy(p);
 let t=cross(dy,n)*du.x+cross(n,dx)*dv.x;
 let bit=cross(dy,n)*du.y+cross(n,dx)*dv.y;
 let factor=inverseSqrt(max(1e-12,max(dot(t,t),dot(bit,bit))));
 let luma=dot(tex.rgb,vec3f(.3,.55,.15));
 let bump=vec2f(dpdx(luma),dpdy(luma));
 if(i.flag< -4. && p.y< mix(-1.064,.023,g.weather.w)){discard;}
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
 if(m== -9. || m== -16.){
 let leaf=textureSampleGrad(atlas,sam,i.uv,6,du*.64,dv*.64);
 if(leaf.a<.48){discard;}
 c*=leaf.rgb;
 n=normalize(n*.55+vec3f(0.,.74,0.));
 rough=.86;
 }
 if(m== -19.){
 let vein=cos(17.*i.uv.x+.48*sin(i.uv.y*8.));
 c*=.93+.069*vein+.068*noise(i.uv*47.);rough=.63;
 }
 if((m== -19. || m== -18.) && (g.storm.x>.46 || g.season.w>.61)){discard;}
 if(m== -12.){
 let uv=select(i.uv*vec2f(1.7,1.),vec2f(q.x+q.y,p.y*.61),abs(i.uv.y-p.z)<.00001);
 let bark=textureSampleGrad(atlas,sam,uv,5,du,dv).rgb;
 let grooves=fb(uv*vec2f(52.,4.)+noise(uv*6.)*2.);
 c*=.14+4.8*bark+.41*grooves;
 let moss=smoothstep(.35,.71,fb(q*4.+p.y))*(1.-smoothstep(.0,.63,p.y));
 let knurl=noise(uv*vec2f(163.,47.)+.69*grooves);
 c=mix(c,vec3f(.082,.099,.016)*(.38+grooves),moss)*(.45+knurl*.99);
 c=mix(c,vec3f(.286,.288,.211),smoothstep(.72,.87,fb(uv*6.)*.71+.31*knurl)*.51);
 n=normalize(n+vec3f(grooves-.5,.0,bark.r-.19)*.46);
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
 let rain=g.weather.x;let water=g.weather.y;let cloudCover=g.weather.z;
 let grain=fb(q*5.+p.y);let patches=fb(q*.93);
 if(m== -3.){
 // Widen the paving smoothly at the crossroads, turn the rows around each bend.
 let approach=smoothstep(7.85,13.3,q.x)-smoothstep(2.,6.,-q.x);
 let lane=q.y-2.5-.48*approach*approach;
 let path=min(min(abs(lane)-1.04,abs(q.x+12.5)-.8),min(abs(q.x-13.3)-.95,abs(q.x+7.)-1.08+max(0.,-q.y)));
 let edge=smoothstep(-.23,.234,path+(patches-.5)*.51);
 let ground=textureSampleGrad(atlas,sam,q*.31,2,dx.xz*.31,dy.xz*.31).rgb;
 let grit=textureSampleGrad(atlas,sam,q*1.09,7,dx.xz*.91,dy.xz*.91).rgb;
 let turf=textureSampleGrad(atlas,sam,q*.31,8,dx.xz*.31,dy.xz*.31).rgb;
 let grass=mix(ground*vec3f(.46,.693,.46),grit*vec3f(.63,.745,.58),.24+.44*patches)*(.24+grain*1.13);
 n=normalize(n+vec3f(turf.r-.22,0.,turf.g-.22)*edge*.77);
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
 if(m== -4.){c*=.32+grain*.87;}
 if(roofTile && abs(i.n.y)>.41){let uv=vec2f(p.x,p.z+p.y*.33)*.41;let slate=textureSampleGrad(atlas,sam,uv,10,dx.xz*.35,dy.xz*.35).rgb;c=mix(c,slate*.85,.67);rough=.43+.19*grain;}
 if(m== -7.){
 let oak=textureSampleGrad(atlas,sam,i.uv,1,du*.67,dv*.67).rgb;
 let l=dot(oak,vec3f(.31,.56,.13));
 let worn=smoothstep(.21,.76,patches*.62+grain*.38);
 c=mix(oak*vec3f(.81,.94,1.03),vec3f(l)*vec3f(.88,.9,.95),worn*.85)*(.22+c*5.2);
 let fineOak=textureSampleGrad(atlas,sam,i.uv*2.4,9,du*2.4,dv*2.4).rgb;
 c*=.67+fineOak*1.53;
 c=mix(c,vec3f(.22,.211,.192),.16*worn);
 rough=.145+.245*grain;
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
 if(m== -14. || m== -15.){
 let face=abs(i.n);
 let uv=select(select(q,p.zy,face.x>face.y),p.xy,face.z>max(face.x,face.y))+.034*grain;
 let f=fb(uv*8.);
 let mineral=textureSampleGrad(atlas,sam,uv*1.49,12,vec2f(length(dx),0.),vec2f(0.,length(dy))).rgb;
 let chips=textureSampleGrad(atlas,sam,uv*1.73,7,dx.xz+dx.y,dy.xz+dy.y).rgb;
 c*=.28+mineral*2.28+chips*.86;
 let seam=abs(fract(p.y*6.2+q.x*.78+q.y*.44+f*.42)-.5);
 let wet=smoothstep(-1.064,-.7,p.y+grain*.14);
 let moss=smoothstep(.52,.72,.44*f+.26*patches+.3*n.y+.083*(grain-.5))*wet;
 c=mix(c,vec3f(.083,.103,.015),moss*.87);
 c*=mix(.48,1.,wet)*(.18+.84*f+.66*noise(uv*75.))*(.53+.47*smoothstep(.008,.066,seam));
 if(m== -15.){c=mix(c,vec3f(.066,.077,.048)*(.29+chips*3.),.62)*(.57+.57*f);}
 let lichen=smoothstep(.62,.752,f*.64+noise(uv*71.)*.36)*max(0.,n.y);
 c=mix(c,vec3f(.339,.334,.244),lichen*.76);
 c*=.81+.19*wet;
 n=normalize(n+vec3f(grain-.5,f-.5,noise(uv*29.)-.5)*.51);
 rough=.19+wet*.57;
 }
 if(m== -8.){
 let u=q+p.y*vec2f(.435,1.);
 let f=fb(u*9.);
 c*=.32+textureSampleGrad(atlas,sam,u*.83,11,dx.xz+dx.y,dy.xz+dy.y).rgb*3.6;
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
 // Puddles collect first in broad depressions between the stones.
 let road=m== -13. || m== -3. || m== -7.;
 let basin=fb(q*vec2f(1.63,2.1))+.16*noise(q*6.4);
 let mask=select(0.,1.,m== -13. || (m== -3. && rough<.57));
 let puddle=mask*smoothstep(.89,.986,basin+.315*water)*smoothstep(.08,.33,water);
 if(road){
 c*=1.-water*.28-.17*puddle;
 rough=mix(rough,.14,water*.84);
 n=normalize(mix(n,vec3f(0.,1.,0.),puddle*.95));
 }
 if(m== -14. || m== -4. || m== -16. || m== -17. || m== -9.){
 c*=1.-.26*water;rough=mix(rough,.29,water);
 }
 // Season weights cross-fade spring, summer, autumn and winter.
 let foliage=m== -4. || m== -16. || m== -9. || m== -17.;
 if(foliage || (m== -3. && rough>.6)){
 let y=dot(c,vec3f(.38,.47,.15));
 let bloom=select(0.,smoothstep(.59,.76,fb(q*2.+p.y*.64)),p.y>.54 && foliage);
 let spring=mix(vec3f(.87,1.39,.31),vec3f(2.94,1.71,1.85),bloom);
 let summer=vec3f(.46,.961,.156);
 let winter=vec3f(.71,.661,.52);
 c=c*g.season.z+y*(spring*g.season.x+summer*g.season.y+winter*g.season.w);
 if(foliage && (m== -16. || m== -4.) && p.y>.45 && g.season.w>.0 && noise(floor(p*8.).xz+p.y)<g.season.w*.78){discard;}
 }
 let snow=g.storm.x;
 if(snow>.001 && m!= -2. && m!= -1. && m!= -5. && m!= -6. && (params.w==0. || roofTile)){
 let lane=1.-smoothstep(.23,.94,abs(q.y-2.5));
 let traffic=select(0.,lane*(.52+.58*grain),road && p.y<.34);
 let buildup=snow*1.49+.32*patches+.2*grain-traffic;
 let roof=roofTile || ((m< -17. || m>0.) && p.y>1.3);
 let facing=select(smoothstep(.22,.83,n.y+grain*.16),smoothstep(.18,.67,abs(i.n.y)+grain*.073),roof);
 let amount=smoothstep(.62,1.25,buildup)*facing*smoothstep(-1.04,-.87,p.y);
 let crust=noise(q*131.+p.y);
 let frost=vec3f(.75,.828,.941)*(.77+.24*crust+.17*grain);
 c=mix(c,frost,amount);
 n=normalize(mix(n,vec3f(.095*(crust-.5),1.,.11*(grain-.5)),amount*.69));
 rough=mix(rough,.77,amount);metal*=1.-amount;
 }
 let lightDir=g.solar.xyz;
 let l=g.sun*vec4f(p+n*.012,1.);
 let shade=visibility(l.xy*vec2f(.5,-.5)+.5,l.z-.000184);
 let hemi=.51+.49*n.y;
 let bounce=vec3f(.173,.121,.064)*(.54-.49*n.y)*(.63+.37*shade);
 let waterBounce=vec3f(.046,.103,.141)*(1.-smoothstep(3.6,5.6,abs(q.x-3.)))*(1.-smoothstep(-.8,.46,p.y))*(.65+.35*sin(q.y*13.+grain*8.-g.time.x*1.5));
 let skyLight=mix(vec3f(.45,.58,.82),vec3f(.725,.818,.96),smoothstep(-.6,.9,n.y));
 let gi=irradiance(p+n*.224);
 let access=.56+.44*gi.a;
 let ambient=mix(skyLight*vec3f(.92,1.,1.15),vec3f(.084,.144,.291),night)*hemi*access;
 let indirect=gi.rgb*vec3f(.86,.694,.54)*(.34+.66*gi.a)*(1.-.86*night);
 let leafLight=select(0.,max(.0,dot(-n,lightDir))*.37,foliage);

 let veil=skyNoise(q*.148+g.time.x*.028);
 let warmth=1.-smoothstep(.09,.68,g.solar.w);
 let direct=mix(vec3f(1.05,.96,.83),vec3f(.938,.571,.312),warmth);
 let key=(1.-cloudCover*.83)*mix(direct,vec3f(.118,.198,.39),night)*shade*(.69+.31*veil);

 var color=c*(ambient*(1.-cloudCover*.28)*(1.-.397*sin(g.time.y*3.14159))+(bounce*.54+waterBounce)*(1.-.8*night)+indirect+key*leafLight)+key*brdf(c,n,view,lightDir,rough,metal)+emit;
 if(m== -2. && i.flag> -4.){
 // Analytical obstacle flow. The channel runs toward +Z between two piers.
 let time=g.time.x;
 let depth=max(0.,i.rgb.r);
 let shore=1.-smoothstep(.0,.54,depth);
 let dxPier=q.x-select(1.36,4.64,q.x>3.);
 let dz=q.y-clamp(q.y,1.21,3.8);
 let pier=length(vec2f(dxPier,dz));
 let bow=exp(-2.2*max(0.,pier-.29));
 let down=max(0.,q.y-3.8);
 let trail=exp(-down*.67)*smoothstep(3.56,4.1,q.y);
 let eddy=sin(down*6.4-time*3.2)*trail;
 let wakeDist=abs(abs(dxPier+eddy*.11)-(.31+down*.27));
 let wake=exp(-wakeDist*7.)*trail;
 let current=vec2f(q.x-sign(dxPier)*bow*.24+eddy*.11,q.y+dz*bow*.43);
 let channelCurve=sin(current.y*1.08+time*.36)*.061;
 let flow=vec2f((current.x+channelCurve)*2.22,current.y*1.23-time*.76);
 let slow=fb(flow*.67+time*.12);
 let twist=vec2f(noise(flow*1.82+slow),noise(flow.yx*2.7-slow))-.5;
 let warp=current+twist*.089+vec2f(channelCurve+.064*slow,.075*slow);
 let swells=vec2f(sin(dot(warp,vec2f(15.,9.))-time*3.8)+.39*sin(dot(warp,vec2f(32.,-21.))+time*4.),
 sin(dot(warp,vec2f(-11.,24.))-time*4.6)+.46*sin(dot(warp,vec2f(21.,45.))-time*6.3));
 let a=fb(flow+vec2f(.1,time*.14));
 let b=fb(flow*vec2f(3.41,1.26)+a*2.1+vec2f(.0,time*.33));
 let h=fb(flow*vec2f(4.2,9.)+b*2.);
 let turbulence=rain*.125+shore*.55+bow*.84+wake*1.24;
 let ripple=(vec2f(a-.5,b-.5)+.46*(h-.5))*(.48+turbulence)+swells*.065;
 let uv=clamp(i.pos.xy/g.time.zw+ripple*vec2f(.033,.082),vec2f(.002),vec2f(.998));
 let mirrorSample=textureSampleLevel(reflectedColor,sam,uv,0.);
 let ray=normalize(reflect(-view,vec3f(0.,1.,0.))+vec3f(ripple.x*.27,ripple.y*.36,0.));
 var sky=mirrorSample.rgb;
 if(mirrorSample.a<.998){sky=mix(horizon(ray),sky,mirrorSample.a);}
 let fres=.084+.46*pow(1.-clamp(view.y,0.,1.),3.);
 let cloud=fb(q*vec2f(.86,.61)+ripple*1.13+vec2f(.03*time,0.));
 let opening=smoothstep(.15,4.7,-q.y)*(1.-smoothstep(1.5,4.2,abs(q.x-3.)));
 let skyBand=smoothstep(.32,.68,cloud)*opening*(.64+.36*shade)*(1.-cloudCover*.74);
 let veil=fb(q*vec2f(.77,.39)+ripple*.29+time*.009);
 let mirror=mix(sky,sky*vec3f(.192,.354,.496),1.-mirrorSample.a)+vec3f(.86,.98,1.25)*skyBand*(.25+veil);
 let rift=fb(vec2f(warp.x*8.+warp.y*3.,warp.y*56.-time*7.4)+b*2.);
 let streaks=pow(smoothstep(.57,.84,rift),2.)*smoothstep(.31,.76,veil);
 let pebbles=fb(q*20.+ripple*1.62);
 let bed=mix(vec3f(.058,.069,.049),vec3f(.234,.185,.126),smoothstep(.33,.69,pebbles));
 let channel=mix(vec3f(.004,.016,.024),bed,exp(-depth*6.));
 let foam=smoothstep(.625,.824,h*.58+b*.42+.226*turbulence);
 let lace=foam*clamp(turbulence,0.,1.);
 let crest=pow(clamp((b+h)*.85-.24,0.,1.),7.);
 color=mix(channel*(.48+.92*shade),mirror,clamp(fres+ripple.y*.14,.06,.65));
 color+=(vec3f(.19,.26,.34)*lace+vec3f(.051,.085,.134)*crest)*(.33+.67*shade);
 let cap=swells.y*.28+.37*b+.36*h;
 let glitter=pow(smoothstep(.61,.93,cap),2.);
 color+=vec3f(.062,.103,.155)*glitter*(.22+.78*shade);
 color+=vec3f(.102,.157,.211)*streaks*(.28+.72*shade);
 color*=1.-night*.66;
 let ice=smoothstep(.42,.93,shore+patches*.53)*snow;
 color=mix(color,vec3f(.45,.572,.648)*(.42+.51*grain)*(.58+shade*.34)*(1.-.78*night),ice);
 }
 for(var j=0;j<12;j++){
 let a=g.lights[j];let delta=a.xyz-p;let r=dot(delta,delta);
 if(r<65. && a.w>0.){
 let light=normalize(delta);
 if(m== -13. || m== -7.){
 let spot=dot(normalize(view+light),n);
 color+=vec3f(  .51,.222,.073)*g.time.y*(.52+water*1.19)*pow(max(0.,spot),28.)*(.44+grain)*max(0.,1.-r/21.);
 }
 if(m== -2.){
 let diff=delta.xz+view.xz*delta.y/max(.15,view.y);
 let axis=normalize(view.xz+vec2f(.00001));
 let width=dot(diff,vec2f(axis.y,-axis.x))+.48*(grain-.5);
 color+=vec3f(1.13,.53,.188)*g.time.y*exp(-16.*width*width-.192*pow(abs(dot(diff,axis)),2.))*smoothstep(.37,.79,noise(q*vec2f(15.,58.)-g.time.x));
 }
 color+=vec3f(1.,.392,.083)*a.w*g.time.y*(.089*c+brdf(c,n,view,light,rough,metal))*max(0.,1.-r/17.)/(.34+r);
 }}
 if(m== -7.){color+=vec3f(.074,.105,.167)*pow(abs(n.y),8.)*pow(1.-rough,6.)*shade*(1.-night);}
 if(m== -13. || m== -7.){
 let wet=smoothstep(.23,.68,grain*.43+patches*.57)*(1.-smoothstep(.37,.69,rough));
 let sky=vec3f(.078,.105,.156)*pow(abs(n.y),6.)*(1.-night*.9);
 color+=sky*wet*(.28+shade*.37);
 }
 if(i.flag> -4. && water>.001 && road && n.y>.48){
 let drop=q*3.6;
 let id=floor(drop);
 let phase=fract(g.time.x*2.17+hash(id));
 let dist=length(fract(drop)-.5);
 let rings=sin((dist-phase*.53)*81.)*exp(-abs(dist-phase*.42)*19.)*(1.-phase)*rain;
 let offset=vec2f(grain-.5,noise(q*24.)-.5)*(.046-.039*puddle)+rings*.012;
 let uv=clamp(i.pos.xy/g.time.zw+offset,vec2f(.002),vec2f(.998));
 var reflection=textureSampleLevel(roadColor,sam,uv,0.).rgb;
 let fres=.24+.57*pow(1.-clamp(view.y,0.,1.),2.);
 let pool=mix(water*.133,.88,puddle);
 if(m== -7.){reflection=mix(reflection,vec3f(.22,.27,.36),.59);}
 reflection*=1.-night*.65;
 color=mix(color,reflection,pool*fres)+vec3f(.25,.28,.31)*abs(rings)*puddle;
 }
 color+=g.storm.z*vec3f(.51,.68,1.)*select(.04+c*(.39+.75*max(n.y,0.)),.086+color*.4,m== -2.);
 if(i.flag>0.){color=mix(color,select(vec3f(.02,.84,.58),vec3f(1.,.07,.024),i.flag>1.5),.57);}
 let fade=smoothstep(12.,23.,length(q-vec2f(1.,0.)));
 color=mix(color,mix(vec3f(.164,.209,.266),vec3f(.012,.036,.083),night),fade);
 return vec4f(color*1.08/(1.+color*.692),1.);
}
