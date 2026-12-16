// The same moving cloud field illuminates water and fills uncovered pixels.
fn skyHash(p:vec2f)->f32{
 let a=fract(vec3f(p.xyx)*.1031);
 let b=a+dot(a,a.yzx+33.33);
 return fract((b.x+b.y)*b.z);
}
fn skyNoise(p:vec2f)->f32{
 let a=floor(p);let f=fract(p);let t=f*f*(3.-2.*f);
 return mix(mix(skyHash(a),skyHash(a+vec2f(1,0)),t.x),mix(skyHash(a+vec2f(0,1)),skyHash(a+1.),t.x),t.y);
}
fn clouds(p:vec2f)->f32{
 var v=p;var sum=0.;var amp=.526;
 for(var i=0;i<5;i++){
 sum+=skyNoise(v)*amp;
 v=mat2x2f(1.62,1.31,-1.31,1.62)*v+vec2f(2.8,5.1);
 amp*=.49;
 }
 return sum;
}
// Slice a 3D noise field and attenuate the light through the cloud layer.
fn noise3(p:vec3f)->f32{
 let k=floor(p.y);let f=fract(p.y);let v=p.xz+vec2f(19.,37.)*k;
 return mix(skyNoise(v),skyNoise(v+vec2f(19.,37.)),f*f*(3.-2.*f));
}
fn vapour(p:vec3f)->f32{
 let density=noise3(p)*.54+noise3(p*2.35)*.26+noise3(p*5.9)*.13+noise3(p*13.8)*.07;
 let edge=abs(p.y-2.2);
 return smoothstep(.412,.68,density+g.weather.z*.253-edge*edge*.41);
}
fn horizon(d:vec3f)->vec3f{
 let night=smoothstep(.67,1.,g.time.y);
 let dusk=smoothstep(.28,.65,g.time.y)*(1.-night);
 let overcast=g.weather.z;
 let height=max(.0,d.y);
 let daySky=mix(vec3f(.68,.791,.88),vec3f(.046,.197,.485),smoothstep(.0,.79,height));
 let twilight=mix(vec3f(1.,.51,.224),vec3f(.136,.22,.435),smoothstep(.0,.43,height));
 var sky=mix(mix(daySky,twilight,dusk),mix(vec3f(.045,.083,.162),vec3f(.003,.009,.034),smoothstep(.02,.46,height)),night);
 let sun=normalize(vec3f(g.solar.x,mix(max(.153,g.solar.w),.204,night),g.solar.z));
 let r=length(d-sun);
 let disk=1.-smoothstep(.024,.027,r);
 let halo=exp(-r*6.);
 let tint=mix(mix(vec3f(1.,.92,.76),vec3f(1.,.53,.207),dusk),vec3f(.43,.64,1.),night);
 sky+=tint*(halo*.53+disk*2.7);
 let stars=d.xz/(height+.19)*247.;
 sky+=night*step(.997,skyHash(floor(stars)))*(1.-smoothstep(.01,.3,length(fract(stars)-.5)))*.46;
 var transmission=1.;var light=vec3f(0.);
 let ray=d/max(.104,height+.081);
 let wind=vec3f(g.time.x*.029,0.,g.time.x*.009);
 let skyFill=mix(vec3f(.432,.542,.704),vec3f(.194,.198,.315),dusk);
 let forward=.48+1.3*exp(-r*3.);
 for(var j=0;j<12;j++){
 let layer=1.58+(f32(j)+.21+.53*skyHash(floor(d.xz*2304.)))*.103;
 let pos=vec3f(ray.x*layer,layer,ray.z*layer)+wind;
 let thick=vapour(pos);
 if(thick<.005){continue;}
 let shadow=vapour(pos+sun*.21)*.76+vapour(pos+sun*.58)*.44;
 let phase=exp(-shadow*2.54);
 let opacity=1.-exp(-thick*.48);
 let fill=skyFill*(.57+.42*(layer-1.6))*(1.-.72*overcast);
 let sunlit=forward*tint*phase*(1.-.88*overcast);
 light+=(fill+sunlit)*opacity*transmission;
 transmission*=1.-opacity;
 }
 let density=1.-transmission;
 sky=sky*transmission+light*(1.-night*.81);

 sky=mix(sky,vec3f(.081,.121,.189),overcast*.31);
 // A branched discharge in world space, stable when the camera orbits.
 if(g.storm.z>.001){
 let x=atan2(-d.x,-d.z)-.47;
 let bend=.037*skyNoise(vec2f(height*23.,7.))+.014*skyNoise(vec2f(height*91.,3.))+.006*skyNoise(vec2f(height*271.,8.));
 let line=x+bend-.15*height;
 let fork=abs(line+(height-.387)*.65+.011*sin(86.*height))+max(0.,height-.387);
 let twig=abs(line-(height-.315)*.54+.014*cos(114.*height))+max(0.,height-.315);
 let a=min(abs(line),min(fork*1.7,twig*2.35));
 sky+=vec3f(.63,.74,1.)*g.storm.z*(exp(-abs(x)*4.)*(.25+.54*density)+exp(-a*78.)*.85+exp(-a*600.)*4.);
 }
 let ridge=.022+.06*clouds(d.xz*12.)+.014*skyNoise(d.xz*89.);
 return mix(vec3f(.147,.177,.238)*(1.-.78*night),sky,smoothstep(ridge-.008,ridge+.001,d.y));
}
