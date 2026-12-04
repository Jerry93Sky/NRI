import { useEffect, useRef, useState, type FormEvent } from 'react';
import { characterPersistenceResponses as responses, type CharacterStarter } from '@nri/contracts/character-persistence';
import type { CharacterPackagePin } from '@nri/contracts/characters';
import { api } from '../../services/api';
import { collectSheetValues, SheetField } from './CharacterFields';
import { characterMessage, type CharacterCopy as Copy } from './characterCopy';

type Template = ReturnType<typeof responses.template.parse>['template'];
type Admission = ReturnType<typeof responses.admission.parse>['admission'];
type Rules = ReturnType<typeof responses.rulesLock.parse>['rulesLock'];
type Props = { campaignId: string; canManage: boolean; copy: Copy };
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
  return { path: cursor ? base + '?cursor=' + encodeURIComponent(cursor) : base,
    previous: Boolean(cursor), onPrevious: () => setCursors((value) => value.slice(0, -1)),
    onNext: (next: string) => setCursors((value) => [...value, next]) };
}

function PersonalTemplateEditor({ template, starters, rules, canManage, copy, campaignId, onSaved, onBack, onConflict }: Props & {
  template: Template | null; starters: CharacterStarter[];
  rules: Rules | undefined; onSaved: (template: Template) => void; onBack: () => void; onConflict: () => void;
}) {
  const [packageDigest, setPackageDigest] = useState('');
  const [formId, setFormId] = useState('');
  const forms = starters.filter((entry) => entry.pin.digest === packageDigest);
  const [status, setStatus] = useState('');
  const [dirty, setDirty] = useState(false);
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
  const locked = action.saving || Boolean(action.pending);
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

  return <>
    <button type="button" className="quiet-button character-studio-back" onClick={onBack} disabled={action.saving}>← {copy.library}</button>
    {!template && <label className="character-studio-control">{copy.choosePackage}
      <select value={packageDigest} onChange={(event) => { setPackageDigest(event.target.value); setFormId(''); }} disabled={locked}>
        <option value="">{copy.choosePackage}</option>
        {starters.filter((item, index) => starters.findIndex((other) => other.pin.digest === item.pin.digest) === index).map(({ pin, label }) => <option key={pin.digest} value={pin.digest}>{label} · {pin.version}</option>)}
      </select>
    </label>}
    {!template && forms.length > 1 && <label className="character-studio-control">{copy.formLabel}
      <select value={starter?.form.id ?? ''} onChange={(event) => setFormId(event.target.value)} disabled={locked}>
        {forms.map(({ form }) => <option key={form.id} value={form.id}>{form.label}</option>)}
      </select>
    </label>}
    <Feedback error={action.error} status={status} copy={copy} />
    {!starter && template && <p className="muted">{copy.unavailable}</p>}
    {starter && <form className="character-studio-sheet" data-workspace-dirty={dirty} onSubmit={save} key={template?.revision ?? starter.pin.digest + ':' + starter.form.id}
      onChange={() => { setDirty(true); setStatus(''); }}>
      <div className="character-studio-caption"><h3 data-workspace-id={template?.id} data-workspace-title={template ? true : undefined}>{template?.name ?? copy.newTemplate}</h3>
        <span>{starter.label} · {starter.form.label}</span></div>
      <fieldset disabled={locked}>
        <label className="character-studio-name">{copy.name}
          <input name="_characterName" defaultValue={template?.name ?? ''} required maxLength={80} />
        </label>
        {starter.form.fields.filter(({ kind }) => kind !== 'derived').map((field) => <SheetField key={field.id} field={field}
          value={(template?.values ?? starter.values)[field.id]} copy={copy} />)}
      </fieldset>
      <div className="character-studio-actions">
        {action.pending
          ? <button type="button" className="button primary" disabled={action.saving}
            onClick={() => action.pending && void action.send(action.pending)}>{copy.retry}</button>
          : <button type="submit" className="button primary" disabled={action.saving || Boolean(template && !dirty)}>
            {template ? copy.save : copy.addTemplate}</button>}
        {!canManage && template && matchingRules && !action.pending && <button type="button" className="button secondary"
          disabled={action.saving || dirty} onClick={() => {
            setStatus('');
            void action.send({ path: submissionPath, method: 'POST', data: { templateId: template.id, expectedTemplateRevision: template.revision } });
          }}>{copy.submitTemplate}</button>}
      </div>
      {!canManage && template && !matchingRules && <p className="muted">{rules ? copy.incompatible : copy.rulesRequired}</p>}
    </form>}
  </>;
}

export function PersonalTemplates({ campaignId, canManage, copy, initialId, onSelect }: Props & {
  initialId?:string|null; onSelect?:(id:string|null)=>void;
}) {
  const [selection, setSelection] = useState<string | 'new' | null>(initialId ?? null);
  const select = (value:string|null) => {setSelection(value); if(value!=='new')onSelect?.(value);};
  const [saved, setSaved] = useState<Template | null>(null);
  const page = useCursor(templatePath);
  const templates = useCharacterResource(selection ? null : page.path, responses.templates.parse);
  const template = useCharacterResource(selection && selection !== 'new' && selection !== saved?.id ? templatePath + '/' + selection : null, responses.template.parse);
  const starters = useCharacterResource(campaignId ? '/api/campaigns/' + campaignId + '/character-starters' : '/api/rulesets/starters', responses.starters.parse);
  const rulesLock = useCharacterResource(!canManage && selection ? '/api/campaigns/' + campaignId + '/rules-lock' : null, responses.rulesLock.parse);
  const current = saved?.id === selection ? saved : template.value?.template;
  const error = templates.error || template.error || starters.error || rulesLock.error;
  const loading = templates.loading || template.loading || starters.loading || rulesLock.loading;
  return <>
    <Feedback error={error} copy={copy} />
    {loading && <p className="muted" role="status">{copy.loading}</p>}
    {error && <button type="button" className="quiet-button" onClick={() => {
      templates.reload(); template.reload(); starters.reload(); rulesLock.reload();
    }}>{copy.reload}</button>}
    {selection && starters.value && (selection === 'new' || current) && <PersonalTemplateEditor
      key={selection} campaignId={campaignId} canManage={canManage} copy={copy} template={current ?? null}
      rules={rulesLock.value?.rulesLock} starters={starters.value.items}
      onSaved={(item) => { setSaved(item); if (selection === 'new') select(item.id); }}
      onBack={() => { setSaved(null); select(null); }}
      onConflict={() => { setSaved(null); template.reload(); }} />}
    {!selection && <>
      <button type="button" className="button secondary" onClick={() => select('new')}>{copy.newTemplate}</button>
      {templates.value?.items.length === 0 && <p className="muted">{copy.emptyLibrary}</p>}
      {templates.value && <ul className="character-studio-list">{templates.value.items.map((item) => <li key={item.id}>
        <button type="button" className="button secondary" onClick={() => select(item.id)}>
          <strong>{item.name}</strong><span>{starters.value?.items.find(({ pin }) => pinMatches(pin, item.pin))?.label ?? item.pin.packageId}</span>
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
    {starter && <fieldset>{starter.form.fields.filter(({ kind }) => kind !== 'derived').map((field) =>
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

export function CharacterAdmissions({ campaignId, canManage, copy, onOpen }: Props & { onOpen: (id: string) => void }) {
  const [selected, select] = useState<string | null>(null);
  const path = '/api/campaigns/' + campaignId;
  const admissions = path + '/character-admissions';
  const page = useCursor(admissions);
  const listing = useCharacterResource(selected ? null : page.path, responses.admissions.parse);
  const details = useCharacterResource(selected ? admissions + '/' + selected : null, responses.admission.parse);
  const starters = useCharacterResource('/api/campaigns/' + campaignId + '/character-starters', responses.starters.parse);
  const rules = useCharacterResource(canManage ? path + '/rules-lock' : null, responses.rulesLock.parse);
  const item = details.value?.admission;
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
