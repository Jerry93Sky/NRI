import {inventoryLimits,type InventoryItem} from '@nri/contracts/inventory';
import {RulesFault} from '../rulesets/packages.js';

export function reject(code:string,status=409):never { throw new RulesFault(status,code); }

export function container(item:InventoryItem) {
  return item.spec.containerCapacity !== null || item.spec.weightCapacity !== null;
}

export function pileAllowed(spec:InventoryItem['spec']) {
  return spec.stackable && spec.maxCharges === null && spec.maxDurability === null
    && spec.containerCapacity === null && spec.weightCapacity === null;
}

export function compatible(a:InventoryItem,b:InventoryItem) {
  return a.id!==b.id && pileAllowed(a.spec) && a.definitionId===b.definitionId
    && a.definitionRevision===b.definitionRevision && a.parentId===b.parentId
    && !a.equippedSlot && !b.equippedSlot && a.charges===b.charges && a.durability===b.durability
    && Object.keys(a.properties).length===Object.keys(b.properties).length
    && Object.entries(a.properties).every(([key,value])=>b.properties[key]===value);
}

// Validate the final arrangement, including the total weight of each nested subtree.
export function checkInventory(items:InventoryItem[]) {
  if(items.length>inventoryLimits.entries) reject('INVENTORY_FULL');
  const byId=new Map(items.map(item=>[item.id,item]));
  const weights=new Map<string,number>(),units=new Map<string,number>();
  for(const item of items) {
    if(item.equippedSlot && (item.parentId || item.quantity!==1)) reject('ITEM_EQUIPPED');
    let parentId=item.parentId;
    if(parentId) units.set(parentId,(units.get(parentId)??0)+item.quantity);
    const visited=new Set([item.id]);
    while(parentId) {
      if(visited.has(parentId)) reject('CONTAINER_CYCLE');
      if(visited.size>inventoryLimits.depth) reject('CONTAINER_TOO_DEEP');
      visited.add(parentId);
      const parent=byId.get(parentId);
      if(!parent || !container(parent)) reject('INVALID_CONTAINER');
      weights.set(parentId,(weights.get(parentId)??0)+(item.spec.weight??0)*item.quantity);
      parentId=parent.parentId;
    }
  }
  for(const item of items) {
    if(item.spec.containerCapacity!==null && (units.get(item.id)??0)>item.spec.containerCapacity) reject('CONTAINER_FULL');
    if(item.spec.weightCapacity!==null && (weights.get(item.id)??0)>item.spec.weightCapacity) reject('CONTAINER_OVERWEIGHT');
  }
}

export function descendants(items:InventoryItem[],root:InventoryItem) {
  const result=[root],seen=new Set([root.id]);
  for(let i=0;i<result.length;i++) {
    for(const child of items.filter(item=>item.parentId===result[i]!.id)) {
      if(seen.has(child.id)) reject('CONTAINER_CYCLE');
      seen.add(child.id);result.push(child);
    }
  }
  return result;
}
