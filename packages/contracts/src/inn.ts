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

export const innSeats=innTables.slice(0,2).flatMap(({x,y})=>[
  {x:x-.39,y:y+.76,angle:Math.PI,name:'Стул'},
  {x:x+.39,y:y+.76,angle:Math.PI,name:'Табурет'},
  {x:x-.38,y:y-.76,angle:0,name:'Скамья слева'},
  {x:x+.38,y:y-.76,angle:0,name:'Скамья справа'},
]);
export const stairFoot={x:13.5,y:29},stairHead={x:13.5,y:24};
export const stairWell={x:13.4,y:26.62,halfX:.88,halfY:1.75};
export const roomWalls=[
  [12,23,15,23],[17,23,22,23],[24,23,26,23],[19.5,18,19.5,23],
  [17,26,20,26],[22,26,26,26],[17,26,17,30],
] as const;
export const roomBeds=[{x:13.5,y:20},{x:24.6,y:20},{x:18.4,y:28.2}];
export const upstairsFurniture=[stairWell,...[{x:14.43,y:19.36},{x:23.69,y:19.36},{x:19.33,y:28.9}].map(p=>({...p,halfX:.32,halfY:.33})),...roomBeds.map(p=>({...p,halfX:.73,halfY:1.22})),
  {x:18.6,y:18.7,halfX:.65,halfY:.47},{x:20.55,y:18.7,halfX:.65,halfY:.47},
  {x:25,y:29.3,halfX:.65,halfY:.47}];
export function canSit(p:{x:number;y:number},s:typeof innSeats[number]){
  return Math.hypot(s.x-p.x,s.y-p.y)<=1.6 && (s.angle===0?p.y<=s.y:p.y>=s.y);
}
