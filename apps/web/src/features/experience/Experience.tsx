import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { CharacterPackagePin } from '@nri/contracts/characters';
import { suggestedCampaignDoor, type CampaignDoorDraft } from '@nri/contracts/campaign-doors';
import type { Campaign } from '../tabletop/models';
import { english, roleLabel, russian } from './experienceCopy';
import { motionEnabled, useMotionPreference } from './motion';
import { useDoorTransition } from './useDoorTransition';
import { DoorArt } from './DoorArt';
import { CampaignDoorSettings, DoorStudio, doorImageUrl } from './DoorStudio';

type Submit = (event: FormEvent<HTMLFormElement>) => void;
type Filter = 'all' | 'owned' | 'joined' | 'archive';
const filters: Filter[] = ['all', 'owned', 'joined', 'archive'];
export function useExperienceCopy() {
  const { i18n } = useTranslation();
  return i18n.resolvedLanguage?.startsWith('ru') ? russian : english;
}

export function DoorMark() {
  return <span className="portal-mark" aria-hidden="true" />;
}

export function LanguageControl() {
  const { i18n } = useTranslation();
  const copy = useExperienceCopy();
  const motion = useMotionPreference();
  const motionLabel = motion.reduced ? copy.systemMotion : copy.motion;
  return <div className="hearth-preferences">
    <div className="experience-language" role="group" aria-label={copy.language}>
      {(['ru', 'en'] as const).map((lang) => <button key={lang} type="button" lang={lang}
        aria-pressed={i18n.resolvedLanguage === lang} onClick={() => void i18n.changeLanguage(lang)}>{lang.toUpperCase()}</button>)}
    </div>
    <button className="motion-choice" type="button" disabled={motion.reduced} aria-pressed={motion.enabled}
      title={motionLabel} aria-label={motionLabel} onClick={motion.toggle}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
        <path d="M3 9c3-3 5 3 8 0m-8 5c2-2 4 1 6 1M16 3l1.5 5.5L22 10l-4.5 1.5L16 17l-1.6-5.5L10 10l4.4-1.5z" />
        {!motion.enabled && <path d="m3 21 18-18" />}
      </svg>
    </button>
  </div>;
}

export function SignIn({ mode, busy, error, onSubmit, onToggle }: {
  mode: 'login' | 'register'; busy: boolean; error: string; onSubmit: Submit; onToggle: () => void;
}) {
  const { t } = useTranslation();
  const copy = useExperienceCopy();
  const registering = mode === 'register';
  const [unmasked, setUnmasked] = useState(false);
  const errorMessage = error === 'INVALID_CREDENTIALS' ? copy.invalidCredentials
    : error === 'ACCOUNT_EXISTS' ? copy.accountExists
    : error === 'INVALID' || error === 'FST_ERR_VALIDATION' ? copy.invalidInput : copy.requestFailed;

  return <main className="hearth-auth">
    <div className="hearth-auth-art">
      <img src="/everdoor/hearth.webp" alt="" fetchPriority="high" />
      <div className="hearth-inscription"><span aria-hidden="true" /><p>{copy.tagline}</p></div>
    </div>
    <section className="hearth-auth-content">
      <header className="hearth-auth-header"><span className="wordmark"><DoorMark /> EVERDOOR</span><LanguageControl /></header>
      <div className="hearth-auth-form" key={mode}>
        <h1>{registering ? copy.registration : copy.welcome}</h1>
        <p className="muted">{registering ? copy.registerHelp : copy.signInHelp}</p>
        <form onSubmit={onSubmit} className="form-stack">
          {registering && <label>{t('displayName')}<input name="displayName" autoComplete="nickname" maxLength={48} required /></label>}
          <label>{t('email')}<input type="email" name="email" autoComplete="email" required /></label>
          <div className="password-field">
            <label>{t('password')}<input type={unmasked ? 'text' : 'password'} name="password" autoComplete={registering ? 'new-password' : 'current-password'}
              aria-describedby={registering ? 'password-policy' : undefined} minLength={registering ? 12 : 1} required /></label>
            <button type="button" className="password-eye" aria-label={unmasked ? copy.hidePassword : copy.showPassword} aria-pressed={unmasked}
              onClick={() => setUnmasked(!unmasked)}>
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>
                {unmasked && <path d="m3 21 18-18"/>}
              </svg>
            </button>
          </div>
          {registering && <small id="password-policy">{copy.passwordPolicy}</small>}
          {error && <p className="form-error" role="alert">{errorMessage}</p>}
          <button className="button primary hearth-submit" disabled={busy}>{t(registering ? 'signUp' : 'signIn')}<span aria-hidden="true">→</span></button>
        </form>
        <div className="auth-switch"><span>{registering ? copy.hasAccount : copy.noAccount}</span>
          <button className="link-button" disabled={busy} onClick={() => { setUnmasked(false); onToggle(); }}>{t(registering ? 'signIn' : 'signUp')}</button>
        </div>
      </div>
    </section>
  </main>;
}

function CampaignDialog({ title, children, onClose, wide }: { title: string; children: (close: () => void) => ReactNode; onClose: () => void; wide?: boolean }) {
  const heading = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const exit = useRef<Animation | null>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => { exit.current?.cancel(); element?.close(); };
  }, []);
  const close = () => {
    const finish = () => { dialog.current?.close(); onClose(); };
    if (!motionEnabled() || !dialog.current) { finish(); return; }
    if (exit.current) return;
    exit.current = dialog.current.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(4px)' }], { duration: 100, fill: 'forwards' });
    exit.current.onfinish = finish;
  };
  return <dialog ref={dialog} className={wide ? 'dialog-card hearth-dialog door-create-dialog' : 'dialog-card hearth-dialog'} aria-modal="true" aria-labelledby={heading}
    onCancel={(event) => { event.preventDefault(); close(); }}>
    <h2 id={heading}>{title}</h2>
    {children(close)}
  </dialog>;
}

export function CampaignDoors({ initialPin, onCancelCreation, campaigns, archived, loading, busy, onOpen, onCreate, onCopy, onArchive, onRestore, onLoadArchived, onDoorSaved }: {
  initialPin?: CharacterPackagePin | null; onCancelCreation?: () => void;
  campaigns: Campaign[]; archived: Campaign[]; loading: boolean; busy: boolean;
  onOpen: (entry: Campaign) => void; onCreate: (event: FormEvent<HTMLFormElement>, door?: CampaignDoorDraft) => Promise<string | undefined>; onCopy: (entry: Campaign) => void;
  onArchive: (entry: Campaign) => void; onRestore: (entry: Campaign) => void; onLoadArchived: () => void;
  onDoorSaved?: (campaign: Campaign['campaign']) => void;
}) {
  const { t, i18n } = useTranslation();
  const ru = i18n.language.startsWith('ru');
  const copy = useExperienceCopy();
  const [filter, setFilter] = useState<Filter>('all');
  const [creating, setCreating] = useState(Boolean(initialPin));
  const [createError, setCreateError] = useState('');
  const [draft, setDraft] = useState<CampaignDoorDraft>({ appearance: suggestedCampaignDoor(null) });
  const [pendingImage, setPendingImage] = useState(false);
  const [overrides, setOverrides] = useState<Record<string, Campaign['campaign']>>({});
  const [selected, setSelected] = useState<{ entry: Campaign; archiving: boolean } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const dialogOpener = useRef<HTMLButtonElement>(null);
  const door = useDoorTransition(onOpen);
  const entering = door.transition.phase === 'OPENING' || door.transition.phase === 'TRANSITION';
  useEffect(() => { heading.current?.focus(); }, []);
  const visible = filter === 'archive' ? archived : campaigns.filter(({ role }) =>
    filter === 'all' || (filter === 'owned' ? role !== 'PLAYER' : role === 'PLAYER'));

  return <section className="hearth-page campaign-doors" data-transition={door.transition.phase}>
    <header className="catalogue-heading">
      <div className="hearth-page-heading"><h1 ref={heading} tabIndex={-1}>{t('campaigns')}</h1><p className="muted">{copy.inviteNeeded}</p></div>
      <div className="catalogue-rule" aria-hidden="true"><i /></div>
    </header>
    <div className="catalogue-navigation">
      <div className="hearth-filters" role="group" aria-label={t('campaigns')}>
        {filters.map((item) => <button key={item} type="button" className="quiet-button" aria-pressed={filter === item}
          onClick={() => { door.cancel(); setFilter(item); if (item === 'archive') onLoadArchived(); }}>{copy[item]}</button>)}
      </div>
      <span className="catalogue-count">{copy.adventureCount} <b>{visible.length}</b></span>
    </div>
    {loading && <p className="muted" role="status">{copy.loadingCampaigns}</p>}
    {!loading && !visible.length && <p className="catalogue-empty">{filter === 'archive' ? copy.archiveEmpty : filter === 'all' ? t('noCampaigns') : copy.filterEmpty}</p>}
    <div className="doors-grid">
      {visible.map((entry, index) => {
        const { id, title, description } = entry.campaign;
        const adjusted = overrides[id];
        const current = adjusted && (adjusted.doorVersion ?? 0) > (entry.campaign.doorVersion ?? 0)
          ? { ...entry, campaign: { ...entry.campaign, ...adjusted } } : entry;
        const art = current.campaign.doorSettings;
        const custom = doorImageUrl(current.campaign);
        const painting = <DoorArt {...(art && { appearance: art })} {...(custom && { image: custom })} eager={index < 6} />;
        const phase = door.transition.id === id ? door.transition.phase : 'CLOSED';
        const firstSentence = description?.split(/(?<=[.!?…])\s+/u, 1)[0]?.trim() ?? '';
        const story = firstSentence.length > 150 ? firstSentence.slice(0, 149) + '…' : firstSentence;
        return <article key={id} className="door-card" data-phase={phase}>
          {filter === 'archive' ? painting
            : <button className="door-open" type="button" aria-label={title} aria-busy={entering && door.transition.id === id}
              onPointerEnter={() => door.hover(id)} onPointerLeave={(event) => { if (!event.currentTarget.matches(':focus-visible')) door.leave(id); }}
              onFocus={() => door.hover(id)} onBlur={(event) => { if (!event.currentTarget.matches(':hover')) door.leave(id); }} onClick={() => void door.open(id)}>
              {painting}
              <span className="door-seal" aria-hidden="true">↗</span>
            </button>}
          <div className="door-card-detail">
            <div className="door-card-actions"><span className="hearth-role">{roleLabel(copy, entry.role)}</span>
              {filter === 'archive' ? (entry.role === 'OWNER' && <button className="quiet-button" disabled={busy} onClick={() => onRestore(entry)}>{t('restore')}</button>)
                : (entry.role !== 'PLAYER' && <button className="quiet-button" disabled={busy || entering} onClick={() => onCopy(entry)}>{t('duplicateCampaign')}</button>)}
            </div>
            <div className="door-title-wrap"><button type="button" className="door-title" aria-label={copy.details}
              aria-describedby={story ? 'door-story-' + id : undefined}
              onClick={(event) => { door.cancel(); dialogOpener.current = event.currentTarget; setSelected({ entry: current, archiving: false }); }}>{title}</button>
              {story && <span className="door-story" role="tooltip" id={'door-story-' + id}>{story}</span>}
            </div>
            {description && <p>{description}</p>}
            {phase === 'OPENING' && <span className="door-status" role="status">{copy.opening}</span>}
            {phase === 'ERROR' && <span className="door-status" role="alert">{copy.doorError}</span>}
          </div>
        </article>;
      })}
      {filter !== 'archive' && <article className="door-card create-adventure">
        <button type="button" className="new-door" onClick={(event) => {
          door.cancel(); dialogOpener.current = event.currentTarget; setCreateError(''); setDraft({ appearance: suggestedCampaignDoor(null) }); setCreating(true);
        }}>
          <DoorArt createDoor eager={visible.length < 6} /><span className="create-caption"><span aria-hidden="true">＋</span>{copy.createAdventure}</span>
        </button>
      </article>}
    </div>
    {creating && <CampaignDialog wide title={copy.createAdventure} onClose={() => { setCreating(false); onCancelCreation?.(); (dialogOpener.current ?? heading.current)?.focus(); }}>{(close) =>
      <form className="hearth-create" onSubmit={async (event) => { setCreateError(''); const failure = await onCreate(event, draft); if (failure) setCreateError(failure); }}>
        {initialPin && <p className="muted">{initialPin.packageId} · {initialPin.version}</p>}
        <label>{t('title')}<input name="title" autoFocus maxLength={80} required /></label>
        <label>{t('description')}<textarea name="description" maxLength={500} rows={3} /></label>
        <label>{ru ? 'Режим игры' : 'Game mode'}<select name="tabletopMode" defaultValue="SIMPLE">
          <option value="SIMPLE">{ru ? 'Простая игра' : 'Simple game'}</option>
          <option value="DYNAMIC">{ru ? 'Динамическая видимость' : 'Dynamic vision'}</option>
        </select></label>
        <small>{ru ? 'В простой игре вся показанная карта видна игрокам. Для динамической видимости каждому игроку нужно назначить источник зрения.' : 'In a simple game, players see the whole shared map. Dynamic vision requires a sight source for each player.'}</small>
        <details className="door-studio-disclosure">
          <summary>{ru ? 'Жанр и оформление двери' : 'Genre and door appearance'}</summary>
          <DoorStudio draft={draft} onChange={setDraft} onPending={setPendingImage} />
        </details>
        {createError && <p role="alert" className="form-error">{createError === 'OUTCOME_UNKNOWN' ? t('outcomeUnknown') : copy.requestFailed}</p>}
        <div className="dialog-actions"><button type="button" className="button secondary" onClick={close}>{t('cancel')}</button>
          <button className="button primary" disabled={busy || loading || pendingImage || (draft.appearance.mode === 'image' && !draft.image)}>{t('create')}</button></div>
      </form>}
    </CampaignDialog>}
    {selected && <CampaignDialog title={selected.archiving ? copy.archiveCampaign : selected.entry.campaign.title}
      onClose={() => { setSelected(null); dialogOpener.current?.focus(); }}>{(close) => <>
      <p>{selected.archiving ? copy.archiveHelp : selected.entry.campaign.description || copy.noDescription}</p>
      {filter !== 'archive' && !selected.archiving && <CampaignDoorSettings key={selected.entry.campaign.id} entry={selected.entry}
        onSaved={campaign => {
          setOverrides(current => ({ ...current, [campaign.id]: campaign }));
          setSelected(current => current ? { ...current, entry: { ...current.entry, campaign } } : null);
          onDoorSaved?.(campaign);
        }} />}
      <div className="dialog-actions">
        <button type="button" className="button secondary" onClick={close}>{t('cancel')}</button>
        {selected.archiving
          ? <button type="button" className="button primary" disabled={busy} onClick={() => { onArchive(selected.entry); setSelected(null); }}>{copy.archiveCampaign}</button>
          : filter !== 'archive' && selected.entry.role === 'OWNER' && <button type="button" className="quiet-button"
            onClick={() => setSelected({ ...selected, archiving: true })}>{copy.archiveCampaign}</button>}
      </div></>}
    </CampaignDialog>}
    <div className="door-veil" aria-hidden="true" />
  </section>;
}
