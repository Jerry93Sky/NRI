import type { HeroLook } from '@nri/contracts/spatial';

// Legacy village PCs predate character_looks. A preview is revision zero
// until the player explicitly saves a look. Never write on scene load.
const mira:HeroLook = { gender:0,race:1,skin:1,eyes:2,face:2,cut:5,hair:2,
  cloth:0,outfit:3,circlet:0,trim:2,style:3 };
const yan:HeroLook = { gender:1,race:1,skin:2,eyes:1,face:1,cut:1,hair:4,
  cloth:3,outfit:2,circlet:0,trim:1,style:2 };

export function villageLook(marker:string|null){
  return marker==='ford:mira'?mira:marker==='ford:yan'?yan:null;
}
