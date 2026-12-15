// Render orthographic thumbnails from the same GLBs as the game, using local Three.js.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
const { chromium }=createRequire(process.cwd()+'/apps/web/package.json')('@playwright/test');
const out='apps/web/public/ford';
const app=createServer((req,res)=>{
  const path=req.url.slice(1);
  if(!path) return res.end('<script type="importmap">'+JSON.stringify({imports:{three:'/three/build/three.module.js'}})+'</script>');
  if(!/^(three\/[\w./-]+\.js|ford\/[\w-]+\.(glb|jpg|png))$/.test(path)||path.includes('..'))return res.writeHead(404).end();
  if(path.endsWith('.js'))res.setHeader('content-type','application/javascript');
  res.end(readFileSync((path.startsWith('three/')?'prototypes/alder-ford/node_modules/':'apps/web/public/')+path));
});
app.listen(0,'127.0.0.1');
await once(app,'listening');
const browser=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader']});
try {
 const page=await browser.newPage();
 await page.goto('http://127.0.0.1:'+app.address().port);
 await page.evaluate(async()=>{
  const T=await import('three');
  const {GLTFLoader}=await import('/three/examples/jsm/loaders/GLTFLoader.js');
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true});
  renderer.setSize(256,208);
  renderer.outputColorSpace=T.SRGBColorSpace;
  const camera=new T.OrthographicCamera(-1,1,.8125,-.8125,.01,100);
  camera.position.set(3.2,3.8,7);camera.lookAt(0,0,0);
  const scene=new T.Scene(), sun=new T.DirectionalLight(0xffe6c6,2.4), rim=new T.DirectionalLight(0xceeaff,3);
  sun.position.set(-4,7,5);rim.position.set(2,3,-4);
  scene.add(sun,rim,new T.HemisphereLight(0xfff8ec,0xffd2a4,1.9));
  window.draw=async name=>{
   const {scene:model}=await new GLTFLoader().loadAsync('/ford/'+name);
   const bounds=new T.Box3().setFromObject(model);
   model.position.sub(bounds.getCenter(new T.Vector3()));
   scene.add(model);camera.updateMatrixWorld();model.updateMatrixWorld();
   const box=new T.Box3();
   model.traverse(o=>{
    if(!o.isMesh)return;
    const pos=o.geometry.attributes.position, v=new T.Vector3();
    for(let i=0;i<pos.count;i++) box.expandByPoint(v.fromBufferAttribute(pos,i).applyMatrix4(o.matrixWorld).applyMatrix4(camera.matrixWorldInverse));
   });
   const size=box.getSize(new T.Vector3());
   camera.zoom=1.8/Math.max(size.x,size.y/.8125);camera.updateProjectionMatrix();
   const middle=box.getCenter(new T.Vector3());middle.z=0;
   model.position.sub(middle.applyQuaternion(camera.quaternion));
   renderer.render(scene,camera);
   scene.remove(model);
   model.traverse(o=>{if(o.isMesh){o.geometry.dispose();o.material.map?.dispose();o.material.dispose()}});
   return renderer.domElement.toDataURL('image/webp',.94);
  };
 });
 for(const name of readdirSync(out).filter(f=>f.endsWith('.glb'))){
  if(process.argv.includes('--missing')&&existsSync(out+'/'+name.replace('.glb','.webp')))continue;
  const uri=await page.evaluate(n=>window.draw(n),name);
  writeFileSync(out+'/'+name.replace('.glb','.webp'),Buffer.from(uri.split(',')[1],'base64'));
 }
} finally { await browser.close();app.close(); }
