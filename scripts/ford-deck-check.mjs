// Compare render geometry and support heights without a browser or campaign.
import {createRequire} from 'node:module';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const web=createRequire(resolve('apps/web/package.json'));
const {createServer}=web('vite');
const server=await createServer({
  root:resolve('prototypes/alder-ford'),configFile:false,server:{middlewareMode:true,hmr:false},
  optimizeDeps:{noDiscovery:true},resolve:{alias:{
    'three/addons':resolve('apps/web/node_modules/three/examples/jsm'),
    'three':resolve('apps/web/node_modules/three/build/three.module.js'),
  }},
});
try{
  const {environmentLayer}=await server.ssrLoadModule('/environment.ts');
  const {deckHeight,waterHeight}=await server.ssrLoadModule('/spans.ts');
  const T=await server.ssrLoadModule('/@fs/'+resolve('apps/web/node_modules/three/build/three.module.js').replaceAll('\\','/'));
  const world=new T.Scene(), fixed=new T.Group();
  world.add(fixed);
  const props=environmentLayer(world,()=>0,fixed,false);
  const state={version:0,log:[],objects:[],held:[]};
  const bridge={id:'ford',kind:'bridge',hp:6,burning:false,x:36,y:35,across:false};
  const check=()=>{
    world.updateMatrixWorld(true);
    for(const side of [-1,1]){
      for(let i=0;i<30;i++){
        const x=3+side*(i+.5)*.1;
        const y=props.floor(x,2.5);
        const ray=new T.Raycaster(new T.Vector3(x,2,2.5),new T.Vector3(0,-1,0));
        const hits=ray.intersectObjects(world.children.filter(n=>n.visible),true);
        assert.ok(hits[0]&&Math.abs(hits[0].point.y-y)<.018,'surface mismatch at '+x);
      }
    }
    assert.equal(props.floor(3,2.5),deckHeight);
    assert.equal(props.floor(-.1,2.5),0);
  };
  props.sync(state);
  assert.ok(fixed.visible);
  check();
  props.sync({...state,version:1,objects:[bridge]});
  assert.equal(fixed.visible,false);
  check();
  props.sync({...state,version:2,objects:[{...bridge,hp:0}]});
  assert.equal(fixed.visible,false);
  assert.equal(props.floor(3,2.5),waterHeight);
  props.sync({...state,version:3});
  check();
  props.clear();
  const blank=new T.Group();
  const empty=environmentLayer(new T.Scene(),()=>0,blank,true);
  empty.sync(state);
  assert.equal(blank.children.length,0);
  assert.equal(empty.floor(3,2.5),0);
  console.log('180 deck samples, collapse, restoration and blank scene passed');
}finally{await server.close()}
