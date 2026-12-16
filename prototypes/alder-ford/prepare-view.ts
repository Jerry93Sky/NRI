import * as T from 'three';

// Submit materials once and poll only live programs. The scene can be
// disposed or change quality before the driver finishes linking them.
export function prepareView(renderer:T.WebGLRenderer,scene:T.Scene,camera:T.Camera,target:T.WebGLRenderTarget|null){
  const canvas=renderer.domElement;
  const gl=renderer.getContext();
  const parallel=gl.getExtension('KHR_parallel_shader_compile');
  let done=!parallel, started=-1, signature='';
  if(!done)canvas.dataset.preparing='true';
  return {
    ready(now:number){
      if(done||!parallel)return true;
      if(started<0)started=now;
      const key=[canvas.dataset.innModel,canvas.dataset.riverbank,canvas.dataset.heroFigures,canvas.dataset.raider].join('/');
      if(signature!==key){
        signature=key;
        // Match the output colour space of the offscreen pass. No shadow or
        // geometry rendering and no changes to object parents or visibility.
        const prev=renderer.getRenderTarget();
        const batch=new T.Group();
        scene.traverseVisible(obj=>{
          if(obj instanceof T.Mesh||obj instanceof T.Points||obj instanceof T.Line||obj instanceof T.Sprite)
            batch.children.push(obj);
        });
        try{
          if(target)renderer.setRenderTarget(target);
          renderer.compile(batch,camera,scene);
        }finally{
          if(target)renderer.setRenderTarget(prev);
        }
      }
      // Let the normal render path handle unsupported or stalled drivers.
      if(now-started<15000 && renderer.info.programs?.some(p=>p.program &&
          !gl.getProgramParameter(p.program,parallel.COMPLETION_STATUS_KHR)))return false;
      done=true;
      return true;
    }
  };
}
