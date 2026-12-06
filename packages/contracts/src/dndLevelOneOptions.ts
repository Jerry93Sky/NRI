import { dndAbilitySchema, dndExpandedLevelOneVersion, dndLevelOneVersion, dndSkillSchema, type DndAbility, type DndEdition } from '@nri/contracts/dnd';

type Skill = typeof dndSkillSchema.options[number];
export const dndLevelOneClasses = ['fighter', 'rogue', 'wizard', 'paladin', 'barbarian', 'bard', 'cleric', 'druid', 'monk', 'ranger', 'sorcerer', 'warlock'] as const;
export const dndLevelOneOrigins = ['human', 'high-elf', 'dwarf', 'halfling', 'tiefling', 'dragonborn'] as const;
export const dndLevelOneBackgrounds = ['acolyte', 'criminal', 'soldier', 'sage'] as const;
type ClassId = typeof dndLevelOneClasses[number];
type OriginId = typeof dndLevelOneOrigins[number];
type BackgroundId = typeof dndLevelOneBackgrounds[number];

type ClassOptions = {
  id: ClassId;
  label: string;
  hitDie: 6 | 8 | 10 | 12;
  savingThrows: DndAbility[];
  skillCount: number;
  skillChoices: Skill[];
  kit: string;
  features: string[];
  proficiency: string;
  spellcasting: 'intelligence' | 'charisma' | 'wisdom' | null;
  gold: number;
  armour: 10 | 11 | 12 | 13 | 14 | 16;
  shield: boolean;
};

const warriorProficiency = 'Simple and martial weapons, all armour, shields';
const commonClasses = {
  fighter: {
    id: 'fighter', label: 'Fighter', hitDie: 10, savingThrows: ['strength', 'constitution'],
    skillCount: 2, skillChoices: ['acrobatics', 'animal-handling', 'athletics', 'history', 'insight', 'intimidation', 'perception', 'survival'],
    armour: 16, shield: false, spellcasting: null, proficiency: warriorProficiency, features: ['Defence fighting style', 'Second Wind'],
    kit: 'Chain mail, greatsword, flail, 2 handaxes, dungeoneer’s pack', gold: 0,
  },
  rogue: {
    id: 'rogue', label: 'Rogue', hitDie: 8, savingThrows: ['dexterity', 'intelligence'],
    skillCount: 4, skillChoices: ['acrobatics', 'athletics', 'deception', 'insight', 'intimidation', 'investigation', 'perception',
      'performance', 'persuasion', 'sleight-of-hand', 'stealth'],
    armour: 11, shield: false, spellcasting: null,
    proficiency: 'Simple weapons, hand crossbows, longswords, rapiers, shortswords, light armour, thieves’ tools',
    features: ['Expertise', 'Sneak Attack (1d6)', 'Thieves’ Cant'],
    kit: 'Leather armour, rapier, shortbow, 20 arrows, burglar’s pack, 2 daggers, thieves’ tools', gold: 0,
  },
  wizard: {
    id: 'wizard', label: 'Wizard', hitDie: 6, savingThrows: ['intelligence', 'wisdom'],
    skillCount: 2, skillChoices: ['arcana', 'history', 'insight', 'investigation', 'medicine', 'religion'],
    armour: 10, shield: false, spellcasting: 'intelligence',
    proficiency: 'Daggers, darts, slings, quarterstaffs, light crossbows',
    features: ['Spellcasting', 'Arcane Recovery'],
    kit: 'Quarterstaff, component pouch, scholar’s pack, spellbook', gold: 0,
  },
  paladin: {
    id: 'paladin', label: 'Paladin', hitDie: 10, savingThrows: ['wisdom', 'charisma'],
    skillCount: 2, skillChoices: ['athletics', 'insight', 'intimidation', 'medicine', 'persuasion', 'religion'],
    armour: 16, shield: true, spellcasting: null, proficiency: warriorProficiency,
    features: ['Lay on Hands (5 HP)', 'Divine Sense'],
    kit: 'Chain mail, shield, longsword, 5 javelins, priest’s pack, holy symbol', gold: 0,
  },
} satisfies Partial<Record<ClassId, ClassOptions>>;

const classes: Record<DndEdition, ClassOptions[]> = {
  '2014': Object.values(commonClasses),
  '2024': [
    { ...commonClasses.fighter, skillChoices: [...commonClasses.fighter.skillChoices, 'persuasion'],
      features: [...commonClasses.fighter.features, 'Weapon Mastery'], gold: 4,
      kit: 'Chain mail, greatsword, flail, 8 javelins, dungeoneer’s pack' },
    { ...commonClasses.rogue, skillChoices: commonClasses.rogue.skillChoices.filter(skill => skill !== 'performance'),
      proficiency: 'Simple weapons, finesse or light martial weapons, light armour, thieves’ tools',
      features: [...commonClasses.rogue.features, 'Weapon Mastery'],
      kit: 'Leather armour, 2 daggers, shortsword, shortbow, 20 arrows, quiver, thieves’ tools, burglar’s pack', gold: 8 },
    { ...commonClasses.wizard, skillChoices: [...commonClasses.wizard.skillChoices, 'nature'],
      proficiency: 'Simple weapons', features: [...commonClasses.wizard.features, 'Ritual Adept'],
      kit: '2 daggers, quarterstaff arcane focus, robe, spellbook, scholar’s pack', gold: 5 },
    { ...commonClasses.paladin, spellcasting: 'charisma',
      features: ['Lay on Hands (5 HP)', 'Spellcasting', 'Weapon Mastery'],
      kit: 'Chain mail, shield, longsword, 6 javelins, holy symbol, priest’s pack', gold: 9 },
  ],
};

const named = (ids: string[]) => ids.map(id => ({
  id, label: id.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' '),
}));
const wizardCantrips = named(['fire-bolt', 'mage-hand', 'light', 'prestidigitation', 'ray-of-frost', 'minor-illusion', 'shocking-grasp']);
const wizardSpells = named(['burning-hands', 'charm-person', 'detect-magic', 'feather-fall', 'find-familiar', 'mage-armor',
  'magic-missile', 'shield', 'sleep', 'thunderwave']);
const paladinSpells = named(['bless', 'cure-wounds', 'divine-favor', 'heroism', 'protection-from-evil-and-good', 'shield-of-faith']);
const languages = named(['common', 'dwarvish', 'elvish', 'giant', 'gnomish', 'goblin', 'halfling', 'orc', 'draconic']);

type Origin = {
  id: OriginId;
  label: string;
  speed: number;
  darkvision: number;
  size?: 'small' | 'medium';
  healthBonus?: number;
  grantedCantrip?: string;
  increases: Partial<Record<DndAbility, number>>;
  skillChoices: Skill[];
  cantripChoices: typeof wizardCantrips;
  grantedSkills: Skill[];
  traits: string[];
};
const origins: Record<DndEdition, Origin[]> = {
  '2014': [
    { id: 'human', label: 'Human', speed: 30, darkvision: 0,
      increases: Object.fromEntries(dndAbilitySchema.options.map(ability => [ability, 1])),
      skillChoices: [], cantripChoices: [], grantedSkills: [], traits: [] },
    { id: 'high-elf', label: 'High Elf', speed: 30, darkvision: 60, increases: { dexterity: 2, intelligence: 1 },
      skillChoices: [], cantripChoices: wizardCantrips, grantedSkills: ['perception'],
      traits: ['Darkvision 60 ft.', 'Fey Ancestry', 'Trance', 'Elf Weapon Training'] },
  ],
  '2024': [
    { id: 'human', label: 'Human · Tough', speed: 30, darkvision: 0, increases: {},
      skillChoices: [...dndSkillSchema.options], cantripChoices: [], grantedSkills: [],
      traits: ['Tough', 'Skillful', 'Resourceful'] },
    { id: 'high-elf', label: 'Elf · High Elf', speed: 30, darkvision: 60, increases: {},
      skillChoices: ['insight', 'perception', 'survival'], cantripChoices: [], grantedSkills: [],
      traits: ['Darkvision 60 ft.', 'Fey Ancestry', 'Trance', 'Prestidigitation'] },
  ],
};

type Background = {
  id: BackgroundId;
  label: string;
  skills: Skill[];
  abilities: DndAbility[];
  feat: string | null;
  kit: string;
  tools: string;
  gold: number;
};
const backgrounds: Record<DndEdition, Background[]> = {
  '2014': [
    { id: 'acolyte', label: 'Acolyte', skills: ['insight', 'religion'], abilities: [],
      feat: 'Shelter of the Faithful', tools: '', kit: 'Holy symbol, prayer book, incense, vestments, common clothes, pouch', gold: 15 },
  ],
  '2024': [
    { id: 'criminal', label: 'Criminal', skills: ['sleight-of-hand', 'stealth'],
      abilities: ['dexterity', 'constitution', 'intelligence'], feat: 'Alert', tools: 'Thieves’ tools',
      kit: '2 daggers, thieves’ tools, crowbar, 2 pouches, traveller’s clothes', gold: 16 },
    { id: 'soldier', label: 'Soldier', skills: ['athletics', 'intimidation'],
      abilities: ['strength', 'dexterity', 'constitution'], feat: 'Savage Attacker', tools: 'Dice set',
      kit: 'Spear, shortbow, 20 arrows, dice set, healer’s kit, quiver, traveller’s clothes', gold: 14 },
  ],
};

const allSkills = [...dndSkillSchema.options];
const addedClasses: readonly ClassOptions[] = [
  { id: 'barbarian', label: 'Barbarian', hitDie: 12, savingThrows: ['strength', 'constitution'], skillCount: 2,
    skillChoices: ['animal-handling', 'athletics', 'intimidation', 'nature', 'perception', 'survival'],
    proficiency: 'Simple and martial weapons, light and medium armour, shields', features: ['Rage', 'Unarmoured Defense'],
    kit: 'Greataxe, handaxes, javelins, explorer’s pack', gold: 0, armour: 10, shield: false, spellcasting: null },
  { id: 'bard', label: 'Bard', hitDie: 8, savingThrows: ['dexterity', 'charisma'], skillCount: 3, skillChoices: allSkills,
    proficiency: 'Simple weapons, hand crossbows, longswords, rapiers, shortswords, light armour, three musical instruments',
    features: ['Spellcasting', 'Bardic Inspiration (d6)'], kit: 'Rapier, dagger, lute, leather armour, entertainer’s pack',
    gold: 0, armour: 11, shield: false, spellcasting: 'charisma' },
  { id: 'cleric', label: 'Cleric', hitDie: 8, savingThrows: ['wisdom', 'charisma'], skillCount: 2,
    skillChoices: ['history', 'insight', 'medicine', 'persuasion', 'religion'], proficiency: 'Simple weapons, light and medium armour, shields; Life Domain grants heavy armour',
    features: ['Spellcasting', 'Life Domain', 'Disciple of Life'], kit: 'Mace, chain mail, shield, holy symbol, priest’s pack',
    gold: 0, armour: 16, shield: true, spellcasting: 'wisdom' },
  { id: 'druid', label: 'Druid', hitDie: 8, savingThrows: ['intelligence', 'wisdom'], skillCount: 2,
    skillChoices: ['arcana', 'animal-handling', 'insight', 'medicine', 'nature', 'perception', 'religion', 'survival'],
    proficiency: 'Druid weapons, light and medium armour, shields, herbalism kit. No metal armour or shields',
    features: ['Spellcasting', 'Druidic'], kit: 'Quarterstaff, leather armour, wooden shield, druidic focus, explorer’s pack',
    gold: 0, armour: 11, shield: true, spellcasting: 'wisdom' },
  { id: 'monk', label: 'Monk', hitDie: 8, savingThrows: ['strength', 'dexterity'], skillCount: 2,
    skillChoices: ['acrobatics', 'athletics', 'history', 'insight', 'religion', 'stealth'],
    proficiency: 'Simple weapons, shortswords, one artisan’s tool or musical instrument', features: ['Martial Arts (d4)', 'Unarmoured Defense'],
    kit: 'Shortsword, darts, explorer’s pack', gold: 0, armour: 10, shield: false, spellcasting: null },
  { id: 'ranger', label: 'Ranger', hitDie: 10, savingThrows: ['strength', 'dexterity'], skillCount: 3,
    skillChoices: ['animal-handling', 'athletics', 'insight', 'investigation', 'nature', 'perception', 'stealth', 'survival'],
    proficiency: 'Simple and martial weapons, light and medium armour, shields', features: ['Favored Enemy', 'Natural Explorer'],
    kit: 'Leather armour, two shortswords, longbow, arrows, explorer’s pack', gold: 0, armour: 11, shield: false, spellcasting: null },
  { id: 'sorcerer', label: 'Sorcerer', hitDie: 6, savingThrows: ['constitution', 'charisma'], skillCount: 2,
    skillChoices: ['arcana', 'deception', 'insight', 'intimidation', 'persuasion', 'religion'],
    proficiency: 'Daggers, darts, slings, quarterstaffs, light crossbows', features: ['Spellcasting', 'Draconic Bloodline'],
    kit: 'Light crossbow, bolts, two daggers, arcane focus, explorer’s pack', gold: 0, armour: 10, shield: false, spellcasting: 'charisma' },
  { id: 'warlock', label: 'Warlock', hitDie: 8, savingThrows: ['wisdom', 'charisma'], skillCount: 2,
    skillChoices: ['arcana', 'deception', 'history', 'intimidation', 'investigation', 'nature', 'religion'],
    proficiency: 'Simple weapons, light armour', features: ['Pact Magic', 'The Fiend', 'Dark One’s Blessing'],
    kit: 'Light crossbow, bolts, two daggers, leather armour, arcane focus, scholar’s pack', gold: 0, armour: 11,
    shield: false, spellcasting: 'charisma' },
];

const revisedClasses: Partial<Record<ClassId, Partial<ClassOptions>>> = {
  barbarian: { kit: 'Greataxe, 4 handaxes, explorer’s pack', gold: 15, features: ['Rage', 'Unarmoured Defense', 'Weapon Mastery'] },
  bard: { kit: 'Leather armour, 2 daggers, lute, entertainer’s pack', gold: 19, proficiency: 'Simple weapons, light armour, three musical instruments' },
  cleric: { kit: 'Chain shirt, shield, mace, holy symbol, priest’s pack', gold: 7, armour: 13,
    proficiency: 'Simple weapons, light and medium armour, shields; Protector grants heavy armour and martial weapons', features: ['Spellcasting', 'Divine Order'] },
  druid: { kit: 'Leather armour, shield, sickle, quarterstaff, herbalism kit, explorer’s pack', gold: 9,
    proficiency: 'Simple weapons, light armour, shields, herbalism kit; Warden grants medium armour and martial weapons',
    features: ['Spellcasting', 'Druidic', 'Primal Order'] },
  monk: { kit: 'Spear, 5 daggers, explorer’s pack', gold: 11, features: ['Martial Arts (d6)', 'Unarmoured Defense'],
    proficiency: 'Simple weapons, light martial weapons, one artisan’s tool or musical instrument' },
  ranger: { kit: 'Studded leather armour, scimitar, shortsword, longbow, arrows, druidic focus, explorer’s pack', gold: 7,
    armour: 12, spellcasting: 'wisdom', features: ['Spellcasting', 'Favored Enemy · Hunter’s Mark', 'Weapon Mastery'] },
  sorcerer: { kit: 'Spear, 2 daggers, arcane focus, dungeoneer’s pack', gold: 28, proficiency: 'Simple weapons',
    features: ['Spellcasting', 'Innate Sorcery'] },
  warlock: { kit: 'Leather armour, sickle, 2 daggers, arcane focus, book, scholar’s pack', gold: 15,
    features: ['Pact Magic', 'Eldritch Invocations'] },
};

const extraOrigins: Record<DndEdition, Origin[]> = {
  '2014': [
    { id: 'dwarf', label: 'Hill Dwarf', size: 'medium', speed: 25, darkvision: 60, healthBonus: 1,
      increases: { constitution: 2, wisdom: 1 }, skillChoices: [], cantripChoices: [], grantedSkills: [], traits: ['Darkvision 60 ft.', 'Dwarven Resilience', 'Dwarven Toughness', 'Stonecunning'] },
    { id: 'halfling', label: 'Lightfoot Halfling', size: 'small', speed: 25, darkvision: 0,
      increases: { dexterity: 2, charisma: 1 }, skillChoices: [], cantripChoices: [], grantedSkills: [], traits: ['Lucky', 'Brave', 'Halfling Nimbleness', 'Naturally Stealthy'] },
    { id: 'tiefling', label: 'Tiefling', size: 'medium', speed: 30, darkvision: 60, grantedCantrip: 'thaumaturgy',
      increases: { charisma: 2, intelligence: 1 }, skillChoices: [], cantripChoices: [], grantedSkills: [], traits: ['Darkvision 60 ft.', 'Hellish Resistance', 'Infernal Legacy'] },
    { id: 'dragonborn', label: 'Dragonborn · Red', size: 'medium', speed: 30, darkvision: 0,
      increases: { strength: 2, charisma: 1 }, skillChoices: [], cantripChoices: [], grantedSkills: [], traits: ['Fire resistance', 'Breath Weapon'] },
  ],
  '2024': [
    { id: 'dwarf', label: 'Dwarf', size: 'medium', speed: 30, darkvision: 120, healthBonus: 1,
      increases: {}, skillChoices: [], cantripChoices: [], grantedSkills: [], traits: ['Darkvision 120 ft.', 'Dwarven Resilience', 'Dwarven Toughness', 'Stonecunning'] },
    { id: 'halfling', label: 'Halfling', size: 'small', speed: 30, darkvision: 0,
      increases: {}, skillChoices: [], cantripChoices: [], grantedSkills: [], traits: ['Luck', 'Brave', 'Halfling Nimbleness', 'Naturally Stealthy'] },
    { id: 'tiefling', label: 'Tiefling · Infernal (Charisma)', size: 'medium', speed: 30, darkvision: 60, grantedCantrip: 'fire-bolt',
      increases: {}, skillChoices: [], cantripChoices: [], grantedSkills: [], traits: ['Darkvision 60 ft.', 'Fire resistance', 'Otherworldly Presence · Thaumaturgy'] },
    { id: 'dragonborn', label: 'Dragonborn · Red', size: 'medium', speed: 30, darkvision: 60,
      increases: {}, skillChoices: [], cantripChoices: [], grantedSkills: [], traits: ['Darkvision 60 ft.', 'Fire resistance', 'Breath Weapon'] },
  ],
};

const extraBackgrounds: Record<DndEdition, Background[]> = {
  '2014': [],
  '2024': [
    { id: 'acolyte', label: 'Acolyte', skills: ['insight', 'religion'], abilities: ['intelligence', 'wisdom', 'charisma'],
      feat: 'Magic Initiate · Cleric', tools: 'Calligrapher’s supplies', kit: 'Calligrapher’s supplies, book, holy symbol, parchment, robe', gold: 8 },
    { id: 'sage', label: 'Sage', skills: ['arcana', 'history'], abilities: ['constitution', 'intelligence', 'wisdom'],
      feat: 'Magic Initiate · Wizard', tools: 'Calligrapher’s supplies', kit: 'Quarterstaff, calligrapher’s supplies, history book, parchment, robe', gold: 8 },
  ],
};

const classCantrips: Partial<Record<ClassId, string[]>> = {
  bard: ['light', 'mage-hand', 'minor-illusion', 'prestidigitation', 'true-strike', 'vicious-mockery'],
  cleric: ['guidance', 'light', 'resistance', 'sacred-flame', 'spare-the-dying', 'thaumaturgy'],
  druid: ['druidcraft', 'guidance', 'mending', 'produce-flame', 'resistance', 'shillelagh', 'thorn-whip'],
  sorcerer: [...wizardCantrips.map(spell => spell.id), 'true-strike'],
  warlock: ['eldritch-blast', 'mage-hand', 'minor-illusion', 'prestidigitation', 'true-strike'],
};
const classSpells: Partial<Record<ClassId, string[]>> = {
  bard: ['charm-person', 'cure-wounds', 'detect-magic', 'feather-fall', 'healing-word', 'heroism', 'sleep', 'thunderwave'],
  cleric: ['bane', 'bless', 'command', 'cure-wounds', 'detect-magic', 'guiding-bolt', 'healing-word', 'sanctuary', 'shield-of-faith'],
  druid: ['cure-wounds', 'detect-magic', 'entangle', 'faerie-fire', 'fog-cloud', 'goodberry', 'healing-word', 'longstrider', 'speak-with-animals', 'thunderwave'],
  ranger: ['cure-wounds', 'entangle', 'fog-cloud', 'goodberry', 'hunter-s-mark', 'longstrider', 'speak-with-animals'],
  sorcerer: ['burning-hands', 'charm-person', 'detect-magic', 'feather-fall', 'fog-cloud', 'mage-armor', 'magic-missile', 'shield', 'sleep', 'thunderwave'],
  warlock: ['armor-of-agathys', 'arms-of-hadar', 'charm-person', 'comprehend-languages', 'expeditious-retreat', 'hellish-rebuke', 'hex', 'protection-from-evil-and-good', 'unseen-servant'],
};
export const dndCantripAttacks = ['fire-bolt', 'ray-of-frost', 'shocking-grasp', 'eldritch-blast', 'produce-flame', 'thorn-whip'] as const;
const magicCounts: Partial<Record<ClassId, readonly [number, number]>> = {
  bard: [2, 4], cleric: [3, 4], druid: [2, 4], ranger: [0, 2], sorcerer: [4, 2], warlock: [2, 2], wizard: [3, 4], paladin: [0, 2],
};
export function dndLevelOneMagic(edition: DndEdition, classId: ClassId, version: string,
  scores?: Partial<Record<DndAbility, number>>, feature?: string) {
  const expanded = version === dndExpandedLevelOneVersion;
  const wizard = classId === 'wizard';
  const paladin = classId === 'paladin' && edition === '2024';
  const selectedClass = dndLevelOneOptions(edition, version).classes.find(entry => entry.id === classId);
  const ability = selectedClass?.spellcasting ?? null;
  if (!ability) return { cantrips: [], spells: [], alwaysPrepared: [], cantripCount: 0, preparedCount: 0, bookCount: 0, slots: 0, pactSlots: 0 };
  const [baseCantrips, basePrepared] = magicCounts[classId] ?? [0, 0];
  const extraCantrip = feature === 'thaumaturge' || feature === 'magician' ? 1 : 0;
  const alwaysPrepared = expanded ?
    classId === 'cleric' && edition === '2014' ? ['bless', 'cure-wounds'] :
    classId === 'druid' && edition === '2024' ? ['speak-with-animals'] :
    classId === 'ranger' ? ['hunters-mark'] : [] : [];
  const spellIds = classSpells[classId]?.map(id => id === 'hunter-s-mark' ? 'hunters-mark' : id) ?? [];
  if (expanded && classId === 'warlock' && edition === '2014') spellIds.push('burning-hands', 'command');
  const modifier = Math.floor(((scores?.[ability] ?? 10) - 10) / 2);
  const preparedCount = edition === '2014' && ['wizard', 'cleric', 'druid'].includes(classId)
    ? Math.max(1, Math.min(6, modifier + 1)) : basePrepared;
  return {
    cantrips: wizard ? wizardCantrips : named((classCantrips[classId] ?? []).filter(id => id !== 'true-strike' || edition === '2024')),
    spells: wizard ? wizardSpells : paladin ? paladinSpells : named(spellIds),
    alwaysPrepared, cantripCount: baseCantrips + extraCantrip, preparedCount, bookCount: wizard ? 6 : 0,
    slots: classId === 'warlock' ? 0 : 2, pactSlots: classId === 'warlock' ? 1 : 0,
  };
}

export function dndLevelOneFeatureOptions(edition: DndEdition, classId: ClassId, version: string) {
  if (edition !== '2024' || version !== dndExpandedLevelOneVersion) return [];
  if (classId === 'cleric') return named(['protector', 'thaumaturge']);
  if (classId === 'druid') return named(['warden', 'magician']);
  if (classId === 'warlock') return named(['eldritch-mind', 'armor-of-shadows']);
  return [];
}

const revisedStartingGold: Record<ClassId, number> = {
  barbarian: 75, bard: 90, cleric: 110, druid: 50, fighter: 155, monk: 50, paladin: 150, ranger: 150, rogue: 100,
  sorcerer: 50, warlock: 100, wizard: 55,
};

export function dndLevelOneEquipmentOptions(edition: DndEdition, classId: ClassId, version: string) {
  const main = dndLevelOneOptions(edition, version).classes.find(rule => rule.id === classId);
  if (!main) return [];
  const options = [{ id: 'kit', label: main.kit, gold: main.gold, armour: main.armour, shield: main.shield }];
  if (version !== dndExpandedLevelOneVersion) return options;
  if (edition === '2024') options.push({ id: 'wealth', label: `${revisedStartingGold[classId]} GP for starting equipment`,
    gold: revisedStartingGold[classId], armour: 10, shield: false });
  if (edition === '2014' && classId === 'fighter') options.push({ id: 'archer-kit', label: 'Leather armour, longbow, 20 arrows, explorer’s pack', gold: 0, armour: 11, shield: false });
  if (edition === '2014' && classId === 'ranger') options.push({ id: 'scale-kit', label: 'Scale mail, two shortswords, longbow, arrows, explorer’s pack', gold: 0, armour: 14, shield: false });
  return options;
}

export function dndLevelOneOptions(edition: DndEdition, version: string = dndLevelOneVersion) {
  const expanded = version === dndExpandedLevelOneVersion;
  return { classes: expanded ? [...classes[edition], ...addedClasses.map(rule => edition === '2024' ? { ...rule, ...revisedClasses[rule.id] } : rule)] : classes[edition],
    origins: [...origins[edition], ...(expanded ? extraOrigins[edition] : [])].map(origin => ({ ...origin, size: origin.size ?? 'medium' })),
    backgrounds: [...backgrounds[edition], ...(expanded ? extraBackgrounds[edition] : [])],
    languages, wizardCantrips, wizardSpells, paladinSpells };
}
