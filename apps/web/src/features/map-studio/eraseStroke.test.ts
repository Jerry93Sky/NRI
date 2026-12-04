import { expect,test } from 'vitest';
import { eraseStroke } from './eraseStroke';
test('cuts a crossing inside a sparse saved stroke while preserving both halves',()=>{
  expect(eraseStroke([{x:0,y:20},{x:100,y:20}],[{x:50,y:0},{x:50,y:40}],10))
    .toEqual([[{x:0,y:20},{x:40,y:20}],[{x:60,y:20},{x:100,y:20}]]);
});
test('recovers the original point array outside the eraser and erases a single stamp',()=>{
  const points=[{x:8,y:8}];
  expect(eraseStroke(points,[{x:90,y:90}],10)[0]).toBe(points);
  expect(eraseStroke(points,[{x:8,y:8}],10)).toEqual([]);
});
