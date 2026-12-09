import { useEffect, useMemo, useState } from 'react';

export type TabletopLayout = 'immersion' | 'console' | 'context' | 'compact' | 'expanded' | 'classic';
export type WorkspaceTab = 'all' | 'objects' | 'chat' | 'initiative' | 'roll' | 'hero' | 'participants';

const gmLayouts = ['context', 'immersion', 'console', 'classic'] as const;
const playerLayouts = ['compact', 'expanded', 'classic'] as const;
const tabs: readonly WorkspaceTab[] = ['all', 'objects', 'chat', 'initiative', 'roll', 'hero', 'participants'];

type Settings = {
  layout: TabletopLayout;
  tab: WorkspaceTab;
  rightRailWidth: number;
  rightRailCollapsed: boolean;
  liveLibraryWidth: number;
  liveLibraryOpen: boolean;
  panelPinned: boolean;
  heroCollapsed: boolean;
  sceneId: string;
  simple?: boolean;
};

function defaults(manage: boolean): Settings {
  return {
    layout: manage ? 'context' : 'compact', tab: 'all', rightRailWidth: manage ? 300 : 360,
    rightRailCollapsed: false, liveLibraryWidth: 256, liveLibraryOpen: false, panelPinned: false,
    heroCollapsed: false, sceneId: '',
  };
}

function read(key: string, manage: boolean): Settings {
  const initial = defaults(manage);
  if (!key) return initial;
  try {
    const saved: Partial<Settings> = JSON.parse(localStorage.getItem(key) ?? '{}');
    const layouts: readonly TabletopLayout[] = manage ? gmLayouts : playerLayouts;
    return {
      layout: saved.layout && layouts.includes(saved.layout) ? saved.layout : initial.layout,
      tab: saved.tab && tabs.includes(saved.tab) ? saved.tab : initial.tab,
      rightRailWidth: typeof saved.rightRailWidth === 'number' && saved.rightRailWidth >= 220 && saved.rightRailWidth <= 480
        ? saved.rightRailWidth : initial.rightRailWidth,
      rightRailCollapsed: saved.rightRailCollapsed === true,
      liveLibraryWidth: typeof saved.liveLibraryWidth === 'number' && saved.liveLibraryWidth >= 205 && saved.liveLibraryWidth <= 360
        ? saved.liveLibraryWidth : initial.liveLibraryWidth,
      liveLibraryOpen: manage && saved.liveLibraryOpen === true,
      panelPinned: saved.panelPinned === true, heroCollapsed: saved.heroCollapsed === true,
      sceneId: typeof saved.sceneId === 'string' ? saved.sceneId : '',
      ...(typeof saved.simple === 'boolean' && { simple: saved.simple }),
    };
  } catch {
    return initial;
  }
}

export function useTabletopWorkspace(scope: string, manage: boolean) {
  const key = scope ? 'everdoor.table.' + scope : '';
  const prior = useMemo(() => read(key, manage), [key, manage]);
  const [change, setChange] = useState<{ key: string; settings: Settings } | null>(null);
  const settings = change?.key === key ? change.settings : prior;
  function update(patch: Partial<Settings> | ((value: Settings) => Partial<Settings>)) {
    if (!key) return;
    setChange(current => {
      const base = current?.key === key ? current.settings : settings;
      const next = { ...base, ...(typeof patch === 'function' ? patch(base) : patch) };
      return { key, settings: next };
    });
  }
  usePersistedWorkspace(key, change);
  return {
    ...settings,
    update,
    reset: () => update(value => ({ ...defaults(manage), layout: value.layout, sceneId: value.sceneId })),
  };
}

function usePersistedWorkspace(key: string, change: { key: string; settings: Settings } | null) {
  useEffect(() => {
    if (!key || change?.key !== key) return;
    try { localStorage.setItem(key, JSON.stringify(change.settings)); } catch { /* Storage is optional. */ }
  }, [key, change]);
}

export function WorkspaceModes({ manage, ru, layout, onLayout }: {
  manage: boolean; ru: boolean; layout: TabletopLayout; onLayout: (layout: TabletopLayout) => void;
}) {
  const options = manage ? [
    ['immersion', ru ? 'A · Погружение' : 'A · Immersion'],
    ['console', ru ? 'B · Пульт ведущего' : 'B · GM Console'],
    ['context', ru ? 'C · Контекстный стол' : 'C · Context Workspace'],
    ['classic', ru ? 'Прежняя компоновка' : 'Classic layout'],
  ] as const : [
    ['compact', ru ? 'A · Компактный герой' : 'A · Compact Hero'],
    ['expanded', ru ? 'B · Расширенный лист' : 'B · Expanded Hero'],
    ['classic', ru ? 'Прежняя компоновка' : 'Classic layout'],
  ] as const;
  const descriptions: Record<TabletopLayout, string> = {
    immersion: ru ? 'Карта во всю ширину и всплывающие панели' : 'Full-width map with floating panels',
    console: ru ? 'Инициатива и чат рядом с картой' : 'Initiative and chat beside the map',
    context: ru ? 'Свойства выбранных объектов рядом с картой' : 'Selected object properties beside the map',
    compact: ru ? 'Компактная карточка героя поверх карты' : 'Compact hero card on the map',
    expanded: ru ? 'Лист героя рядом с картой' : 'Character sheet beside the map',
    classic: ru ? 'Прежнее расположение инструментов' : 'Previous tabletop arrangement',
  };
  return <label className="r2-layout-picker">
    <span>{ru ? 'Компоновка' : 'Layout'}</span>
    <select value={layout} title={descriptions[layout]} aria-description={descriptions[layout]} onChange={event => {
      const next = options.find(([id]) => id === event.target.value);
      if (next) onLayout(next[0]);
    }}>{options.map(([id, name]) => <option value={id} key={id}>{name}</option>)}</select>
  </label>;
}

export function WorkspaceTabs({ value, onChange, manage, ru }: {
  value: WorkspaceTab; onChange: (tab: WorkspaceTab) => void; manage: boolean; ru: boolean;
}) {
  const visible: Array<[WorkspaceTab, string, string]> = [
    ['all', 'Обзор', 'Overview'],
    [manage ? 'objects' : 'hero', manage ? 'Объекты' : 'Герой', manage ? 'Objects' : 'Hero'],
    ['initiative', 'Ход', 'Turns'],
    ['chat', 'Чат', 'Chat'],
    ['roll', 'Кости', 'Dice'],
  ];
  if (manage) visible.push(['participants', 'Игроки', 'Players']);
  return <nav className="r2-inspector-tabs" aria-label={ru ? 'Разделы панели' : 'Panel tabs'}>
    {visible.map(([id, russian, english]) => <button key={id} type="button" className="quiet-button"
      aria-pressed={id === value} onClick={() => onChange(id)}>{ru ? russian : english}</button>)}
  </nav>;
}
