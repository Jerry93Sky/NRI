import { useEffect, useId, useRef, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { Socket } from 'socket.io-client';
import {
  characterPersistenceResponses, type CharacterSheetView, type UpdateCharacterSheet,
} from '@nri/contracts/character-persistence';
import type { CharacterState } from '@nri/contracts/characters';
import { api } from '../../services/api';
import type { Member } from '../tabletop/models';
import { CharacterAdmissions, PersonalTemplates } from './CharacterWorkflow';
import { collectSheetValues, SheetField } from './CharacterFields';
import { characterMessage, english, russian, type CharacterCopy as Copy } from './characterCopy';
import { InstrumentIcon } from '../experience/InstrumentIcon';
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

function CampaignSheet({ path, copy, onBack, externalRefresh, managerMembers, portraitAssetId }: {
  path: string; copy: Copy; onBack: () => void; externalRefresh: number; managerMembers: Member[] | null;
  portraitAssetId: string | null;
}) {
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

  return <>
    <div className="character-studio-navigation">
      <button type="button" className="quiet-button" onClick={onBack} disabled={saving}>← {copy.back}</button>
      {!pending && <button type="button" className="quiet-button" onClick={reload} disabled={loading || saving}>{copy.reload}</button>}
    </div>
    {error && <p className="form-error" role="alert">{characterMessage(error, copy)}</p>}
    {saved && <p className="character-studio-status" role="status">{copy.saved}</p>}
    {loading && !sheet && <p className="muted" role="status">{copy.loadingSheet}</p>}
    {sheet && <form key={sheet.character.revision} className="character-studio-sheet" onSubmit={submit}
      onChange={() => { dirty.current = true; setChanged(true); setSaved(false); }}>
      <div className="character-studio-caption" data-package={sheet.character.pin.packageId}>
        {portraitAssetId && <img className="sheet-portrait" src={'/api/assets/' + portraitAssetId + '?variant=thumbnail'} alt="" />}
        <div><h3>{sheet.character.name}</h3>
          <span>{sheet.form.label} · {copy[sheet.character.kind]}{sheet.character.archivedAt ? ' · ' + copy.archived : ''}</span>
        </div>
      </div>
      <fieldset disabled={loading || saving || Boolean(pending)}>
        {sheet.canEditName
          ? <label className="character-studio-name">{copy.name}
            <input name="_characterName" defaultValue={sheet.character.name} maxLength={80} required />
          </label>
          : null}
        {(['characteristics', 'resources', 'calculated'] as const).map((group) => {
          const fields = sheet.form.fields.filter((field) =>
            (field.kind === 'derived' ? 'calculated' : field.kind === 'resource' ? 'resources' : 'characteristics') === group);
          if (!fields.length) return null;
          return <fieldset className="sheet-field-group" key={group}><legend>{copy[group]}</legend>
            {fields.map((field) => <div key={field.id} className={'sheet-field sheet-' + field.kind}>
              <SheetField field={field} copy={copy}
                value={field.kind === 'derived' ? sheet.character.derived[field.id] : sheet.character.values[field.id]} />
              {field.kind === 'resource' && <meter aria-label={field.label} min={field.min} max={field.max}
                value={Number(sheet.character.values[field.id])} />}
            </div>)}
          </fieldset>;
        })}
      </fieldset>
      {pending
        ? <button type="button" className="button primary" disabled={saving} onClick={() => void save(pending.patch, pending.endpoint)}>{copy.retry}</button>
        : (sheet.canEditName || sheet.form.fields.some(({ editable }) => editable)) &&
          <button type="submit" className="button primary" disabled={!changed || loading || saving}>{copy.save}</button>}
    </form>}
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
  </>;
}

export function CharacterStudio({ campaignId, connected, canManage = false, socket, initialCharacterId, members, compact, initialSection, portraitAssetId, onClose }: {
  campaignId: string; connected: boolean; canManage?: boolean; socket?: Socket; initialCharacterId: string | null;
  members: Member[]; onClose: () => void;
  compact: boolean; initialSection: 'characters' | 'admissions'; portraitAssetId: string | null;
}) {
  const { i18n } = useTranslation();
  const copy = i18n.resolvedLanguage?.startsWith('ru') ? russian : english;
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [section, setSection] = useState<'characters' | 'library' | 'admissions'>(initialSection);
  const [compactMode, setCompactMode] = useState(compact);
  const [selected, setSelected] = useState(initialCharacterId);
  const [page, setPage] = useState<Cards | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(connected);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const base = `/api/campaigns/${campaignId}/characters`;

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

  return <dialog ref={dialog} className="character-studio-dialog" data-compact={compactMode} aria-labelledby={titleId}
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <header>
      <h2 id={titleId}><InstrumentIcon name="sheet" /> {copy.title}</h2>
      <button type="button" className="quiet-button studio-density" aria-pressed={compactMode}
        onClick={() => setCompactMode((value) => !value)}>{compactMode ? copy.expanded : copy.compact}</button>
      <button type="button" className="quiet-button" aria-label={copy.close} onClick={onClose}>×</button>
    </header>
    {connected && <nav className="character-studio-navigation" aria-label={copy.title}>
      <button type="button" className="quiet-button" aria-pressed={section === 'characters'}
        onClick={() => { setSelected(null); setCursor(null); setSection('characters'); }}>{copy.back}</button>
      <button type="button" className="quiet-button" aria-pressed={section === 'library'} onClick={() => setSection('library')}>{copy.library}</button>
      <button type="button" className="quiet-button" aria-pressed={section === 'admissions'} onClick={() => setSection('admissions')}>{copy.admissions}</button>
    </nav>}
    {!connected
      ? <p className="muted" role="status">{copy.reconnect}</p>
      : section === 'library'
        ? <PersonalTemplates campaignId={campaignId} canManage={canManage} copy={copy} />
        : section === 'admissions'
          ? <CharacterAdmissions campaignId={campaignId} canManage={canManage} copy={copy}
            onOpen={(id) => { setSelected(id); setSection('characters'); }} />
      : selected
        ? <CampaignSheet key={selected} path={base + '/' + selected} copy={copy} externalRefresh={refresh} managerMembers={canManage ? members : null}
          portraitAssetId={selected === initialCharacterId ? portraitAssetId : null}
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
  </dialog>;
}
