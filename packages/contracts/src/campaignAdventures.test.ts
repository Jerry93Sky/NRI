import { expect,test } from 'vitest';
import { directorCommandSchema,cardLayoutSchema,campaignAdventureViewSchema,visibleToPlayer } from '@nri/contracts/campaign-adventures';

test('a selected audience contains only named players; GM material is always private',()=>{
  const actor=crypto.randomUUID(),other=crypto.randomUUID();
  expect(visibleToPlayer({scope:'GM'},actor)).toBe(false);
  expect(visibleToPlayer({scope:'SELECTED',users:[other]},actor)).toBe(false);
  expect(visibleToPlayer({scope:'SELECTED',users:[actor,other]},actor)).toBe(true);
  expect(visibleToPlayer({scope:'PARTY'},actor)).toBe(true);
});
test('director commands require a revision, a unique request and a valid audience',()=>{
  const actor=crypto.randomUUID(),materialId=crypto.randomUUID(),requestId=crypto.randomUUID();
  const action={type:'REVEAL',materialId,audience:{scope:'SELECTED',users:[actor]}};
  expect(directorCommandSchema.safeParse({requestId,expectedVersion:2,action}).success).toBe(true);
  expect(directorCommandSchema.safeParse({requestId,action}).success).toBe(false);
  for(const users of [[],[actor,actor]])expect(directorCommandSchema.safeParse({requestId,expectedVersion:1,
    action:{...action,audience:{scope:'SELECTED',users}}}).success).toBe(false);
});
test('player projections reject private material or chronicle metadata',()=>{
  const entry={id:crypto.randomUUID(),title:'News',body:'Public',gameDate:'First day',session:1};
  const data={view:'PLAYER',handouts:[],chronicle:[entry]};
  expect(campaignAdventureViewSchema.safeParse(data).success).toBe(true);
  expect(campaignAdventureViewSchema.safeParse({...data,version:4}).success).toBe(false);
  expect(campaignAdventureViewSchema.safeParse({...data,chronicle:[{...entry,related:[]}]}).success).toBe(false);
});
test('a movable lobby card remains within the board',()=>{
  const card={x:20,y:10,width:80,height:30,order:1};
  expect(cardLayoutSchema.safeParse(card).success).toBe(true);
  expect(cardLayoutSchema.safeParse({...card,width:81}).success).toBe(false);
  expect(cardLayoutSchema.safeParse({...card,order:-1}).success).toBe(false);
});
