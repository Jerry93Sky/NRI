import {z} from 'zod';
import type {ItemDocument} from '@nri/contracts/item-studio';

export const inventoryLimits = { quantity: 1_000_000, entries: 256, depth: 12, group: 32 } as const;
const quantity = z.number().int().min(1).max(inventoryLimits.quantity);
const version = z.number().int().positive().max(2147483647);
const key = z.string().min(1).max(64);
const reference = z.strictObject({id:z.uuid(),expectedVersion:version});
export const inventoryCommandSchema = z.discriminatedUnion('kind', [
  z.strictObject({kind:z.literal('grant'),definitionId:z.uuid(),revision:version,quantity}),
  reference.extend({kind:z.literal('split'),quantity}),
  reference.extend({kind:z.literal('merge'),targetId:z.uuid(),targetVersion:version}),
  z.strictObject({kind:z.literal('move'),items:z.array(reference).min(1).max(inventoryLimits.group),parentId:z.uuid().nullable()}),
  reference.extend({kind:z.literal('equip'),slot:key,replace:reference.optional()}),
  reference.extend({kind:z.literal('unequip')}),
  reference.extend({kind:z.literal('delete')}),
  reference.extend({kind:z.literal('adjust'),properties:z.record(key,z.int()).optional(),
    durability:z.int().nonnegative().optional(),charges:z.int().nonnegative().optional()})
    .refine(i=>i.properties!==undefined||i.durability!==undefined||i.charges!==undefined),
  reference.extend({kind:z.literal('use'),actionId:key}),
]);
export type InventoryCommand = z.infer<typeof inventoryCommandSchema>;
export type InventoryItem = {
  id:string; definitionId:string; definitionRevision:number; originId:string; version:number; quantity:number;
  equippedSlot:string|null; parentId:string|null; charges:number|null; durability:number|null;
  properties:Record<string,number>; spec:ItemDocument;
};
export type InventoryView = {
  items:InventoryItem[]; effectiveValues:Record<string,number>; effectiveLabels:Record<string,string>;
  slots:string[]; availableActionIds:Record<string,string[]>; journal:InventoryJournalEntry[];
};
export type InventoryJournalEntry={id:string;createdAt:string;itemTitle:string;actionLabel:string;resourceId:string|null;
  resourceDelta:number;chargesSpent:number;consumed:number};
