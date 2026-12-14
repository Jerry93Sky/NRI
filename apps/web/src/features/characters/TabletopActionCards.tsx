import { paint, symbol } from './actionArt';
import { spellArt } from './spellArt';
import type { RuleActionsResponse } from '@nri/contracts/rule-http';
import { dndOptionName, dndWeaponName } from './dndPresentationCopy';

type Action = RuleActionsResponse['actions'][number];
export type ActionCard = {
  id: string;
  actionId: string;
  name: string;
  note: string;
  style: 'weapon' | 'spell';
  spellId?: string;
  icon?: number;
  target: 'board' | 'self' | 'manual';
};

function range([normal, maximum]: readonly [number, number], ru: boolean) {
  return `${normal}${normal === maximum ? '' : '/' + maximum} ${ru ? 'фт.' : 'ft'}`;
}

export function getTabletopActionCards(actions: readonly Action[], ru: boolean, selfWard: boolean): ActionCard[] {
  const weapons: ActionCard[] = [];
  const spells = new Map<string, ActionCard>();
  for (const action of actions) {
    if (action.attackCard) {
      const { name, ability, damageDice, reach } = action.attackCard;
      const dice = `${damageDice.count}${ru ? 'к' : 'd'}${damageDice.sides}`;
      weapons.push({
        id: action.id, actionId: action.id, name: dndWeaponName(name, ru), style: 'weapon', icon: symbol(action.id+' '+name,0),
        note: [dndOptionName(ability, ability === 'strength' ? 'Strength' : 'Dexterity', ru), dice, range(reach, ru)].join(' · '),
        target: 'board',
      });
    }
    for (const spell of action.spells ?? []) {
      const slot = action.costs.find(cost => cost.fieldId === 'spell-slots' || cost.fieldId === 'pact-slots');
      const target = spell.reach ? 'board' : selfWard && spell.id === 'shield-of-faith' && action.id === 'cast-level-one-slot' ? 'self' : 'manual';
      const source = slot?.fieldId === 'pact-slots' ? (ru ? 'Ячейка договора' : 'Pact slot') :
        slot ? (ru ? 'Ячейка 1-го уровня' : 'Level 1 slot') : (ru ? 'Заговор' : 'Cantrip');
      const detail = spell.reach ? range(spell.reach, ru) : target === 'self' ? (ru ? '+2 к КД · концентрация' : '+2 AC · concentration') :
        (ru ? 'Ручное применение эффекта' : 'Resolve effects manually');
      const reminder = spell.id === 'guiding-bolt' && spell.reach ?
        (ru ? ' · 4к6 излучением · преимущество следующей атаки отмечает ведущий' :
          ' · 4d6 radiant · GM tracks next attack advantage') : '';
      const card: ActionCard = {
        id: spell.id, actionId: action.id, spellId: spell.id, name: dndOptionName(spell.id, spell.label, ru),
        note: source + ' · ' + detail + reminder, style: 'spell', target,
        icon: spellArt(spell.id,ru)?.icon ?? symbol(spell.id,26),
      };
      // Prefer a supported attack to a generic cast of the same prepared spell.
      if (!spells.has(spell.id) || target === 'board') spells.set(spell.id, card);
    }
  }
  return [...weapons, ...spells.values()];
}

export function TabletopActionCards({ cards, picked, choose, ru }: {
  cards: readonly ActionCard[];
  picked: string;
  choose: (card: ActionCard) => void;
  ru: boolean;
}) {
  const groups = [
    { style: 'weapon', label: ru ? 'Карточки атак' : 'Attack cards' },
    { style: 'spell', label: ru ? 'Карточки заклинаний' : 'Spell cards' },
  ] as const;
  return <div className="tabletop-action-cards">{groups.map(({ style, label }) => {
    const entries = cards.filter(card => card.style === style);
    if (!entries.length) return null;
    return <section aria-label={label} key={style}>
      <h4>{label}</h4>
      <div className="tabletop-action-grid">{entries.map(card =>
        <button type="button" className="tabletop-action-card" key={card.id}
          aria-pressed={picked === card.id} onClick={() => choose(card)}>
          <i className="ed-card-art" aria-hidden="true"
            style={paint(card.icon ?? 0)}/>
          <strong>{card.name}</strong><span>{card.note}</span>
        </button>
      )}</div>
    </section>;
  })}</div>;
}
