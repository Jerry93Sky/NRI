import {describe,expect,it} from 'vitest';
import {adventureDocumentSchema,adventureDraftSchema,blankAdventure,createAdventureNode,removeAdventureNode,unreachableNodes,compareAdventureVersions} from '@nri/contracts/adventures';
function fixture(){const a=createAdventureNode('Gate',0),b=createAdventureNode('Dock',1);
  const doc={...blankAdventure('Tide'),nodes:[a,b],startNodeId:a.id,edges:[{id:crypto.randomUUID(),from:a.id,to:b.id,title:'Cross',condition:'',description:'',gmNotes:''}]};
  return {a,b,doc};}
describe('adventure documents',()=>{
  it('reads legacy visibility and recovers partially typed titles without accepting them for publication',()=>{
    const {doc}=fixture();const {visibility,...old}=doc.nodes[0]!;expect(visibility).toBe('PUBLIC');
    expect(adventureDocumentSchema.parse({...doc,nodes:[old,doc.nodes[1]]}).nodes[0]?.visibility).toBe('PUBLIC');
    const unfinished={...doc,nodes:[{...old,title:''},doc.nodes[1]]};
    expect(adventureDraftSchema.safeParse(unfinished).success).toBe(true);expect(adventureDocumentSchema.safeParse(unfinished).success).toBe(false);
  });
  it('persists 250 positioned nodes and distinguishes insertion from a chapter reordering',()=>{
    const {doc}=fixture(),nodes=Array.from({length:250},(_,i)=>createAdventureNode('Stop '+i,i,'QUEST'));
    expect(adventureDocumentSchema.safeParse({...blankAdventure('Route'),nodes,startNodeId:nodes[0]!.id}).success).toBe(true);
    expect(adventureDocumentSchema.safeParse({...blankAdventure('Route'),nodes:[...nodes,createAdventureNode('Extra',250)]}).success).toBe(false);
    expect(compareAdventureVersions(doc,{...doc,nodes:[nodes[0]!,...doc.nodes]}).reordered).toBe(false);
    expect(compareAdventureVersions(doc,{...doc,nodes:[...doc.nodes].reverse()}).reordered).toBe(true);
  });
  it('accepts returning to a previous location and distinguishes unreachable nodes',()=>{const {a,b,doc}=fixture();
    doc.edges.push({...doc.edges[0]!,id:crypto.randomUUID(),from:b.id,to:a.id});doc.nodes.push(createAdventureNode('Secret',2));
    expect(adventureDocumentSchema.safeParse(doc).success).toBe(true);expect(unreachableNodes(doc).map(n=>n.title)).toEqual(['Secret']);});
  it('deleting a node removes its edges and chooses a remaining start',()=>{const {a,b,doc}=fixture();const next=removeAdventureNode(doc,a.id);
    expect(next.edges).toEqual([]);expect(next.startNodeId).toBe(b.id);expect(doc.edges).toHaveLength(1);
    expect(compareAdventureVersions(doc,next).nodes.removed).toEqual([a.id]);});
  it('rejects dangling and duplicated identities and duplicate material pins',()=>{const {doc}=fixture();
    expect(adventureDocumentSchema.safeParse({...doc,startNodeId:crypto.randomUUID()}).success).toBe(false);
    expect(adventureDocumentSchema.safeParse({...doc,nodes:[doc.nodes[0],doc.nodes[0]]}).success).toBe(false);
    const pin={id:crypto.randomUUID(),revision:1};doc.nodes[0]!.materials=[pin,{...pin,revision:2}];expect(adventureDocumentSchema.safeParse(doc).success).toBe(false);});
});
