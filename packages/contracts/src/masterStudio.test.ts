import { describe,expect,it } from 'vitest';
import { editableMaterial,materialDocumentSchema } from '@nri/contracts/master-studio';
const id='719f36be-0323-41cb-be3b-d23488827b10';
const pin={id,revision:1};
describe('pinned master material revisions',()=>{
  it('initializes a narrative NPC without a ruleset or sheet',()=>{
    const d=materialDocumentSchema.parse({kind:'NPC',title:'Mira'});
    expect(d.characterPin).toBeNull();expect(d.placements).toEqual([]);expect(d.gmNotes).toBe('');
    expect(editableMaterial({...d,...pin,characterSnapshot:null})).toEqual(d);
  });
  it('requires a single pinned map for encounter markers',()=>{
    const placement={id,kind:'SPAWN',x:0,y:0,label:'Bridge'};
    const encounter={kind:'ENCOUNTER',title:'Bridge',placements:[placement]};
    expect(materialDocumentSchema.safeParse(encounter).success).toBe(false);
    const valid={...encounter,mapPins:[{...pin,projection:'DIMETRIC'}]};
    expect(materialDocumentSchema.safeParse(valid).success).toBe(true);
    expect(materialDocumentSchema.safeParse({...valid,placements:[{...placement,kind:'NPC'}]}).success).toBe(false);
    expect(materialDocumentSchema.safeParse({...valid,placements:[placement,placement]}).success).toBe(false);
  });
  it('validates version pins, database-safe text, asset encoding and character applicability',()=>{
    const d={kind:'LOCATION',title:'Willow Ford'};
    for(const extra of [{links:[pin,pin]}, {links:[{id,revision:0}]},{title:'bad\u0000text'},{image:'https://example.test/a.webp'}, {characterPin:pin}]) {
      expect(materialDocumentSchema.safeParse({...d,...extra}).success).toBe(false);
    }
  });
});
