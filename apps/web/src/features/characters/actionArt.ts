import spellAtlas from './spells.png';

const art: [RegExp,number][] = [
  [/crossbow|bow|arrow|ranged/,1],[/mace|hammer|club|flail/,2],[/axe|halberd/,3],[/dagger|knife|sickle/,4],[/staff|shillelagh/,5],
  [/sacred-flame|smite/,33],[/fire|flame|burning/,6],[/frost|ice|cold/,7],[/shock|thunder|lightning|witch-bolt/,8],
  [/guiding-bolt|radiant|star/,9],[/poison|necrotic|death|inflict/,10],[/missile|eldritch|blast/,11],
  [/shield-of-faith|bless|protection/,12],[/heal|cure|lay-on-hands|second-wind/,13],[/mage-hand|touch/,14],
  [/light|sun/,15],[/sleep|dark|hex|bane/,16],[/bard|inspiration|music|performance|mockery/,17],
  [/rage|intimidation/,18],[/defense|defence|parry|guard/,19],[/dash|acrobat|jump|speed|movement/,20],
  [/perception|insight|investigation|detect/,21],[/stealth|hide|sneak|deception/,22],[/sleight|thieves/,23],
  [/potion|medicine/,24],[/rest|recover/,28],[/unarmed|martial|flurry|strength|athletics/,30],
  [/surge|extra-attack/,31],[/vine|entangle|druid|nature|thorn|animal|survival/,32],[/shield|ward|armor|armour/,34],
  [/arcana|magic|wizard/,35],[/save|check/,25],[/sword|weapon|attack/,0],
];
export function symbol(key: string, fallback: number) {
  return art.find(([pattern]) => pattern.test(key.toLowerCase()))?.[1] ?? fallback;
}
export function paint(icon: number) {
  return { ...(icon >= 36 && {backgroundImage:'url('+spellAtlas+')'}), backgroundPosition: (icon % 6) * 20 + '% ' + Math.floor((icon%36) / 6) * 20 + '%' };
}
