// Shared positions in server cells. The front door spans x=20..22 at y=30.
export const innFixtures={
  hearth:{x:23,y:19,halfX:.88,halfY:.54},
  chest:{x:14,y:20,halfX:.71,halfY:.51},
  candles:{x:16,y:23,halfX:1.55,halfY:.62},
} as const;
export const innTables=[
  {x:16,y:27,halfX:1.15,halfY:1.09},
  {x:24,y:26,halfX:1.08,halfY:1.04},
  {x:18,y:19,halfX:1.62,halfY:.54},
];
export const innDoor=(s:{kind:string;start:{x:number;y:number};end:{x:number;y:number}})=>
  s.kind==='DOOR' && s.start.y===960 && s.end.y===960 && Math.min(s.start.x,s.end.x)===640 && Math.max(s.start.x,s.end.x)===704;
export const inInn=(p:{x:number;y:number})=>p.x>12&&p.x<26&&p.y>18&&p.y<30;
export const innDefaults={hearth:true,chest:false,candles:true};
