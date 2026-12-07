import { useEffect, useState, type ReactNode } from 'react';
import { dndLevelOneMagic, dndLevelOneOptions, readDndLevelOneProfile } from '@nri/contracts/dnd-level-one';
import { dndAbilities, dndAbilitySchema, dndSkills } from '@nri/contracts/dnd';
import type { CharacterState } from '@nri/contracts/characters';
import { InstrumentIcon } from '../experience/InstrumentIcon';
import { dndOptionName } from './dndPresentationCopy';

const modes = ['classic', 'portrait', 'hybrid'] as const;
export type SheetMode = typeof modes[number];
const defaultMode: SheetMode = 'hybrid';
const modeEvent = 'everdoor-sheet-layout';

export function useSheetMode(viewerId?: string) {
  const key = viewerId ? 'everdoor.character-sheet.' + viewerId : '';
  const read = () => {
    try { return modes.find(mode => key && localStorage.getItem(key) === mode) ?? defaultMode; }
    catch { return defaultMode; }
  };
  const [mode, setMode] = useState(read);
  useEffect(() => {
    if (!key) return;
    const update = () => setMode(read());
    update();
    window.addEventListener(modeEvent, update);
    window.addEventListener('storage', update);
    return () => { window.removeEventListener(modeEvent, update); window.removeEventListener('storage', update); };
  }, [key]);
  return { mode, select(mode: SheetMode) {
    setMode(mode);
    if (key) {
      try { localStorage.setItem(key, mode); window.dispatchEvent(new Event(modeEvent)); }
      catch { /* Preferences may be unavailable in private browsing. */ }
    }
  } };
}

export function SheetModePicker({ mode, select, ru }: { mode: SheetMode; select: (mode: SheetMode) => void; ru: boolean }) {
  const labels = ru ? ['A · Классический', 'B · RPG-панель', 'C · Гибридный'] : ['A · Classic', 'B · RPG panel', 'C · Hybrid'];
  return <div className="sheet-mode-picker" role="group" aria-label={ru ? 'Вид листа' : 'Sheet layout'}>
    {modes.map((value, i) => <button key={value} type="button" aria-pressed={mode === value} onClick={() => select(value)}>{labels[i]}</button>)}
  </div>;
}

const classPools = [
  ['second-wind', 'Second Wind', 'Второе дыхание'], ['lay-on-hands', 'Lay on Hands', 'Наложение рук'],
  ['pact-slots', 'Pact Magic', 'Магия договора'], ['rage', 'Rage', 'Ярость'],
  ['bardic-inspiration', 'Bardic Inspiration', 'Вдохновение барда'], ['arcane-recovery', 'Arcane Recovery', 'Магическое восстановление'],
  ['hunters-mark', 'Hunter’s Mark', 'Метка охотника'], ['innate-sorcery', 'Innate Sorcery', 'Врождённая магия'],
] as const;

export function DndSheetResources({ values, ru }: { values: CharacterState['values']; ru: boolean }) {
  const rows: { id: string; label: string; value: string }[] = classPools.flatMap(([id, en, label]) => {
    const current = values[id], maximum = values[id + '-max'];
    return typeof current === 'number' && typeof maximum === 'number' && maximum > 0 ?
      [{ id, label: ru ? label : en, value: `${current} / ${maximum}` }] : [];
  });
  const dice = values['hit-dice'], die = values['hit-die'];
  const maximumDice = values.level;
  if (typeof dice === 'number' && typeof die === 'number') rows.unshift({ id: 'hit-dice', label: ru ? 'Кости хитов' : 'Hit Dice',
    value: `${dice} / ${typeof maximumDice === 'number' && maximumDice > 0 ? maximumDice : 1}${ru ? 'к' : 'd'}${die}` });
  const temporary = values['temporary-hit-points'];
  if (typeof temporary === 'number' && temporary > 0) rows.unshift({ id: 'temporary-hit-points', label: ru ? 'Временные хиты' : 'Temporary HP', value: String(temporary) });
  if (rows.length === 0) return null;
  return <section className="dnd-player-resources"><h4>{ru ? 'Ресурсы' : 'Resources'}</h4>
    <dl>{rows.map(row => <div key={row.id}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}</dl>
  </section>;
}

export function DndSheetMagic({ values, packageId, packageVersion, ru, summary, onOpen }: {
  values: CharacterState['values']; packageId: string; packageVersion: string; ru: boolean; summary?: boolean;
  onOpen?: (() => void) | undefined;
}) {
  const edition = packageId === 'everdoor.dnd-2014' ? '2014' : '2024';
  const profile = readDndLevelOneProfile(values);
  if (!profile) return null;
  const known = [...new Set([...profile.cantrips, ...(profile.racialCantrip ? [profile.racialCantrip] : []),
    ...profile.preparedSpells, ...profile.spellbook])];
  if (!known.length) return null;

  const catalog = dndLevelOneMagic(edition, profile.classId, packageVersion);
  const names = new Map([...catalog.cantrips, ...catalog.spells].map(spell => [spell.id, spell.label]));
  const name = (id: string) => dndOptionName(id, names.get(id) ?? id.split('-').map(word => word.charAt(0).toUpperCase() + word.slice(1)).join(' '), ru);
  const slots = values['spell-slots'];
  const maximum = values['spell-slots-max'];
  const pact = values['pact-slots'];
  const pactMaximum = values['pact-slots-max'];
  const cantrips = new Set([...profile.cantrips, ...(profile.racialCantrip ? [profile.racialCantrip] : [])]);
  const prepared = new Set(profile.preparedSpells);
  const slot = (label: string, value: CharacterState['values'][string] | undefined, max: CharacterState['values'][string] | undefined) =>
    typeof value === 'number' && typeof max === 'number' && max > 0 ? <div><dt>{label}</dt><dd>{value} / {max}</dd></div> : null;
  return <section className="dnd-sheet-magic" aria-label={ru ? 'Книга заклинаний' : 'Spellbook'}>
    <h4>{ru ? 'Заклинания' : 'Magic'}</h4>
    <dl>{slot(ru ? 'Ячейки I уровня' : 'Level 1 slots', slots, maximum)}
      {slot(ru ? 'Магия договора' : 'Pact Magic', pact, pactMaximum)}</dl>
    {summary ? <button type="button" className="quiet-button" onClick={onOpen}>{ru ? 'Открыть книгу' : 'Open spellbook'}</button>
      : <ul>{known.map(id => <li key={id}><strong>{name(id)}</strong><small>{cantrips.has(id)
        ? (ru ? 'Заговор' : 'Cantrip') : prepared.has(id) ? (ru ? 'Подготовлено' : 'Prepared') : (ru ? 'В книге' : 'In spellbook')}</small></li>)}</ul>}
  </section>;
}

export function DndSheetReadout({ values, derived, ru, mode, onAction, identity, actions, resources, magic, magicOnly = false }: {
  values: CharacterState['values']; derived: Record<string, number>; ru: boolean; mode: SheetMode;
  onAction?: ((id: string) => void) | undefined;
  identity?: ReactNode; actions?: ReactNode; resources?: ReactNode; magic?: ReactNode;
  magicOnly?: boolean;
}) {
  const proficiency = derived['proficiency-bonus'];
  if (typeof proficiency !== 'number' || !dndAbilitySchema.options.every(ability => typeof values[ability] === 'number'))
    return identity ? <>{identity}{actions}</> : null;
  const signed = (amount: number) => amount >= 0 ? `+${amount}` : String(amount);
  const text = (id: string, label: string) => dndOptionName(id, label, ru);
  const list = (area: string, title: string, rows: { id: string; label: string; amount: number; rank: number }[]) => <section className={'dnd-play-' + area} aria-label={title}>
    <h4>{title}</h4><ul>{rows.map(({ id, label, amount, rank }) => <li key={id}>
      <i className="dnd-training-mark" data-rank={rank} aria-hidden="true" title={rank === 2 ? (ru ? 'Компетентность' : 'Expertise') : rank === 1 ? (ru ? 'Владение' : 'Proficiency') : undefined} />
      {onAction ? <button type="button" className="quiet-button" onClick={() => onAction(id)}>{label}</button> : <span>{label}</span>}
      <strong>{signed(amount)}</strong>
    </li>)}</ul>
  </section>;
  const abilities = <div className="dnd-sheet-abilities" role="group" aria-label={ru ? 'Характеристики и проверки' : 'Ability scores and checks'}>
      {dndAbilitySchema.options.map(ability => {
        const label = text(ability, dndAbilities[ability]);
        const modifier = derived[ability + '-modifier'] ?? 0;
        return <div key={ability}>
          {onAction ? <button type="button" className="quiet-button" onClick={() => onAction(ability + '-check')}>{label}</button> : <span>{label}</span>}
          <strong>{String(values[ability])}</strong><small>{signed(modifier)}</small>
        </div>;
      })}
    </div>;
  const skills = list('skills', ru ? 'Навыки' : 'Skills', Object.entries(dndSkills).map(([skill, option]) => ({
    id: skill + '-check', label: text(skill, option.label), rank: Number(values[skill + '-rank'] ?? 0),
    amount: derived[skill + '-modifier'] ?? ((derived[option.ability + '-modifier'] ?? 0) + Number(values[skill + '-rank'] ?? 0) * proficiency),
  })));
  const saves = list('saves', ru ? 'Спасброски' : 'Saving throws', dndAbilitySchema.options.map(ability => ({
    id: ability + '-save', label: text(ability, dndAbilities[ability]), rank: Number(values[ability + '-save-rank'] ?? 0),
    amount: derived[ability + '-save'] ?? ((derived[ability + '-modifier'] ?? 0) + Number(values[ability + '-save-rank'] ?? 0) * proficiency),
  })));
  if (identity) {
    const abilityPanel = <section className="dnd-play-attributes">
      {mode !== 'hybrid' && <h4>{ru ? 'Характеристики' : 'Ability scores'}</h4>}
      {abilities}
    </section>;
    return <div className="dnd-play-sheet" data-play-layout={mode} data-magic-only={magicOnly}>
      <div className="dnd-play-identity">{identity}</div>
      {mode !== 'classic' && abilityPanel}
      <div className="dnd-play-columns">
        {mode === 'classic' && <div className="dnd-play-attributes-column">{abilityPanel}{saves}</div>}
        {mode === 'classic' && <div className="dnd-play-skills-column">{skills}</div>}
        <div className="dnd-play-actions">
          {magicOnly && magic}
          {actions}
          {mode === 'classic' && resources}
          {mode !== 'classic' && skills}
          {!magicOnly && mode === 'classic' && magic}
        </div>
        {mode !== 'classic' && <div className="dnd-play-resources">{resources}{saves}{!magicOnly && magic}</div>}
      </div>
    </div>;
  }
  return <div className="dnd-sheet-readout">
    {abilities}
    <details open={mode === 'classic'}>
      <summary>{ru ? 'Навыки и спасброски' : 'Skills and saving throws'}</summary>
      <div className="dnd-sheet-proficiencies">
        {skills}{saves}
      </div>
    </details>
  </div>;
}

export function SheetIdentity({ name, caption, portrait, values, derived, packageId, packageVersion, ru, workspaceId, showSpellSlots = true }: {
  name: string; caption: string; portrait: string | null | undefined; values: CharacterState['values'];
  derived?: Record<string, number> | undefined; packageId: string; ru: boolean; workspaceId?: string;
  packageVersion?: string | undefined;
  showSpellSlots?: boolean;
}) {
  const edition = packageId === 'everdoor.dnd-2014' ? '2014' : packageId === 'everdoor.dnd-2024' ? '2024' : null;
  const profile = edition && readDndLevelOneProfile(values);
  const options = edition && dndLevelOneOptions(edition, packageVersion);
  const label = (id: string, fallback: string | undefined) => dndOptionName(id, fallback ?? id, ru);
  const milestones = profile && options ? [
    label(profile.classId, options.classes.find(item => item.id === profile.classId)?.label),
    label(profile.originId, options.origins.find(item => item.id === profile.originId)?.label),
    label(profile.backgroundId, options.backgrounds.find(item => item.id === profile.backgroundId)?.label),
  ] : [];
  const health = values['hit-points'];
  const maxHealth = derived?.['hit-points-max'];
  const armour = derived?.['armour-class'];
  const speed = values.speed;
  const slots = values['spell-slots'];
  const maxSlots = values['spell-slots-max'];
  const tracks = [
    typeof health === 'number' && [ru ? 'Здоровье' : 'Health', typeof maxHealth === 'number' ? `${health} / ${maxHealth}` : health],
    typeof armour === 'number' && [ru ? 'КД' : 'AC', armour],
    typeof speed === 'number' && speed > 0 && [ru ? 'Скорость' : 'Speed', `${speed} ${ru ? 'фт.' : 'ft'}`],
    showSpellSlots && typeof slots === 'number' && typeof maxSlots === 'number' && maxSlots > 0 && [ru ? 'Ячейки' : 'Spell slots', `${slots} / ${maxSlots}`],
    typeof derived?.initiative === 'number' && [ru ? 'Инициатива' : 'Initiative', signedTrack(derived.initiative)],
    typeof derived?.['proficiency-bonus'] === 'number' && [ru ? 'Владение' : 'Proficiency', signedTrack(derived['proficiency-bonus'])],
    typeof derived?.['passive-perception'] === 'number' && [ru ? 'Пассивная внимательность' : 'Passive Perception', derived['passive-perception']],
  ].filter((entry): entry is [string, string | number] => Array.isArray(entry));
  return <div className="sheet-identity">
    <div className="sheet-identity-portrait">{portrait ? <img src={portrait} alt="" /> : <InstrumentIcon name="token" />}</div>
    <div className="sheet-identity-text">
      <h3 data-workspace-id={workspaceId} data-workspace-title={workspaceId ? true : undefined}>{name}</h3>
      <span>{edition && !caption.includes(`D&D ${edition}`)
        ? [`D&D ${edition}`, typeof values.level === 'number' && (ru ? `Уровень ${values.level}` : `Level ${values.level}`), caption].filter(Boolean).join(' · ')
        : caption}</span>
      {milestones.length > 0 && <p>{milestones.join(' · ')}</p>}
    </div>
    {tracks.length > 0 && <dl className="sheet-identity-tracks">{tracks.map(([label, amount]) => <div key={label}>
      <dt>{label}</dt><dd>{amount}</dd>
    </div>)}</dl>}
    {typeof health === 'number' && typeof maxHealth === 'number' && maxHealth > 0 &&
      <meter className="sheet-health-meter" min={0} max={maxHealth} value={Math.min(maxHealth, Math.max(0, health))}
        aria-label={ru ? 'Текущее здоровье' : 'Current health'} />}
  </div>;
}

function signedTrack(value: number) {
  return value >= 0 ? `+${value}` : String(value);
}
