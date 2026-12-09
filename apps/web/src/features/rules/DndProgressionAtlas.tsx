import { useState } from 'react';
import { dndClassIdSchema, dndClassProgression, type DndClassId } from '@nri/contracts/dnd-class-progression';
import type { DndEdition } from '@nri/contracts/dnd';

const russianClass: Record<DndClassId, string> = {
  barbarian: 'Варвар', bard: 'Бард', cleric: 'Жрец', druid: 'Друид', fighter: 'Воин', monk: 'Монах',
  paladin: 'Паладин', ranger: 'Следопыт', rogue: 'Плут', sorcerer: 'Чародей', warlock: 'Колдун', wizard: 'Волшебник',
};

export function DndProgressionAtlas({ edition, ru }: { edition: DndEdition; ru: boolean }) {
  const [classId, setClassId] = useState<DndClassId>('fighter');
  const [level, setLevel] = useState(1);
  const t = (en: string, ruText: string) => ru ? ruText : en;
  const row = dndClassProgression(edition, classId, level)!;
  const spellSlots = row.slots.map((value, i) => ({ level: i + 1, value })).filter(slot => slot.value);
  const labels: Record<string, string> = {
    rages: t('Rage uses', 'Применения ярости'), rageDamage: t('Rage damage bonus', 'Бонус урона ярости'),
    weaponMastery: t('Weapon Mastery choices', 'Владения свойствами оружия'), cantrips: t('Cantrips', 'Заговоры'),
    knownSpells: t('Known spells', 'Известные заклинания'), preparedSpells: t('Prepared spells', 'Подготовленные заклинания'),
    inspirationDie: t('Bardic Inspiration die', 'Кость вдохновения барда'),
    channelDivinity: t('Channel Divinity uses', 'Применения божественного канала'),
    wildShape: t('Wild Shape uses', 'Применения дикого облика'), secondWind: t('Second Wind uses', 'Применения второго дыхания'),
    martialArtsDie: t('Martial Arts die', 'Кость боевых искусств'), focus: t('Focus points', 'Очки концентрации монаха'),
    ki: t('Ki points', 'Очки ци'), unarmoredMovement: t('Unarmored Movement bonus (ft)', 'Прирост скорости без доспехов, фт'),
    layOnHands: t('Lay on Hands pool', 'Запас наложения рук'), favoredEnemy: t('Favored Enemy uses', 'Применения избранного врага'),
    sneakAttackDice: t('Sneak Attack dice (d6)', 'Кости скрытой атаки (к6)'), sorceryPoints: t('Sorcery Points', 'Единицы чародейства'),
    invocations: t('Eldritch Invocations', 'Таинственные воззвания'), actionSurge: t('Action Surge uses', 'Применения всплеска действий'),
  };
  return <details className="rules-detail dnd-class-atlas">
    <summary>{t('Class progression · levels 1–20', 'Развитие классов · уровни 1–20')}</summary>
    <p>{t('SRD reference. The character sheet shows which levels can be applied in play.',
      'Справочник SRD. Доступные для применения уровни показаны в листе персонажа.')}</p>
    <div className="rules-row">
      <label>{t('Class', 'Класс')} <select value={classId} onChange={event => {
        setClassId(dndClassIdSchema.parse(event.currentTarget.value));
      }}>
        {dndClassIdSchema.options.map(id => <option key={id} value={id}>{ru ? russianClass[id] : dndClassProgression(edition, id, 1)!.classLabel}</option>)}
      </select></label>
      <label>{t('Class level', 'Уровень класса')} <select value={level} onChange={event => setLevel(Number(event.currentTarget.value))}>
        {Array.from({ length: 20 }, (_, i) => <option key={i + 1}>{i + 1}</option>)}
      </select></label>
    </div>
    <dl className="rules-book-info">
      <div><dt>{t('Hit Die', 'Кость хитов')}</dt><dd>{ru ? 'к' : 'd'}{row.hitDie}</dd></div>
      <div><dt>{t('Experience · single class', 'Опыт · один класс')}</dt><dd>{row.experience.toLocaleString(ru ? 'ru' : 'en')}</dd></div>
      <div><dt>{t('Proficiency bonus · single class', 'Бонус мастерства · один класс')}</dt><dd>+{row.proficiency}</dd></div>
      {row.decisions.subclass.length > 0 && <div><dt>{t('SRD subclass option', 'Вариант подкласса из SRD')}</dt><dd>{row.decisions.subclass.join(', ')}</dd></div>}
      {spellSlots.length > 0 && <div><dt>{t('Spell slots by level', 'Ячейки заклинаний по уровню')}</dt>
        <dd>{spellSlots.map(slot => `${slot.level} → ${slot.value}`).join(' · ')}</dd></div>}
      {row.pact.count > 0 && <div><dt>{t('Pact Magic', 'Магия договора')}</dt>
        <dd>{row.pact.count} × {t('level', 'уровень')} {row.pact.level}</dd></div>}
      {Object.entries(row.counters).filter(([id, value]) => Object.hasOwn(labels, id) && value !== 0).map(([id, value]) =>
        <div key={id}><dt>{labels[id]}</dt><dd>{value ?? t('Unlimited', 'Без ограничения')}</dd></div>)}
    </dl>
    {row.features.length > 0 && <><h4>{t('Features at this level · SRD names', 'Особенности этого уровня · названия SRD')}</h4>
      <ul>{row.features.map(feature => <li key={feature}>{feature}</li>)}</ul></>}
  </details>;
}
