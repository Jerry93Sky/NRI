import { useEffect, useState, type ReactNode } from 'react';
import { dndLevelOneOptions, readDndLevelOneProfile } from '@nri/contracts/dnd-level-one';
import { dndAbilities, dndAbilitySchema, dndSkills } from '@nri/contracts/dnd';
import type { CharacterState } from '@nri/contracts/characters';
import { InstrumentIcon } from '../experience/InstrumentIcon';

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

const dossiers: Record<string, string> = {
  fighter: 'Воин', rogue: 'Плут', wizard: 'Волшебник', paladin: 'Паладин', human: 'Человек', 'high-elf': 'Высший эльф',
  acolyte: 'Послушник', soldier: 'Солдат', criminal: 'Преступник',
};

const ruCharacteristics: Record<string, string> = {
  strength: 'Сила', dexterity: 'Ловкость', constitution: 'Телосложение', intelligence: 'Интеллект', wisdom: 'Мудрость', charisma: 'Харизма',
  acrobatics: 'Акробатика', 'animal-handling': 'Уход за животными', arcana: 'Магия', athletics: 'Атлетика', deception: 'Обман', history: 'История',
  insight: 'Проницательность', intimidation: 'Запугивание', investigation: 'Анализ', medicine: 'Медицина', nature: 'Природа',
  perception: 'Внимательность', performance: 'Выступление', persuasion: 'Убеждение', religion: 'Религия', 'sleight-of-hand': 'Ловкость рук',
  stealth: 'Скрытность', survival: 'Выживание',
};

export function DndSheetReadout({ values, derived, ru, mode, onAction, identity, actions }: {
  values: CharacterState['values']; derived: Record<string, number>; ru: boolean; mode: SheetMode;
  onAction?: ((id: string) => void) | undefined;
  identity?: ReactNode; actions?: ReactNode;
}) {
  const proficiency = derived['proficiency-bonus'];
  if (typeof proficiency !== 'number' || !dndAbilitySchema.options.every(ability => typeof values[ability] === 'number'))
    return identity ? <>{identity}{actions}</> : null;
  const signed = (amount: number) => amount >= 0 ? `+${amount}` : String(amount);
  const text = (id: string, label: string) => ru ? ruCharacteristics[id] ?? label : label;
  const list = (area: string, title: string, rows: { id: string; label: string; amount: number }[]) => <section className={'dnd-play-' + area} aria-label={title}>
    <h4>{title}</h4><ul>{rows.map(({ id, label, amount }) => <li key={id}>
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
    id: skill + '-check', label: text(skill, option.label), amount: (derived[option.ability + '-modifier'] ?? 0) + Number(values[skill + '-rank'] ?? 0) * proficiency,
  })));
  const saves = list('saves', ru ? 'Спасброски' : 'Saving throws', dndAbilitySchema.options.map(ability => ({
    id: ability + '-save', label: text(ability, dndAbilities[ability]), amount: (derived[ability + '-modifier'] ?? 0) + Number(values[ability + '-save-rank'] ?? 0) * proficiency,
  })));
  if (identity) return <div className="dnd-play-sheet" data-play-layout={mode}>
    <div className="dnd-play-identity">{identity}</div>
    {abilities}{skills}{saves}
    <div className="dnd-play-actions">{actions}</div>
  </div>;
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

export function SheetIdentity({ name, caption, portrait, values, derived, packageId, ru, workspaceId }: {
  name: string; caption: string; portrait: string | null | undefined; values: CharacterState['values'];
  derived?: Record<string, number> | undefined; packageId: string; ru: boolean; workspaceId?: string;
}) {
  const edition = packageId === 'everdoor.dnd-2014' ? '2014' : packageId === 'everdoor.dnd-2024' ? '2024' : null;
  const profile = edition && readDndLevelOneProfile(values);
  const options = edition && dndLevelOneOptions(edition);
  const label = (id: string, fallback: string | undefined) => ru ? dossiers[id] ?? fallback ?? id : fallback ?? id;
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
    typeof slots === 'number' && typeof maxSlots === 'number' && maxSlots > 0 && [ru ? 'Ячейки' : 'Spell slots', `${slots} / ${maxSlots}`],
  ].filter((entry): entry is [string, string | number] => Array.isArray(entry));
  return <div className="sheet-identity">
    <div className="sheet-identity-portrait">{portrait ? <img src={portrait} alt="" /> : <InstrumentIcon name="token" />}</div>
    <div className="sheet-identity-text">
      <h3 data-workspace-id={workspaceId} data-workspace-title={workspaceId ? true : undefined}>{name}</h3>
      <span>{edition && !caption.includes(edition) ? `D&D ${edition} · ${caption}` : caption}</span>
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
