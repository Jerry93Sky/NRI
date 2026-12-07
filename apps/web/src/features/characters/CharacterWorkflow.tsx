import { useEffect, useRef, useState, type FormEvent } from 'react';
import { characterDraftResponses, characterPersistenceResponses as responses, type CharacterStarter } from '@nri/contracts/character-persistence';
import type { CharacterPackagePin } from '@nri/contracts/characters';
import { sheetProfileSchema, type SheetProfile } from '@nri/contracts/sheet-profile';
import { api } from '../../services/api';
import { appliesToCharacter, collectSheetValues, SheetField } from './CharacterFields';
import { characterMessage, russian, type CharacterCopy as Copy } from './characterCopy';
import { CharacterBuilder, characterDraftPath } from './CharacterBuilder';
import { DndSheetReadout, SheetIdentity, SheetModePicker, useSheetMode } from './SheetPresentation';
import { dndFormName, dndPackageName, isOfficialDnd } from './dndPresentationCopy';
import { SheetFolio } from './SheetFolio';
import { dndEditionForPackage, dndFighterProgressionVersion } from '@nri/contracts/dnd';
import { RulesMigrationPanel } from './RulesMigrationPanel';

type Template = ReturnType<typeof responses.template.parse>['template'];
type Admission = ReturnType<typeof responses.admission.parse>['admission'];
type Rules = ReturnType<typeof responses.rulesLock.parse>['rulesLock'];
type Props = { campaignId: string; canManage: boolean; copy: Copy; viewerId?: string | undefined };
type Intent = { path: string; method: 'POST' | 'PUT' | 'PATCH'; data: unknown };
const templatePath = '/api/character-templates';
const pinMatches = (a: CharacterPackagePin, b: CharacterPackagePin) => a.digest === b.digest && a.packageId === b.packageId && a.version === b.version;

function useCharacterResource<T>(path: string | null, parse: (value: unknown) => T) {
  const [result, setResult] = useState<{ path: string; value: T | null; error: string } | null>(null);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    void api<unknown>(path, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setResult({ path, value: parse(data), error: '' });
    }).catch((cause: Error) => {
      if (!controller.signal.aborted) setResult({ path, value: null, error: cause.message });
    });
    return () => controller.abort();
  }, [path, parse, revision]);
  const current = result?.path === path ? result : null;
  return { value: current?.value, error: current?.error ?? '', loading: Boolean(path && !current),
    reload: () => { setResult(null); setRevision((value) => value + 1); } };
}

function useCharacterMutation(onSuccess: (value: unknown, intent: Intent) => void, onConflict?: () => void) {
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [pending, setPending] = useState<Intent | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function send(intent: Intent) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setSaving(true);
    setError('');
    try {
      const body = await api<unknown>(intent.path, { method: intent.method, signal: controller.signal,
        recoverable: true, body: JSON.stringify(intent.data) });
      if (controller.signal.aborted) return;
      onSuccess(body, intent);
      setPending(null);
    } catch (cause) {
      if (controller.signal.aborted) return;
      const reason = (cause as Error).message;
      setPending(reason === 'OUTCOME_UNKNOWN' ? intent : null);
      setError(reason);
      if (reason === 'REVISION_CONFLICT' || reason === 'INVALID_TRANSITION') onConflict?.();
    } finally {
      if (!controller.signal.aborted) setSaving(false);
      if (request.current === controller) request.current = null;
    }
  }
  return { send, saving, pending, error };
}

function Feedback({ error, status, copy }: { error: string; status?: string; copy: Copy }) {
  return <>
    {error && <p className="form-error" role="alert">{characterMessage(error, copy)}</p>}
    {status && <p className="character-studio-status" role="status">{status}</p>}
  </>;
}

function PageButtons({ previous, next, onPrevious, onNext, copy }: {
  previous: boolean; next: string | null | undefined; onPrevious: () => void; onNext: (cursor: string) => void; copy: Copy;
}) {
  if (!previous && !next) return null;
  return <div className="character-studio-actions">
    {previous && <button type="button" className="quiet-button" onClick={onPrevious}>{copy.less}</button>}
    {next && <button type="button" className="quiet-button" onClick={() => onNext(next)}>{copy.next}</button>}
  </div>;
}

function useCursor(base: string) {
  const [cursors, setCursors] = useState<string[]>([]);
  const cursor = cursors.at(-1);
  return { path: cursor ? base + (base.includes('?') ? '&' : '?') + 'cursor=' + encodeURIComponent(cursor) : base,
    previous: Boolean(cursor), onPrevious: () => setCursors((value) => value.slice(0, -1)),
    onNext: (next: string) => setCursors((value) => [...value, next]), reset: () => setCursors([]) };
}

function PersonalTemplateEditor({ template, starters, rules, canManage, copy, campaignId, viewerId, onSaved, onBack, onConflict }: Props & {
  template: Template | null; starters: CharacterStarter[];
  rules: Rules | undefined; onSaved: (template: Template) => void; onBack: () => void; onConflict: () => void;
}) {
  const [packageDigest, setPackageDigest] = useState('');
  const [formId, setFormId] = useState('');
  const forms = starters.filter((entry) => entry.pin.digest === packageDigest);
  const [status, setStatus] = useState('');
  const [dirty, setDirty] = useState(false);
  const [tab, setTab] = useState<'sheet' | 'profile'>('sheet');
  const [updatedProfile, setUpdatedProfile] = useState<SheetProfile | null>(null);
  const profileResource = useCharacterResource(template ? `${templatePath}/${template.id}/profile` : null, sheetProfileSchema.parse);
  const profile = updatedProfile ?? profileResource.value;
  const layout = useSheetMode(viewerId);
  const ru = copy === russian;
  const starter = template
    ? starters.find(({ pin, form }) => form.id === template.formId && pinMatches(pin, template.pin))
    : forms.find((entry) => entry.form.id === formId) ?? forms[0];
  const submissionPath = '/api/campaigns/' + campaignId + '/character-admissions';
  const action = useCharacterMutation((data, intent) => {
    if (intent.path === submissionPath) {
      responses.admission.parse(data);
      setStatus(copy.submitted);
    } else {
      onSaved(responses.template.parse(data).template);
      setStatus(copy.templateSaved);
      setDirty(false);
    }
  }, onConflict);
  const locked = action.saving || Boolean(action.pending) || Boolean(template?.archivedAt);
  const matchingRules = rules && template ? pinMatches(rules.pin, template.pin) : false;

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!starter || locked) return;
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get('_characterName')).trim();
    if (!name) return;
    const values = collectSheetValues(starter.form, fields);
    const data = template ? { name, values, expectedRevision: template.revision } : { name, values, pin: starter.pin, formId: starter.form.id };
    void action.send({ path: template ? templatePath + '/' + template.id : templatePath,
      method: template ? 'PATCH' : 'POST', data });
  }

  return <div className={template ? 'shared-character-sheet' : undefined} data-sheet-mode={template ? layout.mode : undefined}>
    <button type="button" className="quiet-button character-studio-back" onClick={onBack} disabled={action.saving}>← {copy.library}</button>
    {!template && <label className="character-studio-control">{copy.choosePackage}
      <select value={packageDigest} onChange={(event) => { setPackageDigest(event.target.value); setFormId(''); }} disabled={locked}>
        <option value="">{copy.choosePackage}</option>
        {starters.filter((item, index) => starters.findIndex((other) => other.pin.digest === item.pin.digest) === index &&
          !(item.pin.packageId.startsWith('everdoor.dnd-') && item.pin.version === '0.2.0')).map(({ pin, label }) => <option key={pin.digest} value={pin.digest}>{label} · {pin.version}</option>)}
      </select>
    </label>}
    {!template && forms.length > 1 && <label className="character-studio-control">{copy.formLabel}
      <select value={starter?.form.id ?? ''} onChange={(event) => setFormId(event.target.value)} disabled={locked}>
        {forms.map(({ form }) => <option key={form.id} value={form.id}>{form.label}</option>)}
      </select>
    </label>}
    <Feedback error={action.error} status={status} copy={copy} />
    {!starter && template && <p className="muted">{copy.unavailable}</p>}
    {template && <>
      <SheetIdentity name={template.name} caption={`${dndPackageName(starter?.label ?? template.pin.packageId, ru && isOfficialDnd(template.pin.packageId))} · ${template.pin.version}`}
        portrait={profile?.portrait} values={template.values} derived={template.derived}
        packageId={template.pin.packageId} packageVersion={template.pin.version} ru={ru} workspaceId={template.id} />
      <SheetModePicker {...layout} ru={ru} />
      <nav className="pack-tabs" aria-label={ru ? 'Разделы листа' : 'Sheet sections'}>
        <button type="button" aria-pressed={tab === 'sheet'} onClick={() => setTab('sheet')}>{ru ? 'Лист' : 'Sheet'}</button>
        <button type="button" aria-pressed={tab === 'profile'} disabled={dirty} onClick={() => setTab('profile')}>{ru ? 'Досье' : 'Profile'}</button>
      </nav>
      <div hidden={tab !== 'profile'}>{profile ? <SheetFolio path={`${templatePath}/${template.id}`} profile={profile} ru={ru}
        saved={setUpdatedProfile} archived={Boolean(template.archivedAt)} /> : <p role="status">{profileResource.error || copy.loading}</p>}</div>
    </>}
    <div hidden={tab !== 'sheet'}>
    {template?.derived && template.pin.packageId.startsWith('everdoor.dnd-') && <DndSheetReadout values={template.values}
      derived={template.derived} mode={layout.mode} ru={ru} />}
    {starter && <form className="character-studio-sheet" data-workspace-dirty={dirty} onSubmit={save} key={template?.revision ?? starter.pin.digest + ':' + starter.form.id}
      onChange={() => { setDirty(true); setStatus(''); }}>
      {!template && <div className="character-studio-caption"><h3>{copy.newTemplate}</h3>
        <span>{dndPackageName(starter.label, ru && isOfficialDnd(starter.pin.packageId))} · {dndFormName(starter.form.label, ru && isOfficialDnd(starter.pin.packageId))}</span></div>}
      <fieldset disabled={locked}>
        <label className="character-studio-name">{copy.name}
          <input name="_characterName" defaultValue={template?.name ?? ''} required maxLength={80} />
        </label>
        {starter.form.fields.filter(({ kind }) => kind !== 'derived').map(field => <div key={field.id} hidden={!appliesToCharacter(field, template?.values ?? starter.values)}>
          <SheetField field={field} value={(template?.values ?? starter.values)[field.id]} copy={copy} /></div>)}
      </fieldset>
      <div className="character-studio-actions">
        {action.pending
          ? <button type="button" className="button primary" disabled={action.saving}
            onClick={() => action.pending && void action.send(action.pending)}>{copy.retry}</button>
          : <button type="submit" className="button primary" disabled={action.saving || Boolean(template && !dirty)}>
            {template ? copy.save : copy.addTemplate}</button>}
        {!canManage && template && !template.archivedAt && matchingRules && !action.pending && <button type="button" className="button secondary"
          disabled={action.saving || dirty} onClick={() => {
            setStatus('');
            void action.send({ path: submissionPath, method: 'POST', data: { templateId: template.id, expectedTemplateRevision: template.revision } });
          }}>{copy.submitTemplate}</button>}
      </div>
      {!canManage && template && !matchingRules && <p className="muted">{rules ? copy.incompatible : copy.rulesRequired}</p>}
    </form>}</div>
    {template && <div className="character-studio-actions">
      <button type="button" className="button secondary" disabled={dirty || action.saving || Boolean(action.pending)} onClick={() =>
        void action.send({ path: `${templatePath}/${template.id}/copy`, method: 'POST', data: { expectedRevision: template.revision } })}>
        {ru ? 'Копировать персонажа' : 'Copy character'}</button>
      <button type="button" className="quiet-button" disabled={dirty || action.saving || Boolean(action.pending)} onClick={() =>
        void action.send({ path: `${templatePath}/${template.id}/archive`, method: 'PATCH', data: { expectedRevision: template.revision, archived: !template.archivedAt } })}>
        {template.archivedAt ? (ru ? 'Восстановить' : 'Restore character') : (ru ? 'В архив' : 'Archive character')}</button>
    </div>}
  </div>;
}

export function PersonalTemplates({ campaignId, canManage, copy, initialId, onSelect, viewerId }: Props & {
  initialId?:string|null; onSelect?:(id:string|null)=>void;
}) {
  const [selection, setSelection] = useState<string | 'new' | null>(initialId ?? null);
  const select = (value:string|null) => {setSelection(value); if(value!=='new')onSelect?.(value);};
  const [saved, setSaved] = useState<Template | null>(null);
  const [builder, setBuilder] = useState<'new' | string | null>(null);
  const [filters, setFilters] = useState({ search: '', edition: '', archived: 'no' });
  const [search, setSearch] = useState('');
  const ru = copy === russian;
  const query = new URLSearchParams(Object.entries(filters).filter(([, value]) => value));
  const page = useCursor(templatePath + '?' + query.toString());
  const templates = useCharacterResource(selection || builder ? null : page.path, responses.templates.parse);
  const drafts = useCharacterResource(selection || builder || filters.archived === 'yes' ? null : characterDraftPath, characterDraftResponses.list.parse);
  const activeDraft = useCharacterResource(builder && builder !== 'new' ? characterDraftPath + '/' + builder : null, characterDraftResponses.draft.parse);
  const template = useCharacterResource(selection && selection !== 'new' && selection !== saved?.id ? templatePath + '/' + selection : null, responses.template.parse);
  const starters = useCharacterResource(campaignId ? '/api/campaigns/' + campaignId + '/character-starters' : '/api/rulesets/starters', responses.starters.parse);
  const rulesLock = useCharacterResource(!canManage && selection ? '/api/campaigns/' + campaignId + '/rules-lock' : null, responses.rulesLock.parse);
  const current = saved?.id === selection ? saved : template.value?.template;
  const error = templates.error || template.error || starters.error || rulesLock.error || drafts.error || activeDraft.error;
  const loading = templates.loading || template.loading || starters.loading || rulesLock.loading || activeDraft.loading;
  function filter(patch: Partial<typeof filters>) { page.reset(); setFilters(current => ({ ...current, ...patch })); }
  return <>
    <Feedback error={error} copy={copy} />
    {loading && <p className="muted" role="status">{copy.loading}</p>}
    {error && <button type="button" className="quiet-button" onClick={() => {
      templates.reload(); template.reload(); starters.reload(); rulesLock.reload(); drafts.reload(); activeDraft.reload();
    }}>{copy.reload}</button>}
    {builder && (builder === 'new' || activeDraft.value) && <CharacterBuilder key={builder} draft={activeDraft.value ?? undefined} ru={ru}
      onFinished={id => { setBuilder(null); drafts.reload(); select(id); }} onClose={() => { setBuilder(null); drafts.reload(); }} />}
    {selection && starters.value && (selection === 'new' || current) && <PersonalTemplateEditor
      key={selection} campaignId={campaignId} canManage={canManage} copy={copy} template={current ?? null} viewerId={viewerId}
      rules={rulesLock.value?.rulesLock} starters={starters.value.items}
      onSaved={(item) => { setSaved(item); if (selection !== item.id) select(item.id); }}
      onBack={() => { setSaved(null); select(null); }}
      onConflict={() => { setSaved(null); template.reload(); }} />}
    {!selection && !builder && <>
      <div className="character-studio-actions">
        <button type="button" className="button primary" onClick={() => setBuilder('new')}>{ru ? 'Создать персонажа D&D' : 'Create D&D character'}</button>
        <button type="button" className="button secondary" onClick={() => select('new')}>{copy.newTemplate}</button>
      </div>
      <form className="character-collection-filters" onSubmit={event => { event.preventDefault(); filter({ search: search.trim() }); }}>
        <label>{ru ? 'Имя персонажа' : 'Character name filter'}<input value={search} maxLength={80} onChange={event => setSearch(event.currentTarget.value)} /></label>
        <button className="button secondary">{ru ? 'Найти' : 'Search'}</button>
        <label>{ru ? 'Редакция или система' : 'Edition or system'}<select value={filters.edition} onChange={event => filter({ edition: event.currentTarget.value })}>
          <option value="">{ru ? 'Все системы' : 'All systems'}</option><option value="2014">D&D 2014</option><option value="2024">D&D 2024</option>
          <option value="other">{ru ? 'Другие системы' : 'Other systems'}</option></select></label>
        <button type="button" className="button secondary" aria-pressed={filters.archived === 'yes'}
          onClick={() => filter({ archived: filters.archived === 'yes' ? 'no' : 'yes' })}>{ru ? 'Архив' : 'Archive'}</button>
      </form>
      {drafts.value?.items.length ? <section className="character-drafts"><h2>{ru ? 'Черновики' : 'Drafts'}</h2><ul className="character-studio-list">
        {drafts.value.items.map(draft => <li key={draft.id}><button type="button" className="button secondary" onClick={() => setBuilder(draft.id)}>
          <strong>{draft.name || (ru ? 'Персонаж без имени' : 'Unnamed character')}</strong>
          <span>{draft.edition ? 'D&D ' + draft.edition : ru ? 'Выбор редакции' : 'Choose edition'} · {ru ? 'Продолжить создание' : 'Resume creation'}</span>
        </button></li>)}
      </ul></section> : null}
      {templates.value?.items.length === 0 && <p className="muted">{copy.emptyLibrary}</p>}
      {templates.value && <ul className="character-studio-list">{templates.value.items.map((item) => <li key={item.id}>
        <button type="button" className="button secondary" onClick={() => select(item.id)}>
          {item.portrait && <img className="studio-monogram" src={item.portrait} alt="" />}
          <strong>{item.name}</strong><span>{starters.value?.items.find(({ pin }) => pinMatches(pin, item.pin))?.label ?? item.pin.packageId}
            {item.classId ? ` · ${item.classId}` : ''}{item.level ? ` · ${ru ? 'уровень' : 'level'} ${item.level}` : ''}</span>
        </button>
      </li>)}</ul>}
      <PageButtons {...page} next={templates.value?.nextCursor} copy={copy} />
    </>}
  </>;
}

function CampaignRules({ path, rules, starters, copy, onUpdated }: {
  path: string; rules: Rules; starters: CharacterStarter[]; copy: Copy; onUpdated: () => void;
}) {
  const [packageDigest, setPackageDigest] = useState(rules?.pin.digest ?? '');
  const action = useCharacterMutation((value) => { responses.rulesLock.parse(value); onUpdated(); }, onUpdated);
  const pin = starters.find((item) => item.pin.digest === packageDigest)?.pin;
  return <form className="character-studio-sheet character-studio-rules" onSubmit={(event) => {
    event.preventDefault();
    if (pin) void action.send({ path, method: 'PUT', data: { pin, expectedRevision: rules?.revision ?? null } });
  }}>
    <label className="character-studio-control">{copy.rules}
      <select value={packageDigest} onChange={(event) => setPackageDigest(event.target.value)} disabled={action.saving || Boolean(action.pending)}>
        <option value="">{copy.choosePackage}</option>
        {starters.filter((item, index) => starters.findIndex((other) => other.pin.digest === item.pin.digest) === index).map(({ pin, label }) => <option key={pin.digest} value={pin.digest}>{label} · {pin.version}</option>)}
      </select>
    </label>
    <Feedback error={action.error} copy={copy} />
    {action.pending
      ? <button type="button" className="button primary" disabled={action.saving}
        onClick={() => action.pending && void action.send(action.pending)}>{copy.retry}</button>
      : <button type="submit" className="button secondary" disabled={!pin || action.saving || Boolean(rules && pinMatches(pin, rules.pin))}>
        {copy.saveRules}</button>}
  </form>;
}

function ApplicationReview({ admission, path, starter, canManage, onUpdated, onOpen, copy }: {
  admission: Admission; path: string; starter: CharacterStarter | undefined; canManage: boolean;
  onUpdated: () => void; onOpen: (id: string) => void; copy: Copy;
}) {
  type Decision = 'APPROVE' | 'REJECT' | 'CANCEL';
  const action = useCharacterMutation((value) => { responses.admission.parse(value); onUpdated(); }, onUpdated);
  const decide = (decision: Decision) => void action.send({ path: path + '/decision', method: 'POST',
    data: { expectedRevision: admission.revision, decision } });
  const characterId = admission.characterId;
  return <div className="character-studio-sheet">
    <div className="character-studio-caption"><h3>{admission.name}</h3>
      <span>{starter?.label ?? admission.pin.packageId} · {copy[admission.status]}</span></div>
    {starter && <fieldset>{starter.form.fields.filter(({ kind, id }) => kind !== 'derived' && id !== 'creation-profile').map((field) =>
      <SheetField key={field.id} field={{ ...field, editable: false }} value={admission.values[field.id]} copy={copy} />)}</fieldset>}
    <Feedback error={action.error} copy={copy} />
    {action.pending
      ? <button type="button" className="button primary" disabled={action.saving}
        onClick={() => action.pending && void action.send(action.pending)}>{copy.retry}</button>
      : admission.status === 'PENDING' && <div className="character-studio-actions">
        {canManage ? <>
          <button type="button" className="button primary" disabled={action.saving} onClick={() => decide('APPROVE')}>{copy.approve}</button>
          <button type="button" className="button secondary" disabled={action.saving} onClick={() => decide('REJECT')}>{copy.reject}</button>
        </> : <button type="button" className="button secondary" disabled={action.saving}
          onClick={() => decide('CANCEL')}>{copy.cancelApplication}</button>}
      </div>}
    {characterId && <button type="button" className="button secondary" onClick={() => onOpen(characterId)}>{copy.characterReady}</button>}
  </div>;
}

export function CharacterAdmissions({ campaignId, canManage, owner, copy, onOpen }: Props & { owner: boolean; onOpen: (id: string) => void }) {
  const [selected, select] = useState<string | null>(null);
  const path = '/api/campaigns/' + campaignId;
  const admissions = path + '/character-admissions';
  const page = useCursor(admissions);
  const listing = useCharacterResource(selected ? null : page.path, responses.admissions.parse);
  const details = useCharacterResource(selected ? admissions + '/' + selected : null, responses.admission.parse);
  const starters = useCharacterResource('/api/campaigns/' + campaignId + '/character-starters', responses.starters.parse);
  const rules = useCharacterResource(canManage ? path + '/rules-lock' : null, responses.rulesLock.parse);
  const item = details.value?.admission;
  const pin = rules.value?.rulesLock?.pin;
  const [migrated, setMigrated] = useState(false);
  const error = listing.error || details.error || starters.error || rules.error;
  const loading = listing.loading || details.loading || starters.loading || rules.loading;
  return <>
    <Feedback error={error} copy={copy} />
    {loading && <p role="status" className="muted">{copy.loading}</p>}
    {error && <button type="button" className="quiet-button" onClick={() => {
      listing.reload(); details.reload(); starters.reload(); rules.reload();
    }}>{copy.reload}</button>}
    {selected
      ? <>
        <button type="button" className="quiet-button character-studio-back" onClick={() => select(null)}>← {copy.backToApplications}</button>
        {item && <ApplicationReview key={item.id} admission={item} path={admissions + '/' + item.id}
          canManage={canManage} copy={copy} onUpdated={details.reload} onOpen={onOpen}
          starter={starters.value?.items.find(({ pin, form }) => form.id === item.formId && pinMatches(pin, item.pin))} />}
      </>
      : <>
        {canManage && rules.value && starters.value && <CampaignRules key={rules.value.rulesLock?.revision ?? 'unset'}
          path={path + '/rules-lock'} rules={rules.value.rulesLock} starters={starters.value.items} copy={copy} onUpdated={rules.reload} />}
        {owner && (migrated || (pin?.version === dndFighterProgressionVersion && dndEditionForPackage(pin))) &&
          <RulesMigrationPanel endpoint={path + '/rules-migration'} ru={copy === russian} onApplied={() => {
            setMigrated(true); rules.reload(); starters.reload(); listing.reload();
          }} />}
        {listing.value?.items.length === 0 && <p className="muted">{copy.emptyAdmissions}</p>}
        {listing.value && <ul className="character-studio-list">{listing.value.items.map((item) => <li key={item.id}>
          <button type="button" className="button secondary" onClick={() => select(item.id)}>
            <strong>{item.name}</strong><span>{copy[item.status]}</span>
          </button>
        </li>)}</ul>}
        <PageButtons {...page} next={listing.value?.nextCursor} copy={copy} />
      </>}
  </>;
}
