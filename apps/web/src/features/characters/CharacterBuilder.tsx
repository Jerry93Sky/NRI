import { useMemo, useRef, useState } from 'react';
import {
  characterAbilityRollTotals, characterDraftResponses, characterPersistenceResponses, readDndDraftCreation,
  type CharacterDraft, type CharacterDraftContent,
} from '@nri/contracts/character-persistence';
import { dndAbilities, dndAbilitySchema, dndExpandedLevelOneVersion, dndLevelOneVersion, dndSkills, dndStandardArray, type DndAbility } from '@nri/contracts/dnd';
import {
  dndLevelOneEquipmentOptions, dndLevelOneFeatureOptions, dndLevelOneLanguages, dndLevelOneMagic,
  dndLevelOneOptions, dndLevelOneScores, resolveDndLevelOne, type DndLevelOneCreation,
} from '@nri/contracts/dnd-level-one';
import { api } from '../../services/api';
import { CharacterImageEditor } from './CharacterImageEditor';
import { characterMessage, english, russian } from './characterCopy';

export const characterDraftPath = '/api/character-creation-drafts';
const abilityIds = dndAbilitySchema.options;
const initialContent: CharacterDraftContent = {
  name: '', edition: null, step: 0,
  packageVersion: dndExpandedLevelOneVersion,
  choices: { method: 'standard-array', ...Object.fromEntries(abilityIds.map((id, i) => [id, dndStandardArray[i]!])) },
  profile: { biography: '', portrait: null, tokenImage: null, columns: 1 },
};
const labels: Record<string, string> = {
  strength: 'Сила', dexterity: 'Ловкость', constitution: 'Телосложение', intelligence: 'Интеллект', wisdom: 'Мудрость', charisma: 'Харизма',
  fighter: 'Воин', rogue: 'Плут', wizard: 'Волшебник', paladin: 'Паладин', human: 'Человек', 'high-elf': 'Высший эльф',
  barbarian: 'Варвар', bard: 'Бард', cleric: 'Жрец', druid: 'Друид', monk: 'Монах', ranger: 'Следопыт', sorcerer: 'Чародей', warlock: 'Колдун',
  dwarf: 'Дварф', tiefling: 'Тифлинг', dragonborn: 'Драконорождённый · красный', sage: 'Мудрец',
  protector: 'Защитник', thaumaturge: 'Чудотворец', warden: 'Страж', magician: 'Маг',
  'armor-of-shadows': 'Доспех теней', 'eldritch-mind': 'Потусторонний разум',
  acolyte: 'Послушник', soldier: 'Солдат', criminal: 'Преступник', acrobatics: 'Акробатика', 'animal-handling': 'Уход за животными',
  arcana: 'Магия', athletics: 'Атлетика', deception: 'Обман', history: 'История', insight: 'Проницательность', intimidation: 'Запугивание',
  investigation: 'Анализ', medicine: 'Медицина', nature: 'Природа', perception: 'Внимательность', performance: 'Выступление',
  persuasion: 'Убеждение', religion: 'Религия', 'sleight-of-hand': 'Ловкость рук', stealth: 'Скрытность', survival: 'Выживание',
  common: 'Общий', dwarvish: 'Дварфский', elvish: 'Эльфийский', giant: 'Великаний', gnomish: 'Гномий', goblin: 'Гоблинский',
  halfling: 'Язык полуросликов', orc: 'Орочий', draconic: 'Драконий', 'fire-bolt': 'Огненный снаряд', 'mage-hand': 'Волшебная рука',
  light: 'Свет', prestidigitation: 'Фокусы', 'ray-of-frost': 'Луч холода', 'minor-illusion': 'Малая иллюзия', 'shocking-grasp': 'Электрошок',
  'burning-hands': 'Огненные ладони', 'charm-person': 'Очарование личности', 'detect-magic': 'Обнаружение магии',
  'feather-fall': 'Падение пёрышком', 'find-familiar': 'Поиск фамильяра', 'mage-armor': 'Доспехи мага', 'magic-missile': 'Волшебная стрела',
  shield: 'Щит', sleep: 'Сон', thunderwave: 'Громовая волна', bless: 'Благословение', 'cure-wounds': 'Лечение ран',
  'divine-favor': 'Божественное благоволение', heroism: 'Героизм', 'shield-of-faith': 'Щит веры',
  'protection-from-evil-and-good': 'Защита от добра и зла',
  ['hunters-mark']: 'Метка охотника', 'eldritch-blast': 'Мистический заряд', 'vicious-mockery': 'Злая насмешка',
  'guiding-bolt': 'Направляющий снаряд', 'healing-word': 'Лечащее слово', 'sacred-flame': 'Священное пламя',
};
type Option = { id: string; label: string };
type Choice = CharacterDraftContent['choices'][string];
type Intent = { endpoint: string; method: 'POST' | 'PATCH'; body: unknown; finish: boolean };
type Stage = 'edition' | 'name' | 'portrait' | 'class' | 'origin' | 'background' | 'abilities' | 'skills' | 'proficiency' | 'features' | 'spells' | 'gear' | 'biography' | 'review';

const stages: Record<Stage, [string, string]> = {
  edition: ['Редакция', 'Edition'], name: ['Имя', 'Name'], portrait: ['Портрет', 'Portrait'], class: ['Класс', 'Class'],
  origin: ['Происхождение', 'Origin'], background: ['Предыстория', 'Background'], abilities: ['Характеристики', 'Ability scores'],
  skills: ['Навыки', 'Skills'], proficiency: ['Владения', 'Proficiencies'], features: ['Особенности', 'Features'], spells: ['Заклинания', 'Spells'],
  gear: ['Снаряжение', 'Equipment'], biography: ['Биография', 'Biography'], review: ['Проверка', 'Review'],
};

export function CharacterBuilder({ draft, ru, onFinished, onClose }: {
  draft?: CharacterDraft | undefined; ru: boolean; onFinished: (id: string) => void; onClose: () => void;
}) {
  const [content, setContent] = useState(draft?.content ?? initialContent);
  const [stored, setStored] = useState(draft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState<Intent | null>(null);
  const writing = useRef(false);
  const t = (r: string, e: string) => ru ? r : e;
  const text = (option: Option) => ru ? labels[option.id] ?? option.label : option.label;
  const stepText = (step: Stage) => stages[step][ru ? 0 : 1];
  const { step, choices, edition } = content;
  const order: Stage[] = ['edition', 'name', 'portrait', ...(edition === '2014' ? ['origin', 'class'] as const : ['class', 'origin'] as const),
    'background', 'abilities', 'skills', 'proficiency', 'features', 'spells', 'gear', 'biography', 'review'];
  const active = order[step]!;
  const valid = useMemo(() => readDndDraftCreation(content), [content]);
  const complete = useMemo(() => valid.success ? resolveDndLevelOne(valid.data).values : null, [valid]);
  const packageVersion = content.packageVersion ?? dndLevelOneVersion;
  const catalog = dndLevelOneOptions(edition ?? '2024', packageVersion);
  const configClass = catalog.classes.find(option => option.id === choices.classId);
  const origin = catalog.origins.find(option => option.id === choices.originId);
  const background = catalog.backgrounds.find(option => option.id === choices.backgroundId);
  const dirty = JSON.stringify(content) !== JSON.stringify(stored?.content ?? initialContent);
  const locked = busy || Boolean(pending);
  const list = (key: string) => Array.isArray(choices[key]) ? choices[key] as string[] : [];
  const choose = (key: string, value: Choice | undefined) => setContent(current => {
    const choices = { ...current.choices };
    if (value === undefined) delete choices[key];
    else choices[key] = value;
    return { ...current, choices };
  });
  const allSkills = (ids: (keyof typeof dndSkills)[]) => ids.map(id => ({ id, label: dndSkills[id].label }));
  const fixedSkills = [...background?.skills ?? [], ...origin?.grantedSkills ?? []];
  const skillChoices = configClass?.skillChoices.filter(id => id !== choices.speciesSkill && !fixedSkills.includes(id)) ?? [];
  const expertiseChoices = allSkills([...new Set([...fixedSkills, ...list('classSkills'), choices.speciesSkill]
    .filter((id): id is keyof typeof dndSkills => typeof id === 'string' && Object.hasOwn(dndSkills, id)))]);
  const rolledMethod = choices.method === 'rolled';
  const packet = stored?.abilityRoll;
  const totals = packet ? characterAbilityRollTotals(packet) : [];
  const scoreParts = Object.fromEntries(abilityIds.map(id => [id, Number(choices[rolledMethod ? 'rolled-' + id : id])])) as Record<DndAbility, number>;
  const sortedScores = Object.values(scoreParts).sort((a, b) => a - b);
  const matchingRoll = !rolledMethod || Boolean(packet && [...totals].sort((a, b) => a - b)
    .every((total, index) => total === sortedScores[index]));
  const increases = Object.fromEntries(abilityIds.map(id => [id, edition === '2014' ? origin?.increases[id] ?? 0 : Number(choices['increase-' + id] ?? 0)]));
  let finalScores: Record<DndAbility, number> | null = null;
  if (origin && background && edition) {
    try { finalScores = dndLevelOneScores({ edition, packageVersion, originId: origin.id, backgroundId: background.id,
      abilityAllocation: { method: choices.method as DndLevelOneCreation['abilityAllocation']['method'], scores: scoreParts },
      ...(edition === '2024' && { abilityIncreases: increases }),
    }); } catch { /* Wait for a complete legal allocation before previewing it. */ }
  }
  const magic = configClass && edition ? dndLevelOneMagic(edition, configClass.id, packageVersion, finalScores ?? undefined,
    typeof choices.classFeature === 'string' ? choices.classFeature : undefined) : undefined;
  const features = configClass && edition ? dndLevelOneFeatureOptions(edition, configClass.id, packageVersion) : [];
  const equipment = configClass && edition ? dndLevelOneEquipmentOptions(edition, configClass.id, packageVersion) : [];
  const languages = dndLevelOneLanguages(edition ?? '2024', configClass?.id, origin?.id, packageVersion);

  function simple(key: string, label: string, options: readonly Option[], fallback = '') {
    const selected = typeof choices[key] === 'string' ? choices[key] : fallback;
    return <label>{label}<select value={selected} onChange={event => choose(key, event.currentTarget.value || undefined)}>
      <option value="">{t('Выберите', 'Choose')}</option>
      {selected && !options.some(o => o.id === selected) && <option value={selected}>{t('Прежний выбор недоступен', 'Previous choice unavailable')}</option>}
      {options.map(option => <option value={option.id} key={option.id}>{text(option)}</option>)}
    </select></label>;
  }

  function multiple(key: string, label: string, options: readonly Option[], count: number) {
    const selected = list(key);
    const unavailable = selected.filter(id => !options.some(option => option.id === id));
    return <fieldset className="character-builder-choices"><legend>{label} · {selected.length}/{count}</legend>
      {unavailable.length > 0 && <p role="status">{t('Выборы, требующие пересмотра', 'Selections to revisit')} · {unavailable.map(id => labels[id] ?? id).join(', ')}</p>}
      {options.map(option => <label key={option.id}><input type="checkbox" checked={selected.includes(option.id)}
        onChange={event => choose(key, event.currentTarget.checked ? [...selected, option.id] : selected.filter(id => id !== option.id))} />{text(option)}</label>)}
      {unavailable.length > 0 && <button type="button" className="quiet-button"
        onClick={() => choose(key, selected.filter(id => !unavailable.includes(id)))}>{t('Снять недоступные выборы', 'Clear unavailable selections')}</button>}
    </fieldset>;
  }

  function methodChange(method: string) {
    choose('method', method);
    if (method === 'standard-array') setContent(current => ({ ...current, choices: { ...current.choices,
      ...Object.fromEntries(abilityIds.map((id, i) => [id, dndStandardArray[i]!])) } }));
    if (method === 'point-buy') setContent(current => ({ ...current, choices: { ...current.choices,
      ...Object.fromEntries(abilityIds.map(id => [id, 8])) } }));
  }

  async function send(intent: Intent) {
    try {
      const result = await api(intent.endpoint, { method: intent.method, body: JSON.stringify(intent.body), recoverable: true });
      setPending(null);
      if (intent.finish) {
        onFinished(characterPersistenceResponses.template.parse(result).template.id);
        return;
      }
      const saved = characterDraftResponses.draft.parse(result);
      setStored(saved);
      setContent(saved.content);
      return saved;
    } catch (reason) {
      setError((reason as Error).message);
      if ((reason as Error).message === 'OUTCOME_UNKNOWN') setPending(intent);
    }
  }

  async function save(finish: boolean, retry = pending, roll = false) {
    if (writing.current) return;
    writing.current = true;
    setBusy(true); setError(''); setConfirmed(false);
    const intent = retry ?? (stored ? { endpoint: characterDraftPath + '/' + stored.id, method: 'PATCH' as const,
      body: { expectedRevision: stored.revision, content }, finish: false }
      : { endpoint: characterDraftPath, method: 'POST' as const, body: content, finish: false });
    try {
      const result = roll && !dirty && stored ? stored : await send(intent);
      if (!result) return;
      if (roll) await send({ endpoint: `${characterDraftPath}/${result.id}/ability-roll`, method: 'POST',
        body: { expectedRevision: result.revision }, finish: false });
      else if (finish) await send({ endpoint: `${characterDraftPath}/${result.id}/finish`, method: 'POST',
        body: { expectedRevision: result.revision }, finish: true });
      else setConfirmed(true);
    } finally { writing.current = false; setBusy(false); }
  }

  const pointCost = abilityIds.reduce((sum, id) => sum + ([0, 1, 2, 3, 4, 5, 7, 9][scoreParts[id] - 8] ?? 0), 0);
  const nowKnown = magic?.spells.filter(option => !magic.alwaysPrepared.includes(option.id) && (!magic.bookCount || list('spellbook').includes(option.id))) ?? [];
  const spellSection = (Boolean(magic?.cantripCount || magic?.preparedCount || origin?.cantripChoices.length) || list('cantrips').length + list('spellbook').length + list('preparedSpells').length > 0);
  const reviewLabels: Record<string, Stage> = {
    classId: 'class', originId: 'origin', backgroundId: 'background', abilityAllocation: 'abilities', abilityIncreases: 'abilities',
    classSkills: 'skills', expertise: 'skills', speciesSkill: 'skills', cantrips: 'spells', spellbook: 'spells',
    speciesCantrip: 'spells', preparedSpells: 'spells', languages: 'proficiency', edition: 'edition', classFeature: 'features', equipment: 'gear',
  };
  return <section className="character-builder" data-workspace-dirty={dirty} aria-label={t('Создание персонажа D&D', 'D&D character builder')}>
    <div className="character-builder-heading"><div><h2>{t('Создание персонажа D&D', 'Create a D&D character')}</h2><p>{t('Уровень 1', 'Level 1')}{edition ? ` · D&D ${edition}` : ''}</p></div>
      <button type="button" className="quiet-button" disabled={locked} onClick={() => {
        if (!dirty || window.confirm(t('Закрыть мастер и сбросить изменения после последнего сохранения?', 'Close the builder and discard changes since the last save?'))) onClose();
      }}>{t('К коллекции', 'Back to collection')}</button></div>
    <nav className="character-builder-steps" aria-label={t('Шаги создания', 'Character creation steps')}>
      {order.map((stage, index) => <button key={stage} type="button" disabled={locked} aria-current={index === step ? 'step' : undefined}
        onClick={() => setContent(current => ({ ...current, step: index }))}>{stepText(stage)}</button>)}
    </nav>
    <div className="character-builder-work">
      <fieldset disabled={locked} className="character-builder-step"><legend>{stepText(active)}</legend>
      {active === 'edition' && <><div className="character-builder-editions">{(['2014', '2024'] as const).map(value =>
        <button type="button" key={value} aria-pressed={edition === value} onClick={() => setContent(current => ({ ...current, edition: value }))}>D&D {value}</button>)}</div>
        <label>{t('Версия пакета кампании', 'Campaign rules package')}<select value={packageVersion} disabled={Boolean(stored)}
          onChange={event => {
            const version = event.currentTarget.value === dndExpandedLevelOneVersion ? dndExpandedLevelOneVersion : dndLevelOneVersion;
            setContent(current => ({ ...current, packageVersion: version }));
          }}>
          <option value={dndExpandedLevelOneVersion}>{t('Первый уровень · расширенный набор 0.3.0', 'Level one · expanded 0.3.0')}</option>
          <option value={dndLevelOneVersion}>{t('Первый уровень · совместимость 0.2.0', 'Level one · legacy 0.2.0')}</option>
        </select></label>
      </>}
      {active === 'name' && <label>{t('Имя персонажа', 'Character name')}<input maxLength={80} value={content.name}
        onChange={event => { const name = event.currentTarget.value; setContent(current => ({ ...current, name })); }} /></label>}
      {active === 'portrait' && <CharacterImageEditor portrait={content.profile.portrait} tokenImage={content.profile.tokenImage} ru={ru} disabled={locked}
        onChange={images => setContent(current => ({ ...current, profile: { ...current.profile, ...images } }))} />}
      {active === 'class' && <>{simple('classId', t('Класс', 'Class'), catalog.classes)}
        {configClass && <p>{t('Кость хитов', 'Hit die')} · d{configClass.hitDie}</p>}</>}
      {active === 'origin' && <>{simple('originId', t('Происхождение', 'Origin'), catalog.origins)}
        {origin && <p>{t('Скорость', 'Speed')} · {origin.speed} {t('фт.', 'ft')}</p>}</>}
      {active === 'background' && <>{simple('backgroundId', t('Предыстория', 'Background'), catalog.backgrounds)}
        {background && <p>{allSkills(background.skills).map(text).join(' · ')}</p>}</>}
      {active === 'abilities' && <>
        <label>{t('Метод распределения', 'Allocation method')}<select value={String(choices.method)} onChange={event => methodChange(event.currentTarget.value)}>
          <option value="standard-array">{t('Стандартный массив', 'Standard array')}</option><option value="point-buy">{t('Покупка очков', 'Point buy')}</option>
          <option value="rolled">{t('Серверные броски 4к6', 'Server rolls 4d6')}</option>
          <option value="manual">{t('Ручной ввод по согласованию с ведущим', 'Manual entry agreed with the GM')}</option>
        </select></label>
        {choices.method === 'point-buy' && <p>{t('Потрачено очков', 'Points spent')} · {pointCost} / 27</p>}
        {rolledMethod && (packet ? <><p>{t('Назначьте каждый из шести результатов одной характеристике.', 'Assign each of the six results to one ability.')}</p>
          <ul className="character-builder-rolls" aria-label={t('Сохранённые броски характеристик', 'Saved ability rolls')}>{packet.map((group, index) =>
            <li key={index}>{group.map((die, dieIndex) => dieIndex === group.indexOf(Math.min(...group))
              ? <del key={dieIndex}>{die}</del> : <span key={dieIndex}>{die}</span>)}<strong>{totals[index]}</strong></li>)}</ul></>
          : <div><p>{t('Сервер один раз бросает шесть наборов по четыре кости, сохраняет все броски и складывает три старшие кости каждого набора.',
            'The server rolls six sets of four dice once, saves all the dice and adds the highest three in each set.')}</p>
            <button type="button" className="button secondary" disabled={!edition || locked} onClick={() => void save(false, null, true)}>
              {t('Бросить характеристики', 'Roll ability scores')}</button></div>)}
        <div className="character-builder-abilities">{abilityIds.map(id => <div key={id}>
          <label>{text({ id, label: dndAbilities[id] })}{choices.method === 'standard-array'
            ? <select value={scoreParts[id]} onChange={event => choose(id, Number(event.currentTarget.value))}>
              {dndStandardArray.map(score => <option key={score} value={score}>{score}</option>)}</select>
            : rolledMethod ? <select disabled={!packet} value={Number.isFinite(scoreParts[id]) ? scoreParts[id] : ''}
              onChange={event => choose('rolled-' + id, event.currentTarget.value ? Number(event.currentTarget.value) : undefined)}>
              <option value="">{t('Выберите результат', 'Choose a result')}</option>
              {[...new Set(totals)].sort((a, b) => b - a).map(total => {
                const available = totals.filter(value => value === total).length;
                const usedByOthers = abilityIds.filter(other => other !== id && scoreParts[other] === total).length;
                return <option key={total} value={total} disabled={scoreParts[id] !== total && usedByOthers >= available}>{total}</option>;
              })}
            </select> : <input type="number" min={choices.method === 'point-buy' ? 8 : 1} max={choices.method === 'point-buy' ? 15 : 20}
              value={scoreParts[id]} onChange={event => choose(id, Number(event.currentTarget.value) || 0)} />}</label>
          {edition === '2024' && background?.abilities.includes(id) && <label>{t('Повышение', 'Increase')}
            <select value={increases[id] ?? 0} onChange={event => choose('increase-' + id, Number(event.currentTarget.value))}>
              {[0, 1, 2].map(value => <option key={value} value={value}>+{value}</option>)}</select></label>}
          {finalScores && <output aria-label={t('Итог', 'Total')}>{scoreParts[id]} + {increases[id] ?? 0} = {finalScores[id]}</output>}
        </div>)}</div>
        {edition === '2024' && <p>{t('Распределите +2 и +1 или три +1 по характеристикам предыстории.', 'Assign +2 and +1 or three +1 increases to background abilities.')}</p>}
      </>}
      {active === 'skills' && <>
        {fixedSkills.length > 0 && <p>{t('Получены автоматически', 'Granted automatically')} · {allSkills(fixedSkills).map(text).join(', ')}</p>}
        {origin?.skillChoices.length ? simple('speciesSkill', t('Навык происхождения', 'Origin skill'), allSkills(origin.skillChoices.filter(id => !fixedSkills.includes(id)))) : choices.speciesSkill &&
          <button type="button" className="quiet-button" onClick={() => choose('speciesSkill', undefined)}>{t('Снять прежний навык происхождения', 'Clear previous origin skill')}</button>}
        {multiple('classSkills', t('Навыки класса', 'Class skills'), allSkills(skillChoices), configClass?.skillCount ?? 0)}
        {(choices.classId === 'rogue' || list('expertise').length > 0) && multiple('expertise', t('Компетентность', 'Expertise'), choices.classId === 'rogue' ? expertiseChoices : [], choices.classId === 'rogue' ? 2 : 0)}
      </>}
      {active === 'proficiency' && <>
        {configClass && <p>{configClass.proficiency}</p>}
        {background?.tools && <p>{background.tools}</p>}
        <p>{t('Языки можно выбрать. При пустом выборе применятся языки по умолчанию.', 'Choose additional languages or use the suggested defaults.')}</p>
        {multiple('languages', t('Дополнительные языки', 'Additional languages'), languages.choices, languages.count)}
      </>}
      {active === 'features' && <>
        {(features.length > 0 || choices.classFeature) && simple('classFeature', t('Особенность класса', 'Class feature'), features)}
        <ul>{[...configClass?.features ?? [], ...origin?.traits ?? [], ...(background?.feat ? [background.feat] : [])].map(feature =>
          <li key={feature}>{feature}</li>)}</ul>
      </>}
      {active === 'spells' && <>
        {origin?.cantripChoices.length ? simple('speciesCantrip', t('Заговор происхождения', 'Origin cantrip'), origin.cantripChoices) : choices.speciesCantrip &&
          <button type="button" className="quiet-button" onClick={() => choose('speciesCantrip', undefined)}>{t('Снять прежний заговор происхождения', 'Clear previous origin cantrip')}</button>}
        {Boolean(magic?.cantripCount || list('cantrips').length) && multiple('cantrips', t('Классовые заговоры', 'Class cantrips'), magic?.cantrips ?? [], magic?.cantripCount ?? 0)}
        {Boolean(magic?.bookCount || list('spellbook').length) && multiple('spellbook', t('Книга заклинаний', 'Spellbook'), magic?.bookCount ? magic.spells : [], magic?.bookCount ?? 0)}
        {Boolean(magic?.preparedCount || list('preparedSpells').length) && multiple('preparedSpells', t('Подготовленные заклинания', 'Prepared spells'), nowKnown, magic?.preparedCount ?? 0)}
        {!!magic?.alwaysPrepared.length && <p>{t('Всегда подготовлены', 'Always prepared')} · {magic.spells.filter(spell => magic.alwaysPrepared.includes(spell.id)).map(text).join(', ')}</p>}
        {!spellSection && <p>{t('Классовые заклинания на этом уровне отсутствуют.', 'This character has no class spells at level one.')}</p>}
      </>}
      {active === 'gear' && <>
        {equipment.length > 1 ? simple('equipment', t('Набор класса', 'Class kit'), equipment, 'kit')
          : configClass && <p><strong>{t('Набор класса', 'Class kit')}</strong> · {configClass.kit}</p>}
        {complete && <p>{t('Золото при создании', 'Starting gold')} · {complete.gold} {t('зм', 'GP')}</p>}
        {background && <p><strong>{t('Набор предыстории', 'Background kit')}</strong> · {background.kit}</p>}
        <p>{t('Основное оружие, доспех и щит появляются в инвентаре, когда ведущий одобряет подходящую заявку. Остальной набор можно выдать через инвентарь кампании.',
          'The primary weapon, armour and shield appear in inventory when the GM approves an applicable character. The remaining kit can be issued through campaign inventory.')}</p>
      </>}
      {active === 'biography' && <label>{t('Биография', 'Biography')}<textarea rows={7} maxLength={8000} value={content.profile.biography}
        onChange={event => { const biography = event.currentTarget.value; setContent(current => ({ ...current, profile: { ...current.profile, biography } })); }} /></label>}
      {active === 'review' && <>
        <div className="character-builder-review-card">
          {content.profile.portrait && <img src={content.profile.portrait} alt="" />}
          <div><h3>{content.name.trim() || t('Имя ещё не выбрано', 'Choose a name')}</h3>
            <p>{[configClass, origin, background].flatMap(option => option ? [text(option)] : []).join(' · ')}</p>
            {complete && <p>{t('Стартовое здоровье', 'Starting health')} · <strong>{complete['hit-points']}</strong></p>}
          </div>
        </div>
        {finalScores && <ul className="character-builder-summary">{abilityIds.map(id => <li key={id}>{text({ id, label: dndAbilities[id] })} <strong>{finalScores![id]}</strong></li>)}</ul>}
        {complete && list('preparedSpells').length > 0 && <p>{t('Подготовленные заклинания', 'Prepared spells')} · {list('preparedSpells').map(id => {
          const option = magic?.spells.find(spell => spell.id === id);
          return option ? text(option) : id;
        }).join(', ')}</p>}
        {!valid.success && <ul className="character-builder-errors">{valid.error.issues.map((issue, i) => {
          const step = reviewLabels[String(issue.path[0])] ?? 'review';
          return <li key={i}><button type="button" className="quiet-button" onClick={() => setContent(current => ({ ...current, step: order.indexOf(step) }))}>
            {t('Проверьте', 'Check')} · {stepText(step)}</button>{!ru && ` · ${issue.message}`}</li>;
        })}</ul>}
        {!matchingRoll && <p>{t('Распределите сохранённые результаты бросков по характеристикам.', 'Assign the saved rolls to the ability scores.')}</p>}
      </>}
      </fieldset>
      <footer className="character-builder-footer">
        {error && <p className="form-error" role="alert">{characterMessage(error, ru ? russian : english)}</p>}
        {confirmed && !dirty && <p role="status">{t('Черновик сохранён', 'Draft saved')}</p>}
        <div className="character-studio-actions">
          {step > 0 && <button type="button" className="button secondary" disabled={locked} onClick={() => setContent(current => ({ ...current, step: step - 1 }))}>{t('Назад', 'Previous')}</button>}
          {step < 13 && <button type="button" className="button primary" disabled={locked || (!edition && step === 0)}
            onClick={() => setContent(current => ({ ...current, step: step + 1 }))}>{t('Далее', 'Next')}</button>}
          <button type="button" className="button secondary" disabled={busy} onClick={() => void save(false)}>{pending ? t('Повторить запрос', 'Retry request') : t('Сохранить черновик', 'Save draft')}</button>
          {active === 'review' && <button type="button" className="button primary" disabled={locked || !valid.success || !matchingRoll || !content.name.trim()}
            onClick={() => void save(true)}>{t('Завершить создание', 'Finish character')}</button>}
        </div>
      </footer>
    </div>
  </section>;
}
