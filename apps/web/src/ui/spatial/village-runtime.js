export { startVillage } from '../../../../../prototypes/alder-ford/server-view.ts';

import { collection, describe } from '../../../../../prototypes/alder-ford/powers.ts';
import { preset } from '../../../../../prototypes/alder-ford/tactics.ts';
export const beasts = collection((form) => preset(form, { x: 0, z: 0 })).map((m) => ({
  name: m.name,
  marker: 'ford:' + m.look,
  hp: m.max,
  ability: m.profile.powers[0].name,
  uses: m.profile.powers[0].uses,
  gmNote: [
    m.profile.notes,
    'КД ' + m.ac + ' · Скорость ' + m.speed + ' фт · Атака +' + m.hit + ' · Урон 1d' + m.damage + '+' + m.mod,
    ...m.profile.powers.map((p) => p.name + ' · ' + describe(p)),
  ].join('\n'),
}));

beasts.push({name:'Гоблин-разбойник',marker:'ford:raider',hp:9,ability:'Засада',uses:1,gmNote:'КД 13 · Скорость 30 фт · Засада один раз за встречу'});
