import type { RuleRun } from '@nri/contracts/rule-http';

export const isOfficialDnd = (packageId?: string) => packageId === 'everdoor.dnd-2014' || packageId === 'everdoor.dnd-2024';

const options: Readonly<Record<string, string>> = {
  strength: 'Сила', dexterity: 'Ловкость', constitution: 'Телосложение', intelligence: 'Интеллект', wisdom: 'Мудрость', charisma: 'Харизма',
  acrobatics: 'Акробатика', 'animal-handling': 'Уход за животными', arcana: 'Магия', athletics: 'Атлетика', deception: 'Обман', history: 'История',
  insight: 'Проницательность', intimidation: 'Запугивание', investigation: 'Анализ', medicine: 'Медицина', nature: 'Природа', perception: 'Внимательность',
  performance: 'Выступление', persuasion: 'Убеждение', religion: 'Религия', 'sleight-of-hand': 'Ловкость рук', stealth: 'Скрытность', survival: 'Выживание',
  barbarian: 'Варвар', bard: 'Бард', cleric: 'Жрец', druid: 'Друид', fighter: 'Воин', monk: 'Монах', paladin: 'Паладин', ranger: 'Следопыт',
  rogue: 'Плут', sorcerer: 'Чародей', warlock: 'Колдун', wizard: 'Волшебник',
  human: 'Человек', 'high-elf': 'Высший эльф', dwarf: 'Дварф', halfling: 'Полурослик', tiefling: 'Тифлинг', dragonborn: 'Драконорождённый · красный',
  acolyte: 'Послушник', soldier: 'Солдат', criminal: 'Преступник', sage: 'Мудрец',
  protector: 'Защитник', thaumaturge: 'Чудотворец', warden: 'Страж', magician: 'Маг', 'armor-of-shadows': 'Доспех теней', 'eldritch-mind': 'Потусторонний разум',
  common: 'Общий', dwarvish: 'Дварфский', elvish: 'Эльфийский', giant: 'Великаний', gnomish: 'Гномий', goblin: 'Гоблинский', orc: 'Орочий', draconic: 'Драконий',
  'fire-bolt': 'Огненный снаряд', 'mage-hand': 'Волшебная рука', light: 'Свет', prestidigitation: 'Фокусы', 'ray-of-frost': 'Луч холода',
  'minor-illusion': 'Малая иллюзия', 'shocking-grasp': 'Электрошок', 'true-strike': 'Верный удар', 'vicious-mockery': 'Злая насмешка',
  guidance: 'Указание', resistance: 'Сопротивление', 'sacred-flame': 'Священное пламя', 'spare-the-dying': 'Уход за умирающим', thaumaturgy: 'Чудотворство',
  druidcraft: 'Искусство друидов', mending: 'Починка', 'produce-flame': 'Сотворение пламени', shillelagh: 'Дубинка', 'thorn-whip': 'Терновый кнут',
  'eldritch-blast': 'Мистический заряд', 'burning-hands': 'Огненные ладони', 'charm-person': 'Очарование личности', 'detect-magic': 'Обнаружение магии',
  'feather-fall': 'Падение пёрышком', 'find-familiar': 'Поиск фамильяра', 'mage-armor': 'Доспехи мага', 'magic-missile': 'Волшебная стрела', shield: 'Щит',
  sleep: 'Сон', thunderwave: 'Громовая волна', bless: 'Благословение', 'cure-wounds': 'Лечение ран', 'divine-favor': 'Божественное благоволение',
  heroism: 'Героизм', 'shield-of-faith': 'Щит веры', 'protection-from-evil-and-good': 'Защита от добра и зла', bane: 'Порча', command: 'Приказ',
  'guiding-bolt': 'Направляющий снаряд', 'healing-word': 'Лечащее слово', sanctuary: 'Убежище', entangle: 'Опутывание', 'faerie-fire': 'Огонь фей',
  'fog-cloud': 'Туманное облако', goodberry: 'Чудо-ягоды', longstrider: 'Скороход', 'speak-with-animals': 'Разговор с животными', 'hunters-mark': 'Метка охотника',
  'armor-of-agathys': 'Доспех Агатиса', 'arms-of-hadar': 'Руки Хадара', 'comprehend-languages': 'Понимание языков',
  'expeditious-retreat': 'Поспешное отступление', 'hellish-rebuke': 'Адское возмездие', hex: 'Сглаз', 'unseen-servant': 'Невидимый слуга',
  'misty-step': 'Туманный шаг', 'scorching-ray': 'Палящий луч',
  'action-surge': 'Всплеск действий', 'second-wind': 'Второе дыхание', 'lay-on-hands': 'Наложение рук', 'pact-slots': 'Ячейки магии договора', rage: 'Ярость',
  'bardic-inspiration': 'Вдохновение барда', 'arcane-recovery': 'Магическое восстановление', 'innate-sorcery': 'Врождённая магия',
  'hit-dice': 'Кости хитов', 'hit-points': 'Хиты', 'temporary-hit-points': 'Временные хиты', 'spell-slots': 'Ячейки заклинаний',
  'armour-class': 'КД', 'armour-bonus': 'Бонус к КД', 'armour-base': 'Базовый КД', speed: 'Скорость', initiative: 'Инициатива',
  'main-hand': 'Основная рука', 'off-hand': 'Вторая рука', armour: 'Доспех', weapon: 'Оружие', consumable: 'Расходуемое',
  container: 'Контейнер', focus: 'Фокусировка', equipment: 'Снаряжение', tool: 'Инструмент', weight: 'Вес',
};

function from(map: Readonly<Record<string, string>>, id: string, fallback: string) {
  return Object.hasOwn(map, id) ? map[id]! : fallback;
}

export function dndOptionName(id: string, fallback: string, translated: boolean) {
  return translated ? from(options, id, fallback) : fallback;
}

export function dndFormName(label: string, translated: boolean) {
  if (!translated) return label;
  return from({ 'Foundation character': 'Лист персонажа', 'Level-one character': 'Персонаж первого уровня' }, label, label);
}

export function dndPackageName(label: string, translated: boolean) {
  return translated ? label.replace(/^(D&D (?:2014|2024)) · (Foundation|Level one expanded|Level one)$/, (_, edition: string, version: string) =>
    `${edition} · ${from({ Foundation: 'Базовые правила', 'Level one expanded': 'Расширенный первый уровень', 'Level one': 'Первый уровень', 'Fighter subclasses': 'Подклассы воина' }, version, version)}`) : label;
}

const actions: Readonly<Record<string, string>> = {
  'death-save': 'Спасбросок от смерти', 'action-surge': 'Всплеск действий', 'second-wind': 'Второе дыхание', 'short-rest': 'Короткий отдых без кости хитов', 'long-rest': 'Длительный отдых',
  'lay-on-hands': 'Наложение рук · восстановить себе 1 хит', 'cast-level-one-slot': 'Сотворить подготовленное заклинание',
  'spell-attack': 'Атака заговором', 'weapon-attack-strength': 'Атака оружием · Сила', 'weapon-attack-dexterity': 'Атака оружием · Ловкость',
  'unarmed-attack': 'Безоружный удар · урон',
  'initiative-check': 'Инициатива', 'adjust-health': 'Применить лечение или урон', 'weapon-damage-strength': 'Урон оружием · Сила',
  'weapon-damage-dexterity': 'Урон оружием · Ловкость', 'weapon-critical-strength': 'Критический урон · Сила',
  'weapon-critical-dexterity': 'Критический урон · Ловкость', 'start-rage': 'Войти в ярость', 'end-rage': 'Прекратить ярость',
  'grant-bardic-inspiration': 'Дать вдохновение барда · к6', 'martial-arts-attack': 'Безоружный удар', 'martial-arts-damage': 'Урон безоружного удара',
  'arcane-recovery': 'Магическое восстановление', 'cast-pact-spell': 'Сотворить заклинание магии договора', 'cast-cantrip': 'Сотворить заговор без атаки',
  'guiding-bolt-attack': 'Направляющий снаряд · атака заклинанием', 'dark-ones-blessing': 'Благословение Тёмного',
  'hunters-mark-free': 'Метка охотника · избранный враг', 'start-innate-sorcery': 'Активировать врождённую магию',
  'end-innate-sorcery': 'Прекратить врождённую магию', 'armour-of-shadows': 'Доспех теней · Доспехи мага', 'end-mage-armour': 'Прекратить действие доспехов мага',
};

const weapons: Readonly<Record<string, string>> = {
  Dagger: 'Кинжал', Greataxe: 'Секира', Greatsword: 'Двуручный меч', Handaxe: 'Ручной топор', Spear: 'Копьё', Mace: 'Булава', Sickle: 'Серп',
  'Light Crossbow': 'Лёгкий арбалет', Longbow: 'Длинный лук', Shortbow: 'Короткий лук', Scimitar: 'Скимитар', Flail: 'Цеп', Javelin: 'Метательное копьё',
  Dart: 'Дротик', Shortsword: 'Короткий меч', Rapier: 'Рапира', Quarterstaff: 'Боевой посох', Longsword: 'Длинный меч',
};

export function dndWeaponName(label: string, translated: boolean) {
  return translated ? from(weapons, label, label) : label;
}

const equipmentDetails: Readonly<Record<string, string>> = {
  'Heavy armour. Base Armor Class 16.': 'Тяжёлый доспех. Базовый КД 16.',
  'Light armour. Base Armor Class 11 plus Dexterity modifier.': 'Лёгкий доспех. КД 11 + модификатор Ловкости.',
  'An equipped shield increases Armor Class by 2.': 'Надетый щит увеличивает КД на 2.',
  'Martial melee. 2d6 slashing. Heavy, two-handed.': 'Воинское рукопашное оружие. 2к6 рубящего урона. Тяжёлое, двуручное.',
  'Martial melee. 1d6 piercing. Finesse, light.': 'Воинское рукопашное оружие. 1к6 колющего урона. Фехтовальное, лёгкое.',
  'Martial melee. 1d8 piercing. Finesse.': 'Воинское рукопашное оружие. 1к8 колющего урона. Фехтовальное.',
  'Simple melee. 1d6 bludgeoning, or 1d8 when wielded in two hands.': 'Простое рукопашное оружие. 1к6 дробящего урона или 1к8 при хвате двумя руками.',
  'Martial melee. 1d8 slashing, or 1d10 when wielded in two hands.': 'Воинское рукопашное оружие. 1к8 рубящего урона или 1к10 при хвате двумя руками.',
  'Simple melee. 1d4 piercing, finesse, light, thrown 20/60 ft.': 'Простое рукопашное оружие. 1к4 колющего урона. Фехтовальное, лёгкое, метательное 20/60 фт.',
  'Martial melee. 1d12 slashing, heavy, two-handed.': 'Воинское рукопашное оружие. 1к12 рубящего урона. Тяжёлое, двуручное.',
  'Simple melee. 1d6 slashing, light, thrown 20/60 ft.': 'Простое рукопашное оружие. 1к6 рубящего урона. Лёгкое, метательное 20/60 фт.',
  'Simple melee. 1d6 piercing in one hand, thrown 20/60 ft.': 'Простое рукопашное оружие. 1к6 колющего урона одной рукой. Метательное 20/60 фт.',
  'Simple melee. 1d6 bludgeoning.': 'Простое рукопашное оружие. 1к6 дробящего урона.',
  'Simple melee. 1d4 slashing, light.': 'Простое рукопашное оружие. 1к4 рубящего урона. Лёгкое.',
  'Simple ranged. 1d8 piercing, ammunition, two-handed, 80/320 ft.': 'Простое дальнобойное оружие. 1к8 колющего урона. Боеприпасы, двуручное, 80/320 фт.',
  'Martial ranged. 1d8 piercing, ammunition, heavy, two-handed, 150/600 ft.': 'Воинское дальнобойное оружие. 1к8 колющего урона. Боеприпасы, тяжёлое, двуручное, 150/600 фт.',
  'Simple ranged. 1d6 piercing, ammunition, two-handed, 80/320 ft.': 'Простое дальнобойное оружие. 1к6 колющего урона. Боеприпасы, двуручное, 80/320 фт.',
  'Martial melee. 1d6 slashing, finesse, light.': 'Воинское рукопашное оружие. 1к6 рубящего урона. Фехтовальное, лёгкое.',
  'Martial melee. 1d8 bludgeoning.': 'Воинское рукопашное оружие. 1к8 дробящего урона.',
  'Simple melee. 1d6 piercing, thrown 30/120 ft.': 'Простое рукопашное оружие. 1к6 колющего урона. Метательное 30/120 фт.',
  'Simple ranged. 1d4 piercing, finesse, thrown 20/60 ft. Weight is ¼ lb each.': 'Простое дальнобойное оружие. 1к4 колющего урона. Фехтовальное, метательное 20/60 фт. Вес одного дротика — ¼ фунта.',
  'Medium armour. Base Armor Class 13, plus Dexterity modifier up to +2.': 'Средний доспех. КД 13 + модификатор Ловкости, максимум +2.',
  'Medium armour. Base Armor Class 14, plus Dexterity modifier up to +2.': 'Средний доспех. КД 14 + модификатор Ловкости, максимум +2.',
  'Light armour. Base Armor Class 12 plus Dexterity modifier.': 'Лёгкий доспех. КД 12 + модификатор Ловкости.',
};

export function dndEquipmentText(title: string, description: string, translated: boolean) {
  if (!translated || !Object.hasOwn(equipmentDetails, description)) return { title, description };
  const armour: Readonly<Record<string, string>> = {
    'Chain Mail': 'Кольчуга', 'Leather Armour': 'Кожаный доспех', Shield: 'Щит', 'Chain Shirt': 'Кольчужная рубаха',
    'Scale Mail': 'Чешуйчатый доспех', 'Studded Leather': 'Проклёпанный кожаный доспех',
  };
  const localizedTitle = from(weapons, title, from(armour, title, title));
  return localizedTitle === title ? { title, description } : { title: localizedTitle, description: equipmentDetails[description]! };
}

const cataloguePhrases: Readonly<Record<string, string>> = {
  'simple weapons': 'простое оружие', 'simple and martial weapons': 'простое и воинское оружие', 'druid weapons': 'оружие друида',
  'shields': 'щиты', 'finesse or light martial weapons': 'фехтовальное или лёгкое воинское оружие', 'light martial weapons': 'лёгкое воинское оружие',
  'all armour and shields': 'все доспехи и щиты', 'light armour': 'лёгкие доспехи', 'medium armour': 'средние доспехи', 'heavy armour': 'тяжёлые доспехи',
  'light and medium armour': 'лёгкие и средние доспехи', 'hand crossbows': 'ручные арбалеты', longswords: 'длинные мечи', rapiers: 'рапиры',
  shortswords: 'короткие мечи', slings: 'пращи', quarterstaffs: 'боевые посохи', 'light crossbows': 'лёгкие арбалеты',
  'three musical instruments': 'три музыкальных инструмента', 'one artisan’s tool or musical instrument': 'один набор инструментов ремесленника или музыкальный инструмент',
  'life domain grants heavy armour': 'домен Жизни даёт владение тяжёлыми доспехами',
  'protector grants heavy armour and martial weapons': 'защитник владеет тяжёлыми доспехами и воинским оружием',
  'warden grants medium armour and martial weapons': 'страж владеет средними доспехами и воинским оружием',
  'no metal armour or shields': 'без металлических доспехов и щитов',
  'leather armour': 'кожаный доспех', 'studded leather armour': 'проклёпанный кожаный доспех', 'chain mail': 'кольчуга', 'chain shirt': 'кольчужная рубаха', 'scale mail': 'чешуйчатый доспех',
  shield: 'щит', 'wooden shield': 'деревянный щит', greatsword: 'двуручный меч', flail: 'цеп', handaxes: 'ручные топоры', 'handaxe': 'ручной топор',
  rapier: 'рапира', shortbow: 'короткий лук', longbow: 'длинный лук', arrows: 'стрелы', dagger: 'кинжал', daggers: 'кинжалы',
  shortsword: 'короткий меч', 'two shortswords': 'два коротких меча', longsword: 'длинный меч', quarterstaff: 'боевой посох',
  'quarterstaff arcane focus': 'посох для магической фокусировки', scimitar: 'скимитар', spear: 'копьё', dart: 'дротик', darts: 'дротики',
  javelins: 'метательные копья', greataxe: 'секира', 'light crossbow': 'лёгкий арбалет', bolts: 'болты', lute: 'лютня', mace: 'булава', sickle: 'серп',
  'arcane focus': 'магическая фокусировка', 'druidic focus': 'фокусировка друида', 'holy symbol': 'священный символ', 'component pouch': 'сумка с компонентами',
  'dungeoneer’s pack': 'набор исследователя подземелий', 'explorer’s pack': 'набор путешественника', 'burglar’s pack': 'набор взломщика',
  'scholar’s pack': 'набор учёного', 'priest’s pack': 'набор священника', 'entertainer’s pack': 'набор артиста',
  'thieves’ tools': 'воровские инструменты', 'calligrapher’s supplies': 'принадлежности каллиграфа', 'herbalism kit': 'набор травника',
  'dice set': 'игральные кости', 'healer’s kit': 'набор лекаря', 'traveller’s clothes': 'одежда путешественника', 'common clothes': 'обычная одежда',
  vestments: 'облачение', robe: 'мантия', book: 'книга', spellbook: 'книга заклинаний', 'history book': 'книга по истории', 'prayer book': 'молитвенник',
  incense: 'ладан', parchment: 'пергамент', pouch: 'кошель', pouches: 'кошели', crowbar: 'лом', quiver: 'колчан',
  'defence fighting style': 'Боевой стиль «Оборона»', 'second wind': 'Второе дыхание', 'weapon mastery': 'Владение свойствами оружия',
  'expertise': 'Компетентность', 'sneak attack (1d6)': 'Скрытая атака (1к6)', 'thieves’ cant': 'Воровской жаргон',
  spellcasting: 'Использование заклинаний', 'arcane recovery': 'Магическое восстановление', 'ritual adept': 'Знаток ритуалов',
  'lay on hands (5 hp)': 'Наложение рук (5 хитов)', 'divine sense': 'Божественное чувство', rage: 'Ярость', 'unarmoured defense': 'Защита без доспехов',
  'bardic inspiration (d6)': 'Вдохновение барда (к6)', 'life domain': 'Домен Жизни', 'disciple of life': 'Поборник жизни', 'divine order': 'Божественный орден',
  druidic: 'Друидический язык', 'primal order': 'Первобытный орден', 'martial arts (d4)': 'Боевые искусства (к4)', 'martial arts (d6)': 'Боевые искусства (к6)',
  'favored enemy': 'Избранный враг', 'favored enemy · hunter’s mark': 'Избранный враг · Метка охотника', 'natural explorer': 'Исследователь природы',
  'draconic bloodline': 'Драконья кровь', 'innate sorcery': 'Врождённая магия', 'pact magic': 'Магия договора', 'the fiend': 'Исчадие',
  'dark one’s blessing': 'Благословение Тёмного', 'eldritch invocations': 'Мистические воззвания', 'fey ancestry': 'Наследие фей', trance: 'Транс',
  'elf weapon training': 'Эльфийское владение оружием', tough: 'Крепкий', skillful: 'Умелый', resourceful: 'Находчивый', prestidigitation: 'Фокусы',
  'dwarven resilience': 'Дварфийская устойчивость', 'dwarven toughness': 'Дварфийская выносливость', stonecunning: 'Знание камня',
  lucky: 'Везучий', luck: 'Удача', brave: 'Храбрый', 'halfling nimbleness': 'Проворство полурослика', 'naturally stealthy': 'Природная скрытность',
  'hellish resistance': 'Адская устойчивость', 'infernal legacy': 'Инфернальное наследие', 'fire resistance': 'Сопротивление огню', 'breath weapon': 'Оружие дыхания',
  'otherworldly presence · thaumaturgy': 'Потустороннее присутствие · Чудотворство', 'shelter of the faithful': 'Приют для верных',
  alert: 'Бдительный', 'savage attacker': 'Дикий атакующий', 'magic initiate · cleric': 'Посвящённый в магию · Жрец',
  'magic initiate · wizard': 'Посвящённый в магию · Волшебник',
};

export function dndCatalogueText(value: string, translated: boolean) {
  if (!translated) return value;
  const darkvision = /^Darkvision (\d+) ft\.$/.exec(value);
  if (darkvision) return `Тёмное зрение ${darkvision[1]} фт.`;
  const gold = /^(\d+) GP for starting equipment$/.exec(value);
  if (gold) return `${gold[1]} зм на стартовое снаряжение`;
  return value.split(/(, |; |\. )/).map(piece => {
    if (piece === '; ') return '. ';
    const quantity = /^(\d+ )?(.*)$/.exec(piece)!;
    return (quantity[1] ?? '') + from(cataloguePhrases, quantity[2]!.toLowerCase(), quantity[2]!);
  }).join('');
}

export function dndActionName(id: string, fallback: string, translated: boolean) {
  if (!translated) return fallback;
  const action = from(actions, id, '');
  if (action) {
    const weapon = /^weapon-(attack|damage|critical)-/.test(id) && fallback.includes(' · ') ? fallback.split(' · ', 1)[0]! : '';
    const name = weapon && from(weapons, weapon, '');
    return name ? `${name} · ${action}` : action;
  }
  const die = /^spend-hit-die-d(\d+)$/.exec(id);
  if (die) return `Короткий отдых · к${die[1]}`;
  const test = /^(.*)-(check|save)$/.exec(id);
  const name = test && from(options, test[1]!, '');
  return name ? `${test?.[2] === 'save' ? 'Спасбросок' : 'Проверка'} · ${name}` : fallback;
}

const descriptions: Readonly<Record<string, string>> = {
  'Roll and show the total. The GM adjudicates its effect.': 'Бросьте кубик и покажите итог. Ведущий определит его эффект.',
  'Enter the Armor Class given by the GM. Compare the total to it, then resolve damage separately.': 'Выберите цель на карте или укажите её КД. Сравните результат с КД цели.',
  'Enter healing as a positive value or adjudicated damage as a negative value. Apply resistance, immunity or vulnerability first. Confirm the result.': 'Введите лечение со знаком плюс или итоговый урон со знаком минус. Сначала учтите применимые защиты, затем подтвердите.',
  'Roll while at zero Hit Points. The run is stored before confirmation.': 'Совершите спасбросок при нулевых хитах. Результат сохранится до подтверждения.',
  'Spend one use to heal 1d10 + Fighter level.': 'Потратьте одно применение и восстановите 1к10 + уровень воина хитов.',
  'Recover a used Second Wind if applicable. Spend a Hit Die with its separate rest action.': 'Восстановите доступные ресурсы короткого отдыха. Для траты кости хитов используйте отдельное действие.',
  'Spend the remaining Hit Die and add Constitution to determine healing. The GM adjudicates the rest.': 'Потратьте кость хитов и прибавьте модификатор Телосложения. Ведущий определяет условия отдыха.',
  'Recover level-one health, Hit Die, spell slots and supported class resources.': 'Восстановите хиты, кость хитов, ячейки и поддерживаемые ресурсы первого уровня.',
  'Spend one point from the healing pool. Healing targets other than the Paladin is adjudicated by the GM.': 'Потратьте одно очко запаса лечения. Лечение других целей разрешает ведущий.',
  'Choose a prepared spell. This spends one first-level spell slot. The GM resolves the spell’s target and effect.': 'Выберите подготовленное заклинание и потратьте ячейку первого уровня. Ведущий разрешает выбор цели и эффект.',
  'Roll initiative with the character’s current bonuses.': 'Совершите бросок инициативы с текущими бонусами героя.',
  'Use the equipped weapon’s damage dice. Apply damage after the GM confirms.': 'Бросьте кости урона оружия. Ведущий подтверждает применение урона.',
  'Double the equipped weapon’s damage dice.': 'Удвойте число костей урона используемого оружия.',
  'Spend one Rage use and start Raging. End the effect when its duration or upkeep ends.': 'Потратьте одно применение Ярости. Завершите эффект по окончании срока действия или при нарушении условий.',
  'End the active Rage.': 'Завершите действующую Ярость.',
  'Record the grant to an eligible ally. Roll and apply their die at the table when they spend it.': 'Запишите передачу вдохновения союзнику. Кубик применяется за столом, когда союзник его расходует.',
  'Roll unarmed bludgeoning damage. The GM applies the result.': 'Бросьте дробящий урон безоружного удара. Ведущий применяет результат.',
  'Recover one first-level spell slot after a short rest.': 'Восстановите одну ячейку первого уровня после короткого отдыха.',
  'Spend a Pact Magic slot. Resolve the spell at the table.': 'Потратьте ячейку Магии договора. Разрешите эффект заклинания за столом.',
  'Record the cantrip. The GM resolves saving throws and its effects.': 'Запишите сотворение заговора. Спасброски и эффекты разрешает ведущий.',
  'The GM confirms that you reduced a hostile creature to zero Hit Points.': 'Ведущий подтверждает, что герой снизил хиты врага до нуля.',
  'Spend a free use. The GM adjudicates its target, concentration and damage.': 'Потратьте бесплатное применение. Цель, концентрацию и урон определяет ведущий.',
  'Spend a use and record the active effect until its duration ends.': 'Потратьте применение и отметьте эффект до конца его срока действия.',
  'End the active bonus to spell attacks and saving throw DC.': 'Снимите действующий бонус к атакам заклинаниями и Сл спасброска.',
  'Cast Mage Armor on yourself without spending a spell slot.': 'Наложите на себя Доспехи мага без расхода ячейки.',
  'Clear the Mage Armor effect when it expires.': 'Снимите Доспехи мага по истечении их срока действия.',
};

export function dndActionDescription(fallback: string, translated: boolean) {
  return translated ? from(descriptions, fallback, fallback) : fallback;
}

export function dndConditionName(value: string, translated: boolean) {
  return translated ? from({ Raging: 'Ярость', Unconscious: 'Без сознания', 'Stable · unconscious': 'Стабилен · без сознания',
    Dead: 'Мёртв', Blinded: 'Ослеплён', Grappled: 'Схвачен', Petrified: 'Окаменел', Paralyzed: 'Парализован', Restrained: 'Опутан', Stunned: 'Ошеломлён' }, value, value) : value;
}

const outcomes: Readonly<Record<string, string>> = {
  'Roll total': 'Итог броска', Result: 'Результат', Miss: 'Промах', Hit: 'Попадание', 'Critical hit': 'Критическое попадание',
  Healing: 'Лечение', 'Damage after mitigation': 'Урон после защит', 'One success': 'Один успех', 'One failure': 'Один провал',
  'Natural 20': 'Натуральная 20', 'regain 1 HP': 'Восстановлен 1 хит', 'Natural 1': 'Натуральная 1', 'two failures': 'Два провала',
};

export function dndRunSummary(run: RuleRun, ru: boolean) {
  if (!ru || !isOfficialDnd(run.pin.packageId)) return run.summary;
  // The canonical summary remains the server's receipt. Translate known fragments on render.
  if (!run.summary.startsWith(run.label + ' · ')) return run.summary;
  const action = dndActionName(run.actionId, run.label, true);
  const remaining = run.summary.slice(run.label.length + 3).split(' · ');
  return [action, ...remaining.map(part => {
    if (part === run.label) return action;
    const optionId = part.toLowerCase().replace(/[’']/g, '').replace(/[^a-z0-9]+/g, '-');
    const numbers = part.replace(/^AC (?=\d)/, 'КД ').replace(/\bD(?=\d+=)/g, 'к');
    return from(outcomes, part, from(weapons, part, dndOptionName(optionId, numbers, true)));
  })].join(' · ');
}
