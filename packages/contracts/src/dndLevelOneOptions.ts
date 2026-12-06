import { dndAbilitySchema, dndSkillSchema, type DndAbility, type DndEdition } from '@nri/contracts/dnd';

type Skill = typeof dndSkillSchema.options[number];
export const dndLevelOneClasses = ['fighter', 'rogue', 'wizard', 'paladin'] as const;
export const dndLevelOneOrigins = ['human', 'high-elf'] as const;
export const dndLevelOneBackgrounds = ['acolyte', 'criminal', 'soldier'] as const;
type ClassId = typeof dndLevelOneClasses[number];
type OriginId = typeof dndLevelOneOrigins[number];
type BackgroundId = typeof dndLevelOneBackgrounds[number];

type ClassOptions = {
  id: ClassId;
  label: string;
  hitDie: 6 | 8 | 10;
  savingThrows: DndAbility[];
  skillCount: number;
  skillChoices: Skill[];
  kit: string;
  features: string[];
  proficiency: string;
  spellcasting: 'intelligence' | 'charisma' | null;
  gold: number;
  armour: 10 | 11 | 16;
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
} satisfies Record<ClassId, ClassOptions>;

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

export function dndLevelOneOptions(edition: DndEdition) {
  return { classes: classes[edition], origins: origins[edition], backgrounds: backgrounds[edition],
    languages, wizardCantrips, wizardSpells, paladinSpells };
}
