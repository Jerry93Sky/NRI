import { stealthError } from './Stealth';
import { turnInfo, combatError } from './TurnEconomy';
import { paint } from './actionArt';
import { BattleBar, type BattleControls } from './BattleBar';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { characterPersistenceResponses } from '@nri/contracts/character-persistence';
import { dndDamageComponentsSchema, dndDamageTypeSchema, hasExpandedDndRules, type DndDamageComponents } from '@nri/contracts/dnd';
import { dndInspirationGrantResponseSchema, pendingHitDamageSchema, ruleActionsResponseSchema, rulePolicyResponseSchema, ruleReplayResponseSchema, ruleRunResponseSchema,
  type HitDamageDecision, type PendingHitDamage } from '@nri/contracts/rule-http';
import { api } from '../../services/api';
import { dndActionDescription, dndActionName, dndConditionName, dndOptionName, dndRunSummary, isOfficialDnd } from './dndPresentationCopy';
import { DndConcentrationPanel } from './DndConcentration';
import { getTabletopActionCards, TabletopActionCards, type ActionCard } from './TabletopActionCards';
import type { BoardActionTargets } from './boardActionTargets';
import './characterRuleActions.css';

type Actions = ReturnType<typeof ruleActionsResponseSchema.parse>;
type Card = ReturnType<typeof characterPersistenceResponses.characters.parse>['items'][number];
type Intent = { path: string; method: 'PUT' | 'POST'; data: Record<string, unknown> };
type DamageType = DndDamageComponents[number]['type'];
type DamageRow = { id: number; type: DamageType; amount: string };
const emptyDamage = (id: number): DamageRow => ({ id, type: 'bludgeoning', amount: '' });
const damageLabels: Record<DamageType, string> = {
  acid: 'Кислотный', bludgeoning: 'Дробящий', cold: 'Холодом', fire: 'Огнём', force: 'Силовым полем', lightning: 'Электричеством',
  necrotic: 'Некротический', piercing: 'Колющий', poison: 'Ядом', psychic: 'Психический', radiant: 'Излучением', slashing: 'Рубящий', thunder: 'Звуком',
};
const favoritesEvent = 'everdoor-rule-favorites';

function readFavorites(key: string) {
  if (!key) return [];
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(key) ?? '[]');
    return Array.isArray(saved) ? saved.filter((value): value is string => typeof value === 'string').slice(0, 12) : [];
  } catch { return []; }
}

const english = {
  title: 'Rule actions', action: 'Action', cost: 'Cost', target: 'Target character', choose: 'Choose a character',
  mode: 'Apply effects', calculate: 'Calculate only', confirm: 'Request confirmation', apply: 'Apply automatically',
  execute: 'Run action', retry: 'Retry the same command', accept: 'Confirm effects', journal: 'Action journal',
  replay: 'Verify recorded roll', verified: 'Verified against the published rules', trace: 'Calculation trace',
  policy: 'Campaign automation', automatic: 'Allow automatic effects', difficulty: 'Campaign difficulty',
  save: 'Save policy', conditions: 'Conditions', score: 'Score', outcome: 'Outcome', rolls: 'Dice',
  loading: 'Loading actions…', refresh: 'Refresh actions', denied: 'This action is unavailable with the current permissions.',
  conflict: 'The character or policy changed. Refresh and review the current values.',
  unknown: 'The response was interrupted. Retry to retrieve the same result.', failed: 'The action could not be completed.',
  insufficient: 'The character has insufficient resources.', more: 'More characters', empty: 'No actions have been recorded.',
  circumstances: 'D20 circumstances', advantage: 'Advantage', disadvantage: 'Disadvantage',
  cancelD20: 'Both apply. Roll one D20.',
  armourClass: 'Target’s Armor Class', healthChange: 'Health adjustment · negative for damage',
  typedDamage: 'Apply damage by type', damageType: 'Damage type', damageAmount: 'Damage before resistance',
  addDamage: 'Add damage component', removeDamage: 'Remove damage component', damageReview: 'Review the amount after mitigation before confirming.',
  spell: 'Spell', chooseSpell: 'Choose a spell', magicEmpty: 'This sheet has no available spell actions.',
  ready: 'Ready actions', favorites: 'Favorite actions', favoriteAdd: 'Add action to favorites', favoriteRemove: 'Remove action from favorites',
  boardTarget: 'Target on the map', manualTarget: 'Enter Armor Class manually', outOfRange: 'The target is out of range.',
  pickTarget: 'Pick a target on the map',
  targetUnavailable: 'The target is unavailable. Check visibility and its position on the map.',
  hitDamage: 'Damage from hits', rollHitDamage: 'Roll and propose damage', approveHitDamage: 'Apply damage to target',
  dismissHitDamage: 'Dismiss proposal', noHitDamage: 'No pending damage proposals.', hitDamageUnavailable: 'This hit no longer has an available damage proposal.',
  hitDamageStatus: { ready: 'You hit. Roll damage and send it to the GM to apply.', proposed: 'Waiting for the GM', applied: 'Damage applied', dismissed: 'Proposal dismissed' },
  inspiration: 'Inspiration', heroic: 'Heroic Inspiration', grantInspiration: 'Award inspiration',
  spendInspiration: 'Spend Inspiration for Advantage', rerollDie: 'Reroll die', inspirationHeld: 'Available', inspirationEmpty: 'Unavailable',
  inspirationSpent: 'Inspiration spent', inspirationUnavailable: 'Inspiration has already been spent or the roll is no longer eligible.',
  wardSelf: 'Apply +2 AC to this character',
  source: 'Acting token', chooseSource: 'Choose your token', chooseBoardTarget: 'Choose a token',
  noBoardSource: 'Link this character to a token in the current scene to target the map.',
  self: 'Self', rollAttack: 'Roll attack', castSpell: 'Cast spell', manualAction: 'Open manual controls',
};
const russian: typeof english = {
  title: 'Действия по правилам', action: 'Действие', cost: 'Стоимость', target: 'Персонаж-цель', choose: 'Выберите персонажа',
  mode: 'Применение эффектов', calculate: 'Только расчёт', confirm: 'С подтверждением', apply: 'Автоматически',
  execute: 'Выполнить действие', retry: 'Повторить ту же команду', accept: 'Подтвердить эффекты', journal: 'Журнал действий',
  replay: 'Проверить бросок', verified: 'Расчёт совпал с опубликованными правилами', trace: 'Ход расчёта',
  policy: 'Автоматизация кампании', automatic: 'Разрешить автоматическое применение', difficulty: 'Сложность кампании',
  save: 'Сохранить политику', conditions: 'Состояния', score: 'Итог', outcome: 'Исход', rolls: 'Кубики',
  loading: 'Загрузка действий…', refresh: 'Обновить действия', denied: 'Действие недоступно с текущими правами.',
  conflict: 'Персонаж или политика изменились. Обновите данные и проверьте значения.',
  unknown: 'Ответ прервался. Повторите команду, чтобы получить тот же результат.', failed: 'Не удалось выполнить действие.',
  insufficient: 'У персонажа недостаточно ресурса.', more: 'Ещё персонажи', empty: 'В журнале пока нет действий.',
  circumstances: 'Условия броска D20', advantage: 'Преимущество', disadvantage: 'Помеха',
  cancelD20: 'Оба условия действуют. Бросаем один D20.',
  armourClass: 'Класс брони цели', healthChange: 'Изменение здоровья · урон со знаком минус',
  typedDamage: 'Урон с учётом типов', damageType: 'Тип урона', damageAmount: 'Урон до сопротивлений',
  addDamage: 'Добавить компонент урона', removeDamage: 'Убрать компонент урона', damageReview: 'Перед подтверждением проверьте итоговый урон после защит.',
  spell: 'Заклинание', chooseSpell: 'Выберите заклинание', magicEmpty: 'Для этого листа нет доступных действий с заклинаниями.',
  ready: 'Готовые действия', favorites: 'Избранные действия', favoriteAdd: 'Добавить действие в избранное', favoriteRemove: 'Убрать действие из избранного',
  boardTarget: 'Цель на карте', manualTarget: 'Указать класс брони вручную', outOfRange: 'Цель вне дальности.',
  pickTarget: 'Выбрать цель на карте',
  targetUnavailable: 'Цель недоступна. Проверьте её видимость и положение на карте.',
  hitDamage: 'Урон от попаданий', rollHitDamage: 'Бросить и предложить урон', approveHitDamage: 'Применить урон к цели',
  dismissHitDamage: 'Отклонить предложение', noHitDamage: 'Ожидающих предложений нет.', hitDamageUnavailable: 'Предложение урона для этого попадания недоступно.',
  hitDamageStatus: { ready: 'Попадание. Бросьте урон и отправьте ведущему. Он подтвердит урон цели.', proposed: 'Ожидает ведущего', applied: 'Урон применён', dismissed: 'Предложение отклонено' },
  inspiration: 'Вдохновение', heroic: 'Героическое вдохновение', grantInspiration: 'Выдать вдохновение',
  spendInspiration: 'Потратить вдохновение на преимущество', rerollDie: 'Перебросить кубик', inspirationHeld: 'Доступно', inspirationEmpty: 'Недоступно',
  inspirationSpent: 'Вдохновение потрачено', inspirationUnavailable: 'Вдохновение уже потрачено или бросок больше нельзя перебросить.',
  wardSelf: 'Дать этому персонажу +2 к КД',
  source: 'Токен персонажа', chooseSource: 'Выберите свой токен', chooseBoardTarget: 'Выберите токен',
  noBoardSource: 'Привяжите персонажа к токену текущей сцены, чтобы выбрать цель на карте.',
  self: 'На себя', rollAttack: 'Бросить атаку', castSpell: 'Применить заклинание', manualAction: 'Открыть ручные настройки',
};

export function CharacterRuleActions({ hud, path, revision, manager, disabled, refresh, onCommitted, requestedAction, viewerId, magicOnly = false, board, packageId, packageVersion }: {
  hud?: BattleControls & { name: string; values: Record<string,unknown> };
  path: string; revision: number; manager: boolean; disabled: boolean; refresh: number; onCommitted: () => void;
  requestedAction?: { id: string; sequence: number } | undefined;
  viewerId?: string | undefined;
  magicOnly?: boolean;
  board?: BoardActionTargets | undefined;
  packageId?: string | undefined;
  packageVersion?: string | undefined;
}) {
  const { i18n } = useTranslation();
  const copy = i18n.language.startsWith('ru') ? russian : english;
  const officialDnd = isOfficialDnd(packageId);
  const expandedDnd = officialDnd && hasExpandedDndRules(packageVersion);
  const localizedDnd = copy === russian && officialDnd;
  const endpoint = path + '/rule-actions';
  const boardSceneQuery = !board?.sourceTokenId ? board?.sceneId : undefined;
  const bookEndpoint = boardSceneQuery ? `${endpoint}?sceneId=${encodeURIComponent(boardSceneQuery)}` : endpoint;
  const characterList = path.slice(0, path.lastIndexOf('/'));
  const campaign = characterList.slice(0, characterList.lastIndexOf('/'));
  const [replay, setReplay] = useState<ReturnType<typeof ruleReplayResponseSchema.parse> | null>(null);
  const [book, setBook] = useState<Actions | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [actionId, setActionId] = useState('');
  const [mode, setMode] = useState('');
  const [advantage, setAdvantage] = useState(false);
  const [disadvantage, setDisadvantage] = useState(false);
  const [spendInspiration, setSpendInspiration] = useState(false);
  const [targetId, setTargetId] = useState('');
  const [pickedToken, setPickedToken] = useState('');
  const [pickedSource, setPickedSource] = useState('');
  const [pickedCard, setPickedCard] = useState('');
  const [manualDifficulty, setManualDifficulty] = useState('');
  const [typedHealth, setTypedHealth] = useState(false);
  const [damageRows, setDamageRows] = useState(() => [emptyDamage(0)]);
  const damageSequence = useRef(0);
  const [spellId, setSpellId] = useState('');
  const [wardSelf, setWardSelf] = useState(false);
  const [cards, setCards] = useState<Card[]>([]);
  const [page, setPage] = useState('');
  const [next, setNext] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState<Intent | null>(null);
  const [journalOpen, setJournalOpen] = useState(!hud);
  const favoritesKey = viewerId ? `everdoor.rule-favorites:${viewerId}:${path}` : '';
  const [favorites, setFavorites] = useState(() => readFavorites(favoritesKey));
  const command = useRef<AbortController | null>(null);
  const actionPicker = useRef<HTMLSelectElement | null>(null);
  const appliedShortcut = useRef<number | null>(null);
  const available = book?.actions.filter(item => !magicOnly || Boolean(item.spells)) ?? [];
  const action = available.find(item => item.id === actionId) ?? (hud&&actionId ? undefined : available[0]);
  const actionCards = officialDnd ? getTabletopActionCards(available, localizedDnd, expandedDnd) : [];
  const selectedCard = actionCards.find(card => card.id === pickedCard && card.actionId === action?.id);
  const selectedSpell = action?.spells?.find(spell => spell.id === spellId);
  const useClassicInspiration = book?.inspiration?.edition === '2014' && book.inspiration.available && action?.d20 &&
    /(?:-check|-save|-attack(?:-strength|-dexterity)?|^death-save)$/.test(action.id);
  const favoriteActions = available.filter(item => favorites.includes(item.id));
  const readyActions = available.filter(item => !favorites.includes(item.id) &&
    !actionCards.some(card => card.actionId === item.id) &&
    /^(weapon-attack|second-wind|lay-on-hands|short-rest|long-rest)/.test(item.id)).slice(0, 6);
  const targetField = action?.targetFieldId;
  const target = cards.find((item) => item.id === targetId);
  const needsArmour = action?.manualDifficulty === 'armour-class';
  const needsHealth = action?.manualDifficulty === 'health';
  const supportsTypedDamage = manager && needsHealth && action?.typedDamage;
  const usingTypedDamage = Boolean(supportsTypedDamage && typedHealth);
  const damageRequest = dndDamageComponentsSchema.safeParse(damageRows.map(row => ({ type: row.type, amount: Number(row.amount) })));
  const sourceIds = board?.sourceTokenId ? [board.sourceTokenId] :
    book?.boardSources && book.boardSources.sceneId === board?.sceneId ? book.boardSources.tokenIds : [];
  const sources = board?.targets.filter(token => sourceIds.includes(token.id)) ?? [];
  const sourceId = board?.sourceTokenId ?? (sources.length === 1 ? sources[0]?.id : sources.find(token => token.id === pickedSource)?.id);
  const targetTokens = board?.targets.filter(token => !sourceIds.includes(token.id)) ?? [];
  const supportsBoardTarget = needsArmour && (!action?.spells || Boolean(selectedSpell?.reach));
  const boardTarget = supportsBoardTarget && sourceId ? targetTokens.find(token => token.id === pickedToken) : undefined;
  const boardSelectionLost = Boolean(needsArmour && pickedToken && !boardTarget);
  const cardNeedsTarget = selectedCard?.target === 'board' && Boolean(sourceIds.length);
  const difficultyValue = Number(manualDifficulty);
  const validDifficulty = usingTypedDamage ? damageRequest.success : Boolean(boardTarget) || !action?.manualDifficulty ||
    Boolean(manualDifficulty.trim()) && Number.isInteger(difficultyValue) &&
    (needsArmour ? difficultyValue >= 0 && difficultyValue <= 50 : difficultyValue !== 0 && Math.abs(difficultyValue) <= 400);
  const validSpell = !action?.spells || action.spells.some(spell => spell.id === spellId);
  useEffect(() => {
    const controller = new AbortController();
    void api(bookEndpoint, { signal: controller.signal }).then((raw) => {
      if (!controller.signal.aborted) setBook(ruleActionsResponseSchema.parse(raw));
    }).catch((cause: Error) => {
      if (!controller.signal.aborted) { setBook(null); setError(cause.message); }
    });
    return () => controller.abort();
  }, [bookEndpoint, revision, refresh, attempt]);
  useEffect(() => {
    if (!targetField) return;
    const controller = new AbortController();
    const params = new URLSearchParams({ limit: '100' });
    if (page) params.set('cursor', page);
    void api(path + '/rule-targets?' + params, { signal: controller.signal }).then((raw) => {
      if (controller.signal.aborted) return;
      const result = characterPersistenceResponses.characters.parse(raw);
      const items = result.items.filter((item) => !item.archivedAt);
      setCards((old) => page ? [...old.filter((v) => !items.some((item) => item.id === v.id)), ...items] : items);
      setNext(result.nextCursor);
    }).catch((cause: Error) => {
      if (!controller.signal.aborted) { setCards([]); setNext(null); setError(cause.message); }
    });
    return () => controller.abort();
  }, [path, targetField, page, refresh, attempt]);
  useEffect(() => () => command.current?.abort(), []);
  useEffect(() => {
    const read = () => setFavorites(readFavorites(favoritesKey));
    read();
    if (!favoritesKey) return;
    window.addEventListener(favoritesEvent, read);
    window.addEventListener('storage', read);
    return () => { window.removeEventListener(favoritesEvent, read); window.removeEventListener('storage', read); };
  }, [favoritesKey]);

  function toggleFavorite(id: string) {
    const current = readFavorites(favoritesKey);
    const next = current.includes(id) ? current.filter(entry => entry !== id) : [id, ...current].slice(0, 12);
    try { localStorage.setItem(favoritesKey, JSON.stringify(next)); window.dispatchEvent(new Event(favoritesEvent)); }
    catch { setFavorites(next); }
  }

  function chooseAction(id: string, card?: ActionCard) {
    if(hud)setJournalOpen(false);
    setCustomArea(undefined);setAreaFeet(undefined);
    setActionId(id); setTargetId(''); setPickedToken(''); setPage(''); setMode('');
    setPickedCard(card?.id ?? '');
    setError('');
    setAdvantage(false); setDisadvantage(false);
    setSpendInspiration(false);
    setWardSelf(card?.target === 'self');
    setManualDifficulty(''); setSpellId(card?.spellId ?? ''); setTypedHealth(false); setDamageRows([emptyDamage(0)]);
  }

  function changeDamage(id: number, update: Partial<Pick<DamageRow, 'type' | 'amount'>>) {
    setDamageRows(rows => rows.map(row => row.id === id ? { ...row, ...update } : row));
  }
  useEffect(() => {
    if (!requestedAction || appliedShortcut.current === requestedAction.sequence || !book) return;
    appliedShortcut.current = requestedAction.sequence;
    const shortcut = book.actions.find(item => item.id === requestedAction.id && (!magicOnly || item.spells));
    if (!shortcut || command.current || busy || retry || disabled) return;
    chooseAction(shortcut.id);
    if (isOfficialDnd(packageId) && shortcut.d20 && shortcut.automation === 'calculate' && !shortcut.costs.length &&
        !shortcut.targetFieldId && !shortcut.spells && !shortcut.manualDifficulty) {
      void send({ path: endpoint, method: 'POST', data: {
        actionId: shortcut.id, expectedRevision: revision, mode: 'calculate', d20: { advantage: false, disadvantage: false },
      } });
    } else actionPicker.current?.focus();
  }, [requestedAction, book, busy, retry, disabled, magicOnly, packageId, endpoint, revision]);

  async function verify(id: string) {
    if (command.current || !manager) return;
    const controller = new AbortController();
    command.current = controller;
    setBusy(true);
    setReplay(null);
    setError('');
    try {
      const raw = await api(endpoint + '/' + id + '/replay', { signal: controller.signal });
      if (!controller.signal.aborted) setReplay(ruleReplayResponseSchema.parse(raw));
    } catch (cause) {
      if (!controller.signal.aborted) setError((cause as Error).message);
    } finally {
      if (command.current === controller) command.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  async function send(intent: Intent) {
    if (command.current) return;
    const controller = new AbortController();
    command.current = controller;
    setBusy(true); setError('');
    try {
      const raw = await api(intent.path, { method: intent.method, body: JSON.stringify(intent.data),
        recoverable: true, signal: controller.signal });
      if (controller.signal.aborted) return;
      if (intent.method === 'PUT') rulePolicyResponseSchema.parse(raw);
      else if (intent.path.endsWith('/inspiration')) dndInspirationGrantResponseSchema.parse(raw);
      else ruleRunResponseSchema.parse(raw);
      setRetry(null);
      hud?.turn?.reload();
      hud?.stealth?.reload();
      if (intent.method === 'POST' && intent.path.startsWith(endpoint)) setJournalOpen(true);
      if (intent.data.spendInspiration) setSpendInspiration(false);
      setAttempt((value) => value + 1);
      onCommitted();
    } catch (cause) {
      if (controller.signal.aborted) return;
      const code = (cause as Error).message;
      if(code.startsWith("COMBAT_"))hud?.turn?.reload();
      setError(code);
      setRetry(code === 'OUTCOME_UNKNOWN' ? intent : null);
      const unavailableTarget = code === 'NOT_FOUND' && (intent.data.boardTarget ||
        intent.path.endsWith('/confirm') && book?.history.some(run => run.actionId === 'guiding-bolt-attack' &&
          intent.path === `${endpoint}/${run.id}/confirm`));
      if (['FORBIDDEN', 'NOT_FOUND', 'UNAUTHENTICATED'].includes(code) && !unavailableTarget) setBook(null);
      if (code === 'REVISION_CONFLICT') onCommitted();
    } finally {
      if (command.current === controller) command.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  const combatReason=combatError(error,copy===russian)||stealthError(error,copy===russian);
  const reason = combatReason || (error === 'INSPIRATION_UNAVAILABLE' || error === 'INSPIRATION_ALREADY_HELD' ? copy.inspirationUnavailable :
    error === 'HIT_DAMAGE_UNAVAILABLE' ? copy.hitDamageUnavailable : error === 'TARGET_OUT_OF_RANGE' ? copy.outOfRange : error === 'TARGET_ARMOUR_UNAVAILABLE' || error === 'NOT_FOUND' && needsArmour && pickedToken ? copy.targetUnavailable :
    error === 'OUTCOME_UNKNOWN' ? copy.unknown : error === 'REVISION_CONFLICT' ? copy.conflict
    : ['FORBIDDEN', 'NOT_FOUND', 'UNAUTHENTICATED'].includes(error) ? copy.denied
    : error.includes('RESOURCE') ? copy.insufficient : copy.failed);
  const automatic = Boolean(book?.policy.automatic && action?.automation === 'auto');
  const defaultMode = automatic ? 'apply' : action?.automation === 'calculate' ? 'calculate' : 'confirm';
  const chosenMode = mode === 'apply' && !automatic ? defaultMode : mode || defaultMode;
  const usesSpellSlot = action?.id === 'guiding-bolt-attack';
  const executionMode = usingTypedDamage ? 'confirm' : boardTarget && !usesSpellSlot ? 'calculate' : chosenMode;
  const canWardSelf = expandedDnd && action?.id === 'cast-level-one-slot' &&
    spellId === 'shield-of-faith' && chosenMode !== 'calculate';
  const shortcuts = (label: string, entries: typeof available) => entries.length > 0 && <div role="group" aria-label={label} className="sheet-action-shortcuts">
    <h4>{label}</h4>
    <div>{entries.map(entry => <button key={entry.id} type="button" className="quiet-button"
      aria-pressed={entry.id === action?.id} onClick={() => { chooseAction(entry.id); actionPicker.current?.focus(); }}>{dndActionName(entry.id, entry.label, localizedDnd)}</button>)}</div>
  </div>;
  const [customArea,setCustomArea]=useState<import('@nri/contracts/spatial').SpellTemplate['shape']|''>();
  const [areaFeet,setAreaFeet]=useState<number>();
  const autoArea=spellId==='burning-hands'?'AREA_CONE':spellId==='fog-cloud'?'AREA_CIRCLE':
    ['thunderwave','faerie-fire','entangle'].includes(spellId)?'AREA_SQUARE':'';
  const selfArea=spellId==='burning-hands'||spellId==='thunderwave';
  const template=customArea??autoArea;
  const feet=areaFeet??(selfArea?15:20);
  const [icon,setIcon] = useState(0);
  const [slot, setSlot] = useState('');
  useEffect(()=>{
    setSlot('');setPickedToken('');setAdvantage(false);setDisadvantage(false);
  },[hud?.turnVersion]);
  const conceal=hud?.stealth?.view;
  const unaware=action?.id.includes("attack")&&conceal?.total!=null&&conceal.observers.some(o=>o.id===boardTarget?.id&&!o.detected);
  const ready=Boolean(action?.attackCard&&conceal?.ready&&hud?.turn?.state&&!hud.turn.state.active);
  const ambush=ready&&boardTarget?.id===conceal?.ready&&unaware;
  const charge = action && turnInfo(hud?.turn?.state??null,copy===russian,action.id,spellId,(ready&&!boardTarget)||ambush||(action.attackCard?.reach[1]??Infinity)<=5);
  const aim = hud?.aim;
  const aiming = Boolean(slot && !charge?.reason && supportsBoardTarget && !boardTarget && !busy && !retry && !disabled);
  useEffect(() => {
    if (!aim || !aiming) return;
    aim(id => { if (id !== sourceId) { setPickedToken(id); setError(''); } });
    return () => aim(null);
  }, [aim, aiming, sourceId, slot]);
  const preview=hud?.preview;
  const reach=selectedSpell?.reach??action?.attackCard?.reach;
  const profile=action?.aimProfile;
  useEffect(()=>{
    if(charge?.reason||!preview||!slot||!sourceId||!supportsBoardTarget||!profile||busy||retry||disabled)return;
    preview({source:sourceId,selected:boardTarget?.id,normal:reach?.[0]??5,limit:reach?.[1]??5,
      ...profile,advantage:profile.advantage||advantage||Boolean(useClassicInspiration&&spendInspiration),
      disadvantage,unseen:conceal?.total!=null?conceal.observers.filter(o=>!o.detected).map(o=>o.id):[]});
    return ()=>preview(null);
  },[charge?.reason,preview,slot,sourceId,supportsBoardTarget,profile,busy,retry,disabled,boardTarget?.id,reach?.[0],reach?.[1],advantage,disadvantage,useClassicInspiration,spendInspiration,conceal]);
  const canTemplate=Boolean(selectedSpell&&autoArea&&!supportsBoardTarget&&sourceId&&!charge?.reason);
  useEffect(()=>{
    if(!canTemplate||!slot||!sourceId||!preview||!template||busy||disabled||retry)return;
    preview({source:sourceId,shape:template,feet,origin:template==='AREA_CONE'||(template==='AREA_SQUARE'&&selfArea)});
    return ()=>preview(null);
  },[canTemplate,slot,sourceId,preview,template,feet,selfArea,busy,disabled,retry]);
  const close = () => setSlot('');
  const isRu = copy === russian;
  if (hud && !slot && error && !book) return <button className="r7-retry" onClick={()=>setAttempt(n=>n+1)}>{copy.refresh}</button>;
  return <>
    {manager&&hud&&<aside className="r74-review"><PendingDamagePanel live campaign={campaign} version={refresh+attempt}
      copy={copy} disabled={disabled||busy} onCommitted={onCommitted}/></aside>}
    {hud && <BattleBar controls={hud} name={hud.name} actions={available} cards={actionCards}
      ru={isRu} translated={localizedDnd} values={hud.values} storage={'r7:'+viewerId+':'+path}
      choose={s=>{if(slot===s.id){close();return} chooseAction(s.action.id,s.card);setIcon(s.icon);setSlot(s.id)}}
      busy={disabled||busy||Boolean(retry)} current={slot} close={close} />}
    {(!hud || slot || retry) && <section key={hud ? slot : 'sheet'} className={'sheet-rule-actions'+(hud?' r7-command':'')} aria-label={copy.title}>
    {hud && <button className="r7-close" disabled={busy||Boolean(retry)} onClick={close} aria-label={isRu?'Закрыть действие':'Close action'}>×</button>}
    {hud && slot && <i aria-hidden="true" className="ed-command-art" style={paint(icon)}/>}
    {unaware&&<p className="r71-cost">{isRu?'Атака из скрытности · преимущество':'Hidden attack · advantage'}</p>}
    {ambush&&<p className="r71-cost">{isRu?'Засада · реакция':'Ambush · reaction'}</p>}
    {charge&&!ambush&&<div className="r75-charge" data-cost={charge.key}>
      <strong>{charge.label}</strong>{charge.reason&&<p className="r71-denied">{charge.reason}</p>}
      {charge.opportunity&&!charge.reason&&<small>{isRu?'Только если цель спровоцировала атаку. Уточните у мастера.':'Only if the target provoked an attack. Check with the GM.'}</small>}
    </div>}
    {hud&&canTemplate&&<div className="r74-template">
      <select aria-label={isRu?'Область 3D':'3D area'} value={template} onChange={e=>setCustomArea(e.target.value as typeof template)}>
        <option value="">{isRu?'Область 3D…':'3D area…'}</option>
        <option value="AREA_CONE">{isRu?'Конус':'Cone'}</option>
        <option value="AREA_CIRCLE">{isRu?'Круг · радиус':'Circle · radius'}</option>
        <option value="AREA_SQUARE">{isRu?'Квадрат':'Square'}</option>
      </select>
      {template&&<><select aria-label={isRu?'Размер в футах':'Size in feet'} value={feet} onChange={e=>setAreaFeet(Number(e.target.value))}>
        {[5,10,15,20,25,30,40,60].map(n=><option key={n} value={n}>{n}{isRu?' фт':' ft'}</option>)}
      </select>
      <small>{isRu?'Наведите на землю в 3D. Щелчок закрепляет или снимает шаблон. Эффекты определяет мастер.':'Aim on 3D ground. Click to pin or release. GM resolves effects.'}</small></>}
    </div>}
    {hud && aiming && <p className="r7-aim">{isRu?'Укажите цель на карте или в очереди':'Pick a target on the map or turn strip'}</p>}
    {!hud && <h3>{copy.title}</h3>}
    {error && <p role="alert">{reason} <button type="button" className="quiet-button" onClick={() => {
      setError(''); setAttempt((value) => value + 1);
    }}>{copy.refresh}</button></p>}
    {retry && <button className="button primary" disabled={busy} onClick={() => void send(retry)}>{copy.retry}</button>}
    {!book && !error && <p role="status">{copy.loading}</p>}
    {book && <>
      {!hud && book.inspiration && <div role="group" aria-label={book.inspiration.edition === '2014' ? copy.inspiration : copy.heroic}>
        <p>{book.inspiration.edition === '2014' ? copy.inspiration : copy.heroic} · {book.inspiration.available ? copy.inspirationHeld : copy.inspirationEmpty}</p>
        {manager && !book.inspiration.available && <button type="button" className="quiet-button" disabled={disabled || busy || Boolean(retry)}
          onClick={() => void send({ path: `${path}/inspiration`, method: 'POST', data: {} })}>{copy.grantInspiration}</button>}
      </div>}
      {!hud && isOfficialDnd(packageId) && hasExpandedDndRules(packageVersion) && <DndConcentrationPanel path={path} version={revision + refresh + attempt}
        ru={localizedDnd} manager={manager} disabled={disabled || busy} onCommitted={onCommitted} />}
      {!hud && manager && isOfficialDnd(packageId) && !magicOnly && <PendingDamagePanel campaign={campaign}
        version={refresh + attempt} copy={copy} disabled={disabled || busy} onCommitted={() => {
          setAttempt(value => value + 1); onCommitted();
        }} />}
      {book.conditions.length > 0 && <p>{copy.conditions} · {book.conditions.map(condition => dndConditionName(condition, localizedDnd)).join(', ')}</p>}
      {magicOnly && !action && <p>{copy.magicEmpty}</p>}
      {action && <fieldset className="rules-command" disabled={disabled || busy || Boolean(retry)}>
        {!hud && actionCards.length > 0 && <TabletopActionCards cards={actionCards} picked={selectedCard?.id ?? ''}
          choose={card => chooseAction(card.actionId, card)} ru={localizedDnd} />}
        {selectedCard ? <div className="tabletop-action-selection">
          <div className="tabletop-selection-title">
            <h4>{selectedCard.name}{selectedCard.target === 'self' && ' · ' + copy.self}</h4>
            <button type="button" className="quiet-button" onClick={() => setPickedCard('')}>{copy.manualAction}</button>
          </div>
          {selectedCard.target === 'board' && sourceIds.length === 0 && <p>{copy.noBoardSource}</p>}
        </div> : <>
          {!hud && shortcuts(copy.favorites, favoriteActions)}
          {!hud && shortcuts(copy.ready, readyActions)}
          <label className="rules-action-selector">{copy.action}<select ref={actionPicker} aria-label={copy.action} value={action.id}
            onChange={(e) => chooseAction(e.target.value)}>
            {available.map((entry) => <option value={entry.id} key={entry.id}>{dndActionName(entry.id, entry.label, localizedDnd)}</option>)}
          </select></label>
          {favoritesKey && <button type="button" className="quiet-button" aria-pressed={favorites.includes(action.id)}
            onClick={() => toggleFavorite(action.id)}>{favorites.includes(action.id) ? copy.favoriteRemove : copy.favoriteAdd}</button>}
        </>}
        {action.description && !selectedCard && !usingTypedDamage && (sourceId || !officialDnd) &&
          <p>{dndActionDescription(action.description, localizedDnd)}</p>}
        {action.d20 && <div className="sheet-d20-circumstances" role="group" aria-label={copy.circumstances}>
          <label><input type="checkbox" checked={advantage} onChange={(event) => setAdvantage(event.target.checked)} />{copy.advantage}</label>
          <label><input type="checkbox" checked={disadvantage} onChange={(event) => setDisadvantage(event.target.checked)} />{copy.disadvantage}</label>
          {advantage && disadvantage && <p role="status">{copy.cancelD20}</p>}
        </div>}
        {useClassicInspiration && <label><input type="checkbox" checked={spendInspiration}
          onChange={event => setSpendInspiration(event.target.checked)} />{copy.spendInspiration}</label>}
        {!selectedCard && action.costs.length > 0 && <p>{copy.cost} · {action.costs.map((c) => dndOptionName(c.fieldId, c.label, localizedDnd) + ' ' + c.amount).join(', ')}</p>}
        {supportsBoardTarget && sources.length > 1 && !board?.sourceTokenId && <label>{copy.source}
          <select aria-label={copy.source} value={sourceId ?? ''} onChange={event => {
            setPickedSource(event.currentTarget.value);
            setPickedToken('');
            setError('');
          }}>
            <option value="">{copy.chooseSource}</option>
            {sources.map(token => <option key={token.id} value={token.id}>{token.label}</option>)}
          </select>
        </label>}
        {supportsBoardTarget && sourceId && <label>{copy.boardTarget}<select aria-label={copy.boardTarget} value={pickedToken} onChange={event => {
          setPickedToken(event.currentTarget.value);
          setError('');
        }}>
          <option value="">{cardNeedsTarget ? copy.chooseBoardTarget : copy.manualTarget}</option>
          {boardSelectionLost && <option value={pickedToken}>{copy.targetUnavailable}</option>}
          {targetTokens.map(token => <option key={token.id} value={token.id}>{token.label}</option>)}
        </select></label>}
        {hud && boardTarget && <button type="button" className="quiet-button" onClick={()=>{setPickedToken('');setError('')}}>
          {isRu?'Выбрать другую цель':'Retarget'}
        </button>}
        {supportsBoardTarget && sourceId && board?.pick && targetTokens.length > 0 && <button type="button" className="quiet-button"
          onClick={() => board.pick?.(id => {
            if (targetTokens.some(token => token.id === id)) { setPickedToken(id); setError(''); }
          })}>{copy.pickTarget}</button>}
        {supportsTypedDamage && <label className="rules-damage-toggle"><input type="checkbox" checked={typedHealth}
          onChange={event => setTypedHealth(event.currentTarget.checked)} />{copy.typedDamage}</label>}
        {usingTypedDamage && <div className="rules-damage-components">
          {damageRows.map((row, index) => <div className="rules-damage-row" key={row.id}>
            <label>{copy.damageType}<select aria-label={`${copy.damageType} ${index + 1}`} value={row.type}
              onChange={event => changeDamage(row.id, { type: dndDamageTypeSchema.parse(event.currentTarget.value) })}>
              {dndDamageTypeSchema.options.map(type => <option value={type} key={type}>{copy === russian ? damageLabels[type] : type}</option>)}
            </select></label>
            <label>{copy.damageAmount}<input type="number" step="1" min={1} max={400}
              aria-label={`${copy.damageAmount} ${index + 1}`} value={row.amount}
              onChange={event => changeDamage(row.id, { amount: event.currentTarget.value })} /></label>
            {damageRows.length > 1 && <button type="button" className="quiet-button" aria-label={`${copy.removeDamage} ${index + 1}`}
              onClick={() => setDamageRows(rows => rows.filter(item => item.id !== row.id))}>{copy.removeDamage}</button>}
          </div>)}
          <button type="button" className="quiet-button" disabled={damageRows.length >= 8}
            onClick={() => setDamageRows(rows => [...rows, emptyDamage(++damageSequence.current)])}>{copy.addDamage}</button>
          <p>{copy.damageReview}</p>
        </div>}
        {((needsArmour && !pickedToken && !cardNeedsTarget) || (needsHealth && !usingTypedDamage)) && <label>{needsArmour ? copy.armourClass : copy.healthChange}
          <input type="number" step="1" min={needsArmour ? 0 : -400} max={needsArmour ? 50 : 400}
            aria-label={needsArmour ? copy.armourClass : copy.healthChange}
            value={manualDifficulty} onChange={(e) => setManualDifficulty(e.target.value)} />
        </label>}
        {action.spells && !selectedCard && <label>{copy.spell}
          <select aria-label={copy.spell} value={validSpell ? spellId : ''} onChange={(e) => { setCustomArea(undefined); setAreaFeet(undefined); setSpellId(e.target.value); setWardSelf(false); }}>
            <option value="">{copy.chooseSpell}</option>
            {action.spells.map(spell => <option key={spell.id} value={spell.id}>{dndOptionName(spell.id, spell.label, localizedDnd)}</option>)}
          </select>
        </label>}
        {canWardSelf && !selectedCard && <label><input type="checkbox" checked={wardSelf} onChange={event => setWardSelf(event.target.checked)} />{copy.wardSelf}</label>}
        {targetField && <label>{copy.target}<select value={targetId} onChange={(e) => setTargetId(e.target.value)}>
          <option value="">{copy.choose}</option>{cards.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}
        </select>{next && <button type="button" onClick={() => setPage(next)}>{copy.more}</button>}</label>}
        {!action.d20 && !selectedCard && !usingTypedDamage && <label>{copy.mode}<select aria-label={copy.mode} value={chosenMode} onChange={(e) => setMode(e.target.value)}>
          <option value="calculate">{copy.calculate}</option>
          {action.automation !== 'calculate' && <option value="confirm">{copy.confirm}</option>}
          {automatic && <option value="apply">{copy.apply}</option>}
        </select></label>}
        <button type="button" className="button primary" disabled={Boolean(charge?.reason||hud?.turn?.pending||charge?.opportunity&&!boardTarget) || boardSelectionLost || cardNeedsTarget && !boardTarget || Boolean(targetField && !target) || !validDifficulty || !validSpell}
          onClick={() => void send({ path: endpoint, method: 'POST', data: { actionId: action.id, expectedRevision: revision,
            mode: executionMode,
            ...(ambush?{ambush:true}:charge?.opportunity?{opportunity:true}:{}),
            ...(hud?.turn?.state&&{turnStamp:{entryId:hud.turn.state.entryId,turn:hud.turn.state.turn,version:hud.turn.state.version}}),
            ...(action.d20 && { d20: { advantage, disadvantage } }),
            ...(useClassicInspiration && spendInspiration && { spendInspiration: true }),
            ...(boardTarget && board && sourceId ? { boardTarget: { sceneId: board.sceneId, sourceTokenId: sourceId, targetTokenId: boardTarget.id } } :
              usingTypedDamage && damageRequest.success ? { damageComponents: damageRequest.data } : action.manualDifficulty ? { difficulty: difficultyValue } : {}),
            ...(action.spells && { spellId }),
            ...(canWardSelf && wardSelf && { concentrationTarget: 'self' }),
            ...(targetField && target && { targetCharacterId: target.id, expectedTargetRevision: target.revision }) } })}>
          {charge?.opportunity&&!ambush?(isRu?'Использовать реакцию':'Use reaction'):selectedCard?.target === 'board' ? copy.rollAttack : selectedCard ? copy.castSpell : copy.execute}
        </button>
        {action.description && !selectedCard && !usingTypedDamage && !sourceId && officialDnd &&
          <details className="dnd-action-help"><summary>{copy === russian ? 'Как работает действие' : 'How this action works'}</summary>
            <p>{dndActionDescription(action.description, localizedDnd)}</p>
          </details>}
      </fieldset>}
      {!hud && manager && <details><summary>{copy.policy}</summary><form key={book.policy.revision} onSubmit={(event) => {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        void send({ path: campaign + '/rule-policy', method: 'PUT', data: { expectedRevision: book.policy.revision,
          automatic: fields.has('automatic'), difficulty: Number(fields.get('difficulty')) } });
      }}><fieldset disabled={disabled || busy || Boolean(retry)}>
        <label><input type="checkbox" name="automatic" defaultChecked={book.policy.automatic} />{copy.automatic}</label>
        <label>{copy.difficulty}<input type="number" step="1" name="difficulty" required defaultValue={book.policy.difficulty ?? 0} /></label>
        <button className="button secondary">{copy.save}</button>
      </fieldset></form></details>}
      {isOfficialDnd(packageId) ? <details className="sheet-action-journal" open={journalOpen}
        onToggle={event => setJournalOpen(event.currentTarget.open)}><summary>{copy.journal}</summary>{journal()}</details>
        : <><h4>{copy.journal}</h4>{journal()}</>}
    </>}
  </section>}
  </>;

  function journal() {
    if (!book) return null;
    return <>
      {!book.history.length && <p className="muted">{copy.empty}</p>}
      {book.history.map((run) => <article key={run.id}><strong>{dndActionName(run.actionId, run.label, localizedDnd)}</strong><p>{dndRunSummary(run, copy === russian)}</p>
        {run.rolls.length > 0 && <p>{copy.rolls} · {run.rolls.map((roll) => 'D' + roll.sides + ' → ' + roll.value).join(', ')}</p>}
        {run.inspiration && <p>{copy.inspirationSpent}{run.inspiration.edition === '2024' &&
          ` · ${run.inspiration.original.value} → ${run.rolls[run.inspiration.dieIndex]?.value}`}</p>}
        {book.inspiration?.edition === '2024' && book.inspiration.available && run.heroicReroll && run.id === book.history[0]?.id &&
          run.expectedRevision === revision && (!run.hitDamage || run.hitDamage.status === 'ready') && run.rolls.map((die, index) =>
            <button type="button" className="quiet-button" key={index} disabled={disabled || busy || Boolean(retry)}
              onClick={() => void send({ path: `${endpoint}/${run.id}/heroic-reroll`, method: 'POST', data: { dieIndex: index, expectedRevision: revision } })}>
              {copy.rerollDie} {index + 1} · {copy === russian ? 'к' : 'D'}{die.sides} ({die.value})</button>)}
        {run.d20 && (run.d20.advantage || run.d20.disadvantage) && <p>
          {run.d20.advantage && run.d20.disadvantage ? copy.cancelD20 : run.d20.advantage ? copy.advantage : copy.disadvantage}
        </p>}
        {run.messages.map((message, index) => <p key={index}>{message}</p>)}
        {run.hitDamage && <p>{copy.hitDamageStatus[run.hitDamage.status]}
          {run.hitDamage.rolls.length > 0 && ` · ${run.hitDamage.rolls.map(({ sides, value }) => `D${sides} → ${value}`).join(', ')}`}
        </p>}
        {run.hitDamage?.status === 'ready' && run.status !== 'pending' && <button className="button secondary" type="button" disabled={disabled || busy || Boolean(retry)}
          onClick={() => void send({ path: `${endpoint}/${run.id}/hit-damage`, method: 'POST', data: {} })}>{copy.rollHitDamage}</button>}
        {run.status === 'pending' && <button className="button secondary" disabled={disabled || busy || Boolean(retry)}
          onClick={() => void send({ path: endpoint + '/' + run.id + '/confirm', method: 'POST',
            data: { expectedRevision: run.expectedRevision } })}>{copy.accept}</button>}
        {manager && <button className="quiet-button" type="button" disabled={busy}
          onClick={() => void verify(run.id)}>{copy.replay}</button>}
        {manager && replay?.run.id === run.id && <details open>
          <summary>{copy.verified}</summary>
          <p>{run.pin.packageId} · {run.pin.version} · {copy.score} {replay.result.score}</p>
          {replay.damage && <ul aria-label={copy.typedDamage}>{replay.damage.breakdown.map(item =>
            <li key={item.type}>{copy === russian ? damageLabels[item.type] : item.type} · {item.original} → {item.applied}</li>)}</ul>}
          <ol aria-label={copy.trace}>{replay.result.trace.map((item, index) =>
            <li key={index}>{item.op} {item.fieldId} → {String(item.value)}</li>)}</ol>
        </details>}
      </article>)}
    </>;
  }
}

function PendingDamagePanel({ live, campaign, version, copy, disabled, onCommitted }: {
  live?:boolean; campaign: string; version: number; copy: typeof english; disabled: boolean; onCommitted: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<PendingHitDamage['items'] | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);
  const inFlight = useRef(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open&&!live) return;
    const controller = new AbortController();
    void api(campaign + '/hit-damage', { signal: controller.signal }).then(value => {
      if (!controller.signal.aborted) setItems(pendingHitDamageSchema.parse(value).items);
    }).catch((reason: Error) => { if (!controller.signal.aborted) { setItems(null); setError(reason.message); } });
    return () => controller.abort();
  }, [campaign, open, live, version, reload]);

  async function decide(item: PendingHitDamage['items'][number], decision: HitDamageDecision) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    try {
      ruleRunResponseSchema.parse(await api(`${campaign}/characters/${item.sourceId}/rule-actions/${item.runId}/hit-damage/decision`, {
        method: 'POST', body: JSON.stringify(decision), recoverable: true,
      }));
      setItems(current => current?.filter(row => row.runId !== item.runId) ?? null);
      onCommitted();
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  return <details onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{copy.hitDamage}{live&&items?.length? " · "+items.length:""}</summary>
    {open && <div role="group" aria-label={copy.hitDamage}>
      <button className="quiet-button" type="button" onClick={() => { setError(''); setReload(value => value + 1); }}>{copy.refresh}</button>
      {error && <p role="alert">{error === 'REVISION_CONFLICT' ? copy.conflict : error === 'OUTCOME_UNKNOWN' ? copy.unknown :
        error === 'HIT_DAMAGE_UNAVAILABLE' ? copy.hitDamageUnavailable : copy.failed}</p>}
      {items?.length === 0 && <p>{copy.noHitDamage}</p>}
      {items?.map(item => <PendingDamageForm key={`${item.runId}:${item.expectedRevision}`} item={item} copy={copy}
        disabled={disabled || busy} onDecision={decision => void decide(item, decision)} />)}
    </div>}
  </details>;
}

function PendingDamageForm({ item, copy, disabled, onDecision }: {
  item: PendingHitDamage['items'][number]; copy: typeof english; disabled: boolean; onDecision: (decision: HitDamageDecision) => void;
}) {
  const [rows, setRows] = useState<DamageRow[]>(() => item.damage.components.length
    ? item.damage.components.map(({ type, amount }, id) => ({ id, type, amount: String(amount) })) : [emptyDamage(0)]);
  const sequence = useRef(rows.length);
  const parsed = dndDamageComponentsSchema.safeParse(rows.map(({ type, amount }) => ({ type, amount: Number(amount) })));
  function update(id: number, patch: Partial<DamageRow>) {
    setRows(current => current.map(row => row.id === id ? { ...row, ...patch } : row));
  }
  return <form onSubmit={event => {
    event.preventDefault();
    if (parsed.success) onDecision({ decision: 'apply', expectedRevision: item.expectedRevision, components: parsed.data });
  }}>
    <fieldset disabled={disabled}>
      <legend>{item.source} → {item.target}</legend>
      <p>{item.spellId?dndOptionName(item.spellId,item.action,copy===russian):item.action} · {item.damage.rolls.map(({ sides, value }) => `D${sides} → ${value}`).join(', ')}</p>
      {rows.map(({ id, type, amount }, index) => <div className="rules-damage-row" key={id}>
        <label>{copy.damageType}<select aria-label={`${copy.damageType} ${index + 1}`} value={type}
          onChange={event => update(id, { type: dndDamageTypeSchema.parse(event.target.value) })}>
          {dndDamageTypeSchema.options.map(value => <option key={value} value={value}>{copy === russian ? damageLabels[value] : value}</option>)}
        </select></label>
        <label>{copy.damageAmount}<input aria-label={`${copy.damageAmount} ${index + 1}`} type="number" min={1} max={400}
          value={amount} onChange={event => update(id, { amount: event.target.value })} /></label>
        {rows.length > 1 && <button type="button" className="quiet-button" onClick={() => setRows(current => current.filter(row => row.id !== id))}>{copy.removeDamage}</button>}
      </div>)}
      <button type="button" className="quiet-button" disabled={rows.length >= 8} onClick={() => setRows(current => [...current, emptyDamage(sequence.current++)])}>{copy.addDamage}</button>
      <button type="submit" className="button secondary" disabled={!parsed.success}>{copy.approveHitDamage}</button>
      <button type="button" className="quiet-button" onClick={() => onDecision({ decision: 'dismiss' })}>{copy.dismissHitDamage}</button>
    </fieldset>
  </form>;
}
