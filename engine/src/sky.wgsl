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
 let uv=d.xz/(height+.13)*1.25+vec2f(g.time.x*.021,g.time.x*.006);
 let density=clouds(uv);
 let alpha=smoothstep(.42,.715,density+overcast*.31);
 let rim=pow(1.-abs(alpha-.46),4.);
 let base=mix(vec3f(.77,.785,.803),vec3f(.13,.21,.33),dusk);
 var cloud=mix(base,vec3f(.064,.094,.142),overcast)*(.46+1.23*(1.-density))*(1.-.81*night);
 cloud+=tint*(rim+halo*.35)*(1.-overcast)*(.41+.35*dusk);
 sky=mix(sky,cloud,alpha);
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
 let ridge=.012+.067*skyNoise(d.xz*9.)+.026*skyNoise(d.xz*51.);
 return mix(vec3f(.147,.177,.238)*(1.-.78*night),sky,smoothstep(ridge-.008,ridge+.001,d.y));
}
