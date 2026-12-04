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
  it('round-trips decorative markers and validates their authored orientation, scale and allegiance',()=>{
    const marker={id,label:'Banner',kind:'DECOR',x:10,y:15,npc:null,rotation:90,scale:1.75,allegiance:'ALLY'};
    const doc={kind:'ENCOUNTER',title:'Watchtower',mapPins:[{...pin,projection:'TOP_DOWN'}],placements:[marker]};
    expect(materialDocumentSchema.parse(doc).placements[0]).toMatchObject(marker);
    for(const patch of [{scale:0},{scale:4},{rotation:360},{npc:pin},{allegiance:'UNKNOWN'}]) {
      expect(materialDocumentSchema.safeParse({...doc,placements:[{...marker,...patch}]}).success).toBe(false);
    }
  });
  it('accepts a legacy document, safe template choices and a narrative dossier without a sheet',()=>{
    const text={kind:'DOCUMENT',title:'Dispatch',publicText:'# Dispatch\n\n- Cargo'};
    expect(materialDocumentSchema.parse(text).documentTemplate).toBeUndefined();
    expect(materialDocumentSchema.parse({...text,documentTemplate:'TECHNICAL'}).publicText).toBe(text.publicText);
    expect(materialDocumentSchema.safeParse({...text,documentTemplate:'<script>'}).success).toBe(false);
    const npc=materialDocumentSchema.parse({kind:'NPC',title:'Rada',appearance:'Grey coat',biography:'Cartographer',relationships:'Knows the ferryman'});
    expect(npc.characterPin).toBeNull();expect(npc.biography).toBe('Cartographer');
  });
});
