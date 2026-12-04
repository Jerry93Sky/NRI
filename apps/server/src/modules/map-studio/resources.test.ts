import { test,expect } from 'vitest';
import sharp from 'sharp';
import { newMap,type ImportedMapResource } from '@nri/contracts/map-studio';
import { verifyMapResources } from './resources.js';

test('accepts a bounded single-frame WebP and rejects a mismatched image format',async()=>{
  const image=sharp({create:{width:8,height:8,channels:4,background:'#406050'}});
  const resource:ImportedMapResource={id:crypto.randomUUID(),kind:'MATERIAL',name:'Forest green',width:8,depth:8,
    elevation:0,rights:'OWNED',top:'data:image/webp;base64,'+(await image.clone().webp().toBuffer()).toString('base64')};
  const doc={...newMap('Forest'),resources:[resource]};
  await expect(verifyMapResources(doc)).resolves.toBeUndefined();
  resource.top='data:image/webp;base64,'+(await image.png().toBuffer()).toString('base64');
  await expect(verifyMapResources(doc)).rejects.toMatchObject({statusCode:400});
});
