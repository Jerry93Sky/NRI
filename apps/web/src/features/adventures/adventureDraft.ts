import {adventureRecoverySchema,type AdventureDocument} from '@nri/contracts/adventures';
export function adventureDraftStore(ownerId:string,projectId:string){
  const prefix='everdoor.draft.adventure.'+ownerId+'.'+projectId+'.';
  let tab=crypto.randomUUID() as string;
  try{tab=sessionStorage.getItem('everdoor.adventure.tab')??tab;sessionStorage.setItem('everdoor.adventure.tab',tab);}catch{/* In-memory identity. */}
  const key=prefix+tab;
  function read(){
    try{
      const keys=Object.keys(localStorage).filter(k=>k.startsWith(prefix)),found=keys.flatMap(k=>{
        try{const row=adventureRecoverySchema.safeParse(JSON.parse(localStorage.getItem(k)??'null'));return row.success?[{key:k,...row.data}]:[];}catch{return [];}
      });
      const dismissed=Number(sessionStorage.getItem(prefix+'dismissed')??0);
      return found.find(row=>row.key===key)??found.filter(row=>row.time>dismissed).sort((a,b)=>b.time-a.time)[0]??null;
    }catch{return null;}
  }
  function write(doc:AdventureDocument,revision:number){try{localStorage.setItem(key,JSON.stringify({revision,time:Date.now(),doc}));return true;}catch{return false;}}
  function clear(){try{localStorage.removeItem(key);}catch{/* Storage is disabled. */}}
  function dismiss(time:number){try{sessionStorage.setItem(prefix+'dismissed',String(time));}catch{/* Storage is disabled. */}}
  return {read,write,clear,dismiss,key};
}
