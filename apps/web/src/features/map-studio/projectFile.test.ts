import { test,expect } from 'vitest';
import { newMap } from '@nri/contracts/map-studio';
import { decodeMapProject,encodeMapProject } from './projectFile';

test('imports unchanged legacy projects and verifies checksums of portable projects',async()=>{
  const doc = newMap('Old quarry');
  const file = (text:string) => new File([text],'map.everdoor.json');
  expect(await decodeMapProject(file(JSON.stringify(doc)))).toEqual(doc);
  const portable = await encodeMapProject(doc);
  expect(await decodeMapProject(file(portable))).toEqual(doc);
  await expect(decodeMapProject(file(portable.replace('Old quarry','New quarry')))).rejects.toThrow('CHECKSUM');
});
