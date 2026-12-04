import { expect, it } from 'vitest';
import { mapDocumentSchema, newMap, type MapBarrier, type MapDocument } from '@nri/contracts/map-studio';
import { addRoom } from './editorModel';
import { roomSelection } from './openingEditing';
import { planRoomPartition } from './roomPartition';

function fixture() {
  const doc: MapDocument = { ...newMap('Hall'), elements: addRoom({x:48,y:96},{x:336,y:384},'wood','FLOORS') };
  return { doc, floor:doc.elements.find(e => e.kind === 'AREA')! };
}
for (const axis of ['x','y'] as const) {
  it('splits and rejoins an unchanged perimeter along ' + axis, () => {
    const { doc, floor } = fixture();
    const before = structuredClone(doc);
    const split = planRoomPartition(doc,floor,axis);
    if (split.mode !== 'split') throw new Error('Expected split');
    const divided = split.apply();
    expect(mapDocumentSchema.safeParse(divided).success).toBe(true);
    const floors = divided.elements.filter(e => e.kind === 'AREA');
    expect(floors).toHaveLength(2);
    expect(divided.elements.filter(e => e.kind === 'BARRIER' && e.partition)).toHaveLength(1);
    expect(divided.elements.filter(e => e.kind === 'BARRIER')).toHaveLength(5);
    expect(roomSelection(divided,new Set([floors[1]!.id])).size).toBe(7);
    expect(doc).toEqual(before);
    const join = planRoomPartition(divided,floors[1]!,axis);
    if (join.mode !== 'join') throw new Error('Expected join');
    expect(join.apply()).toEqual(before);
    floors[1]!.material = 'stone';
    expect(planRoomPartition(divided,floors[1]!,axis)).toEqual({mode:'blocked',reason:'surfaces'});
  });
}
it('protects independent barriers, locked layers and existing openings', () => {
  const { doc, floor } = fixture();
  const wall = doc.elements.find((e): e is MapBarrier => e.kind === 'BARRIER')!;
  const cross = { ...wall, roomId:undefined,id:crypto.randomUUID(),obstacle:{ ...wall.obstacle,start:{x:0,y:250},end:{x:390,y:250} } };
  expect(planRoomPartition({...doc,elements:[...doc.elements,cross]},floor,'x')).toEqual({mode:'blocked',reason:'obstruction'});
  wall.locked = true;
  expect(planRoomPartition(doc,floor,'x')).toEqual({mode:'blocked',reason:'locked'});
  wall.locked = false; wall.obstacle.kind='DOOR'; wall.obstacle.doorState='CLOSED';
  expect(planRoomPartition(doc,floor,'x')).toEqual({mode:'blocked',reason:'geometry'});
});
