import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { Socket } from 'socket.io-client';
import {
  characterPersistenceResponses, type CharacterSheetView, type UpdateCharacterSheet,
} from '@nri/contracts/character-persistence';
import type { CharacterState } from '@nri/contracts/characters';
import { dndExecutionVersion, hasDndFighterProgression } from '@nri/contracts/dnd';
import { readDndLevelOneProfile } from '@nri/contracts/dnd-level-one';
import { api } from '../../services/api';
import type { Member } from '../tabletop/models';
import {sheetProfileSchema,type SheetProfile} from '@nri/contracts/sheet-profile';
import {InventoryPanel} from './InventoryPanel';
import {SheetFolio} from './SheetFolio';
import { CharacterRuleActions } from './CharacterRuleActions';
import type { BoardActionTargets } from './boardActionTargets';
import { DndAdvancementPanel } from './DndAdvancementPanel';
import { CharacterAdmissions, PersonalTemplates } from './CharacterWorkflow';
import { collectSheetValues, SheetGroups } from './CharacterFields';
import { characterMessage, english, russian, type CharacterCopy as Copy } from './characterCopy';
import { InstrumentIcon } from '../experience/InstrumentIcon';
import { DndSheetMagic, DndSheetReadout, DndSheetResources, SheetIdentity, SheetModePicker, useSheetMode } from './SheetPresentation';
import { isOfficialDnd } from './dndPresentationCopy';
import './characterStudio.css';

type Cards = ReturnType<typeof characterPersistenceResponses.characters.parse>;
type SheetMutation = UpdateCharacterSheet | { expectedRevision: number; ownerUserId: string | null } | { expectedRevision: number; archived: boolean };

function changedSheet(sheet: CharacterSheetView, fields: FormData): UpdateCharacterSheet | null {
  const { character, form, canEditName } = sheet;
  const name = canEditName ? String(fields.get('_characterName') ?? '').trim() : character.name;
  const values: CharacterState['values'] = {};
  for (const [id, value] of Object.entries(collectSheetValues(form, fields))) if (value !== character.values[id]) values[id] = value;
  const patch: UpdateCharacterSheet = { expectedRevision: character.revision };
  if (name !== character.name) patch.name = name;
  if (Object.keys(values).length) patch.values = values;
  return patch.name !== undefined || patch.values ? patch : null;
}

type SheetTab = 'sheet' | 'inventory' | 'equipment' | 'magic' | 'profile';
function CampaignSheet({ path, campaignId, compact, copy, onBack, externalRefresh, managerMembers, portraitAssetId, initialTab, viewerId, embedded, onOpenFull, board }: {
  path: string; campaignId:string; compact: boolean; copy: Copy; onBack: () => void; externalRefresh: number; managerMembers: Member[] | null;
  portraitAssetId: string | null;
  initialTab: SheetTab;
  viewerId?: string | undefined;
  embedded: boolean;
  board?: BoardActionTargets | undefined;
  onOpenFull?: ((characterId: string) => void) | undefined;
}) {
  const ru=copy===russian;
  const editorMode = useSheetMode(viewerId);
  const [requestedAction, setRequestedAction] = useState<{ id: string; sequence: number }>();
  const [tab,setTab]=useState<SheetTab>(initialTab);
  const [editing, setEditing] = useState(false);
  const [profile,setProfile]=useState<SheetProfile|null>(null);
  const [profileError,setProfileError]=useState('');
  useEffect(()=>{
    const c=new AbortController();
    void api(path+'/profile',{signal:c.signal}).then(v=>{if(!c.signal.aborted){setProfile(sheetProfileSchema.parse(v));setProfileError('');}})
      .catch(e=>{if(!c.signal.aborted){setProfile(null);setProfileError(e.message);}});return()=>c.abort();
  },[path,externalRefresh]);
  const [sheet, setSheet] = useState<CharacterSheetView | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [changed, setChanged] = useState(false);
  const [pending, setPending] = useState<{ endpoint: string; patch: SheetMutation } | null>(null);
  const [saving, setSaving] = useState(false);
  const request = useRef<AbortController | null>(null);
  const lastLoadAttempt = useRef(-1);
  const dirty = useRef(false);
  const sheetRoot = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    const externalOnly = lastLoadAttempt.current === loadAttempt;
    lastLoadAttempt.current = loadAttempt;
    if (!externalOnly) setLoading(true);
    void api<unknown>(path + '/sheet', { signal: controller.signal }).then((result) => {
      if (controller.signal.aborted) return;
      const current = characterPersistenceResponses.sheet.parse(result);
      // Recheck access even with a draft open. Preserve the draft's original revision for a deliberate save.
      if (!externalOnly || !dirty.current || !current.canEditName) {
        setSheet(current);
        dirty.current = false;
        setChanged(false);
      }
    }).catch((cause: Error) => {
      if (controller.signal.aborted) return;
      if (!externalOnly || ['FORBIDDEN', 'NOT_FOUND', 'UNAUTHENTICATED'].includes(cause.message)) {
        setSheet(null);
        setPending(null);
        setSaved(false);
        dirty.current = false;
      }
      setError(cause.message);
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [path, loadAttempt, externalRefresh]);
  useEffect(() => () => request.current?.abort(), []);

  function reload() {
    dirty.current = false;
    setChanged(false);
    setError('');
    setSaved(false);
    setLoadAttempt((attempt) => attempt + 1);
  }

  async function save(patch: SheetMutation, endpoint = path) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setSaving(true);
    setSaved(false);
    setError('');
    try {
      const { character } = characterPersistenceResponses.character.parse(await api<unknown>(endpoint, {
        method: 'PATCH', recoverable: true, signal: controller.signal, body: JSON.stringify(patch),
      }));
      if (controller.signal.aborted) return;
      setSheet((current) => current && { ...current, character });
      dirty.current = false;
      setChanged(false);
      setPending(null);
      setSaved(true);
      // Re-read both edit permissions and the authoritative revision after a replay.
      setLoadAttempt((attempt) => attempt + 1);
    } catch (cause) {
      if (controller.signal.aborted) return;
      const reason = (cause as Error).message;
      setError(reason);
      setPending(reason === 'OUTCOME_UNKNOWN' ? { endpoint, patch } : null);
      if (reason === 'REVISION_CONFLICT') {
        dirty.current = false;
        setChanged(false);
        setLoadAttempt((attempt) => attempt + 1);
      }
      if (['FORBIDDEN', 'NOT_FOUND', 'UNAUTHENTICATED'].includes(reason)) setSheet(null);
    } finally {
      if (request.current === controller) request.current = null;
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sheet || saving || loading || pending) return;
    const patch = changedSheet(sheet, new FormData(event.currentTarget));
    if (patch) void save(patch);
    else { dirty.current = false; setChanged(false); }
  }

  function leave() {
    return !sheetRoot.current?.querySelector('[data-workspace-dirty="true"]') || window.confirm(ru
      ? 'Закрыть лист и потерять несохранённые изменения?' : 'Close the sheet and discard unsaved changes?');
  }

  const dnd = isOfficialDnd(sheet?.character.pin.packageId);
  const blocked = changed || saving || loading || Boolean(pending);
  const playTab = tab === 'sheet' || tab === 'magic';
  const identity = sheet && <SheetIdentity name={sheet.character.name}
    caption={`${dnd ? '' : sheet.form.label + ' · '}${copy[sheet.character.kind]}${sheet.character.archivedAt ? ' · ' + copy.archived : ''}`}
    portrait={profile?.portrait ?? (portraitAssetId ? '/api/assets/' + portraitAssetId + '?variant=thumbnail' : null)}
    packageId={sheet.character.pin.packageId} packageVersion={sheet.character.pin.version}
    values={sheet.character.values} derived={sheet.character.derived} ru={ru} showSpellSlots={!dnd || !playTab || editing || blocked} />;
  const actions = sheet?.character.pin.formatVersion === 2 && !sheet.character.archivedAt &&
    <CharacterRuleActions path={path} revision={sheet.character.revision} manager={Boolean(managerMembers)} requestedAction={requestedAction}
      packageId={sheet.character.pin.packageId} packageVersion={sheet.character.pin.version}
      disabled={blocked} refresh={externalRefresh} viewerId={viewerId} magicOnly={tab === 'magic'} board={board}
      onCommitted={() => setLoadAttempt((attempt) => attempt + 1)} />;
  const magic = sheet && dnd && !blocked && <DndSheetMagic values={sheet.character.values}
    packageId={sheet.character.pin.packageId} packageVersion={sheet.character.pin.version} ru={ru}
    summary={tab !== 'magic'} onOpen={() => { setEditing(false); setTab('magic'); }} />;
  const tabs: readonly (readonly [SheetTab, string])[] = [
    ['sheet', ru ? 'Лист' : 'Sheet'], ['inventory', ru ? 'Инвентарь' : 'Inventory'], ['equipment', ru ? 'Экипировка' : 'Equipment'],
    ['magic', ru ? 'Заклинания' : 'Spells'], ['profile', ru ? 'Биография' : 'Profile'],
  ];

  return <div className="shared-character-sheet" data-sheet-mode={editorMode.mode} data-dnd-sheet={dnd} ref={sheetRoot}>
    {error && <p className="form-error" role="alert">{characterMessage(error, copy)}</p>}
    {error && !sheet && !loading && <button type="button" className="quiet-button" onClick={reload}>{copy.reload}</button>}
    {saved && <p className="character-studio-status" role="status">{copy.saved}</p>}
    {loading && !sheet && <p className="muted" role="status">{copy.loadingSheet}</p>}
    {sheet && <>
      <div className="sheet-toolbar">
        {embedded && <button type="button" className="quiet-button" onClick={() => { if (leave()) onBack(); }} disabled={saving}>← {copy.back}</button>}
        <SheetModePicker {...editorMode} ru={ru} />
        <nav aria-label={ru ? 'Разделы листа' : 'Sheet sections'} className="pack-tabs">
          {tabs.filter(([id]) => id !== 'magic' || dnd && sheet.character.pin.formatVersion === 2)
            .map(([id, label]) => <button type="button" key={id} aria-pressed={tab === id} disabled={changed || saving || Boolean(pending)}
              onClick={() => { if (id === 'magic') setEditing(false); setTab(id); }}>{label}</button>)}
        </nav>
        <div className="sheet-toolbar-actions">
          {dnd && tab === 'sheet' && <button type="button" className="quiet-button sheet-edit-toggle" aria-expanded={editing}
            onClick={() => setEditing(value => !value)}>{editing ? (ru ? 'К игровому листу' : 'Back to play sheet') : (ru ? 'Редактировать лист' : 'Edit sheet')}</button>}
          {!pending && <button type="button" className="quiet-button" onClick={reload} disabled={loading || saving}>{copy.reload}</button>}
          {embedded && onOpenFull && <button type="button" className="quiet-button" onClick={() => onOpenFull(sheet.character.id)}>
            {ru ? 'Открыть полный лист' : 'Open full sheet'}</button>}
        </div>
      </div>
      {(!dnd || !playTab || editing) && identity}
    </>}
    {sheet&&(tab==='inventory'||tab==='equipment')&&<InventoryPanel key={sheet.character.id} characterId={sheet.character.id} campaignId={campaignId}
      manager={!!managerMembers} packageId={sheet.character.pin.packageId} equipment={tab==='equipment'} onChange={()=>setLoadAttempt(n=>n+1)}/>}
    {sheet && <div hidden={tab !== 'profile'}>{profile ? <SheetFolio key={sheet.character.id} path={path}
      profile={profile} ru={ru} saved={setProfile} archived={!!sheet.character.archivedAt} /> : <p role="status">{profileError || (ru ? 'Загрузка…' : 'Loading…')}</p>}</div>}
    <div hidden={!playTab}>
    {sheet && dnd && <>
      <div hidden={editing}>
        {tab === 'sheet' && typeof sheet.character.values.level === 'number' &&
          sheet.character.kind === 'PC' && !sheet.character.archivedAt && hasDndFighterProgression(sheet.character.pin.version) &&
          readDndLevelOneProfile(sheet.character.values)?.classId === 'fighter' &&
          <DndAdvancementPanel key={sheet.character.id} path={path} revision={sheet.character.revision}
            level={sheet.character.values.level} execution={sheet.character.pin.version === dndExecutionVersion} manager={Boolean(managerMembers)} disabled={blocked} ru={ru} onChange={() => setLoadAttempt(value => value + 1)}
            onSurge={() => setRequestedAction(current => ({ id: 'action-surge', sequence: (current?.sequence ?? 0) + 1 }))} />}
        <DndSheetReadout values={sheet.character.values} derived={sheet.character.derived} ru={ru}
          mode={editorMode.mode} identity={identity} actions={actions} magic={magic} magicOnly={tab === 'magic'}
          resources={<DndSheetResources values={sheet.character.values} ru={ru} />}
          onAction={blocked || sheet.character.archivedAt ? undefined
            : id => setRequestedAction(current => ({ id, sequence: (current?.sequence ?? 0) + 1 }))} />
        {changed && <p role="status">{ru ? 'Сначала сохраните изменения на листе.' : 'Save your sheet changes first.'}</p>}
      </div>
    </>}
    <div hidden={dnd && !editing}>
    {sheet && <form data-columns={profile?.columns??1} data-workspace-dirty={changed} key={sheet.character.revision} className="character-studio-sheet" onSubmit={submit}
      onChange={() => { dirty.current = true; setChanged(true); setSaved(false); }}>
      <fieldset disabled={loading || saving || Boolean(pending)}>
        {sheet.canEditName
          ? <label className="character-studio-name">{copy.name}
            <input name="_characterName" defaultValue={sheet.character.name} maxLength={80} required />
          </label>
          : null}
        <SheetGroups preserveInputs form={sheet.form} values={sheet.character.values} derived={sheet.character.derived} compact={compact} copy={copy} />
      </fieldset>
      {pending
        ? <button type="button" className="button primary" disabled={saving} onClick={() => void save(pending.patch, pending.endpoint)}>{copy.retry}</button>
        : (sheet.canEditName || sheet.form.fields.some(({ editable }) => editable)) &&
          <button type="submit" className="button primary" disabled={!changed || loading || saving}>{copy.save}</button>}
    </form>}
    {!dnd && actions}
    {sheet && managerMembers && <div className="character-studio-navigation">
      {sheet.character.kind === 'PC' && <form key={sheet.character.revision} className="character-owner-controls" onSubmit={(event) => {
        event.preventDefault();
        const ownerUserId = String(new FormData(event.currentTarget).get('ownerUserId') ?? '') || null;
        if (ownerUserId !== sheet.character.ownerUserId) {
          void save({ expectedRevision: sheet.character.revision, ownerUserId }, path + '/owner');
        }
      }}>
        <label>{copy.characterOwner}<select name="ownerUserId" defaultValue={sheet.character.ownerUserId ?? ''}>
          <option value="">{copy.noOwner}</option>
          {managerMembers.map((member) => <option value={member.userId} key={member.userId}>{member.displayName}</option>)}
        </select></label>
        <button type="submit" className="button secondary" disabled={loading || saving || changed || Boolean(pending)}>{copy.changeOwner}</button>
      </form>}
      <button type="button" className="button secondary" disabled={loading || saving || changed || Boolean(pending)}
        onClick={() => void save({ expectedRevision: sheet.character.revision, archived: !sheet.character.archivedAt }, path + '/archive')}>
        {sheet.character.archivedAt ? copy.restoreSheet : copy.archiveSheet}
      </button>
    </div>}
    </div>
    </div>
  </div>;
}

export function CharacterStudio({ campaignId, connected, canManage = false, owner = false, socket, initialCharacterId, members, compact, initialSection, portraitAssetId, onClose, embedded = false, initialTab = 'sheet', viewerId, placementTokenId, onOpenFull, board }: {
  campaignId: string; connected: boolean; canManage?: boolean; owner?: boolean; socket?: Socket; initialCharacterId: string | null;
  members: Member[]; onClose: () => void;
  compact: boolean; initialSection: 'characters' | 'admissions'; portraitAssetId: string | null; embedded?: boolean; initialTab?: SheetTab;
  viewerId?: string | undefined;
  placementTokenId?: string | null | undefined;
  board?: BoardActionTargets | undefined;
  onOpenFull?: ((characterId: string) => void) | undefined;
}) {
  const { i18n } = useTranslation();
  const copy = i18n.resolvedLanguage?.startsWith('ru') ? russian : english;
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [section, setSection] = useState<'characters' | 'library' | 'admissions'>(initialSection);
  const [compactMode, setCompactMode] = useState(compact);
  const [selected, setSelected] = useState(initialCharacterId);
  const [placedSheet, setPlacedSheet] = useState<string>();
  const [page, setPage] = useState<Cards | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(connected);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const base = `/api/campaigns/${campaignId}/characters`;
  const leaveDialog = () => !dialog.current?.querySelector('[data-workspace-dirty="true"]') || window.confirm(copy === russian
    ? 'Закрыть лист и потерять несохранённые изменения?' : 'Close the sheet and discard unsaved changes?');
  const closeStudio = () => { if (leaveDialog()) onClose(); };

  useEffect(() => {
    if (!placementTokenId || !connected || initialCharacterId || initialSection !== 'characters') return;
    const request = new AbortController();
    void api(`/api/campaigns/${campaignId}/tokens/${placementTokenId}/character`, { signal: request.signal }).then(value => {
      if (request.signal.aborted) return;
      const { sheet } = characterPersistenceResponses.tokenCharacter.parse(value);
      if (sheet && !document.querySelector('.tabletop-embedded-sheet [data-workspace-dirty="true"]')) {
        setPlacedSheet(sheet.character.id);
        setSelected(current => embedded ? sheet.character.id : current ?? sheet.character.id);
      }
    }).catch(() => { /* Keep the authorized sheet list available if the linked placement goes away. */ });
    return () => request.abort();
  }, [campaignId, connected, embedded, initialCharacterId, initialSection, placementTokenId, refresh]);

  useEffect(() => {
    const panel = dialog.current;
    panel?.showModal();
    return () => panel?.close();
  }, []);
  useEffect(() => {
    if (!connected || !socket) return;
    const invalidate = (event: { campaignId: string }) => {
      if (event.campaignId === campaignId) setRefresh((attempt) => attempt + 1);
    };
    socket.on('character:changed', invalidate);
    return () => { socket.off('character:changed', invalidate); };
  }, [campaignId, connected, socket]);

  useEffect(() => {
    if (!connected || selected || section !== 'characters') return;
    const controller = new AbortController();
    setLoading(true);
    setError('');
    void api<unknown>(cursor ? base + '?cursor=' + encodeURIComponent(cursor) : base, {
      signal: controller.signal,
    }).then((result) => {
      if (controller.signal.aborted) return;
      const next = characterPersistenceResponses.characters.parse(result);
      setPage((previous) => !cursor || !previous ? next : {
        items: [...previous.items.filter((item) => !next.items.some(({ id }) => id === item.id)), ...next.items],
        nextCursor: next.nextCursor,
      });
    }).catch((cause: Error) => {
      if (controller.signal.aborted) return;
      setError(cause.message);
      if (!cursor || ['UNAUTHENTICATED', 'NOT_FOUND', 'FORBIDDEN'].includes(cause.message)) setPage(null);
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [base, connected, cursor, refresh, section, selected]);

  useEffect(() => {
    if (connected) return;
    setCursor(null);
    setPage(null);
  }, [connected]);

  const navigation = connected && !embedded && <nav className="character-studio-navigation" aria-label={copy.title}>
    <button type="button" className="quiet-button" aria-pressed={section === 'characters'}
      onClick={() => { if (leaveDialog()) { setSelected(null); setCursor(null); setSection('characters'); } }}>{copy.back}</button>
    <button type="button" className="quiet-button" aria-pressed={section === 'library'} onClick={() => { if (section !== 'library' && leaveDialog()) setSection('library'); }}>{copy.library}</button>
    <button type="button" className="quiet-button" aria-pressed={section === 'admissions'} onClick={() => { if (section !== 'admissions' && leaveDialog()) setSection('admissions'); }}>{copy.admissions}</button>
  </nav>;
  const sheetSelected = section === 'characters' && Boolean(selected);
  const contents = <>
    <header>
      <h2 id={titleId}><InstrumentIcon name="sheet" /> {copy.title}</h2>
      {sheetSelected && navigation}
      <button type="button" className="quiet-button studio-density" aria-pressed={compactMode}
        onClick={() => setCompactMode((value) => !value)}>{compactMode ? copy.expanded : copy.compact}</button>
      {!embedded && <button type="button" className="quiet-button" aria-label={copy.close} onClick={closeStudio}>×</button>}
    </header>
    {!sheetSelected && navigation}
    {!connected
      ? <p className="muted" role="status">{copy.reconnect}</p>
      : section === 'library'
        ? <PersonalTemplates campaignId={campaignId} canManage={canManage} copy={copy} viewerId={viewerId} />
        : section === 'admissions'
          ? <CharacterAdmissions campaignId={campaignId} canManage={canManage} owner={owner} copy={copy}
            onOpen={(id) => { setSelected(id); setSection('characters'); }} />
      : selected
        ? <CampaignSheet campaignId={campaignId} compact={compactMode} key={selected} path={base + '/' + selected} copy={copy} externalRefresh={refresh} managerMembers={canManage ? members : null}
          portraitAssetId={selected === (initialCharacterId ?? placedSheet) ? portraitAssetId : null} initialTab={initialTab} viewerId={viewerId}
          embedded={embedded} onOpenFull={onOpenFull} board={board}
          onBack={() => { setPage(null); setCursor(null); setSelected(null); }} />
        : <>
          {error && <div className="character-studio-navigation">
            <p className="form-error" role="alert">{characterMessage(error, copy)}</p>
            <button type="button" className="quiet-button" onClick={() => setRefresh((attempt) => attempt + 1)}>{copy.reload}</button>
          </div>}
          {loading && !page && <p className="muted" role="status">{copy.loading}</p>}
          {page?.items.length === 0 && <p className="muted">{copy.empty}</p>}
          {page && page.items.length > 0 && <ul className="character-studio-list">
            {page.items.map((character) => <li key={character.id}>
              <button type="button" className="button secondary" onClick={() => setSelected(character.id)}>
                <i className="studio-monogram" aria-hidden="true">{Array.from(character.name)[0]}</i>
                <strong>{character.name}</strong><span>{copy[character.kind]}{character.archivedAt ? ' · ' + copy.archived : ''}</span>
              </button>
            </li>)}
          </ul>}
          {page?.nextCursor && <button type="button" className="button secondary" disabled={loading}
            onClick={() => setCursor(page.nextCursor)}>{copy.more}</button>}
        </>}
  </>;
  if (embedded) return <section className="character-studio-dialog tabletop-embedded-sheet"
    data-compact={compactMode} aria-labelledby={titleId}>{contents}</section>;
  return <dialog ref={dialog} className="character-studio-dialog" data-compact={compactMode} aria-labelledby={titleId}
    onCancel={(event) => { event.preventDefault(); closeStudio(); }}>{contents}</dialog>;
}
