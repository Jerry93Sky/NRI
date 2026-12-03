import { useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Campaign, Member, Scene } from '../tabletop/models';
import { english, roleLabel, russian } from './experienceCopy';

type Submit = (event: FormEvent<HTMLFormElement>) => void;
type Filter = 'all' | 'owned' | 'joined' | 'archive';
const filters: Filter[] = ['all', 'owned', 'joined', 'archive'];
const tones = ['copper', 'moss', 'tide', 'plum'] as const;

export function useExperienceCopy() {
  const { i18n } = useTranslation();
  return i18n.resolvedLanguage?.startsWith('ru') ? russian : english;
}

export function DoorMark() {
  return <span className="door-mark" aria-hidden="true" />;
}

export function LanguageControl() {
  const { i18n } = useTranslation();
  const copy = useExperienceCopy();
  return <div className="experience-language" role="group" aria-label={copy.language}>
    {(['ru', 'en'] as const).map((lang) => <button key={lang} type="button" lang={lang}
      aria-pressed={i18n.resolvedLanguage === lang} onClick={() => void i18n.changeLanguage(lang)}>{lang.toUpperCase()}</button>)}
  </div>;
}

export function SignIn({ mode, busy, error, onSubmit, onToggle }: {
  mode: 'login' | 'register'; busy: boolean; error: string; onSubmit: Submit; onToggle: () => void;
}) {
  const { t } = useTranslation();
  const copy = useExperienceCopy();
  const registering = mode === 'register';
  const errorMessage = error === 'INVALID_CREDENTIALS' ? copy.invalidCredentials
    : error === 'ACCOUNT_EXISTS' ? copy.accountExists
    : error === 'INVALID' || error === 'FST_ERR_VALIDATION' ? copy.invalidInput : copy.requestFailed;

  return <main className="hearth-auth">
    <div className="hearth-auth-art" aria-hidden="true"><img src="/everdoor/hearth.webp" alt="" fetchPriority="high" /></div>
    <section className="hearth-auth-content">
      <header className="hearth-auth-header"><span className="wordmark"><DoorMark /> EVERDOOR</span><LanguageControl /></header>
      <div className="hearth-auth-form">
        <p className="hearth-tagline">{copy.tagline}</p>
        <h1>{registering ? copy.registration : copy.welcome}</h1>
        <p className="muted">{registering ? copy.registerHelp : copy.signInHelp}</p>
        <form onSubmit={onSubmit} className="form-stack">
          {registering && <label>{t('displayName')}<input name="displayName" autoComplete="nickname" maxLength={48} required /></label>}
          <label>{t('email')}<input type="email" name="email" autoComplete="email" required /></label>
          <label>{t('password')}<input type="password" name="password" autoComplete={registering ? 'new-password' : 'current-password'}
            minLength={registering ? 12 : 1} required /></label>
          {error && <p className="form-error" role="alert">{errorMessage}</p>}
          <button className="button primary" disabled={busy}>{t(registering ? 'signUp' : 'signIn')}</button>
        </form>
        <button className="link-button" disabled={busy} onClick={onToggle}>{t(registering ? 'signIn' : 'signUp')}</button>
      </div>
    </section>
  </main>;
}

function CampaignArt({ id, className = '' }: { id: string; className?: string }) {
  const tone = tones[Number.parseInt(id.slice(-1), 16) % tones.length] ?? tones[0];
  return <span aria-hidden="true" className={`hearth-cover ${className}`} data-tone={tone}><span className="cover-door" /></span>;
}

function CampaignDialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  const heading = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  return <dialog ref={dialog} className="dialog-card hearth-dialog" aria-labelledby={heading}
    onCancel={(event) => { event.preventDefault(); onClose(); }}>
    <h2 id={heading}>{title}</h2>
    {children}
  </dialog>;
}

export function CampaignDoors({ campaigns, archived, loading, busy, onOpen, onCreate, onCopy, onArchive, onRestore, onLoadArchived }: {
  campaigns: Campaign[]; archived: Campaign[]; loading: boolean; busy: boolean;
  onOpen: (entry: Campaign) => void; onCreate: Submit; onCopy: (entry: Campaign) => void;
  onArchive: (entry: Campaign) => void; onRestore: (entry: Campaign) => void; onLoadArchived: () => void;
}) {
  const { t } = useTranslation();
  const copy = useExperienceCopy();
  const [filter, setFilter] = useState<Filter>('all');
  const [selected, setSelected] = useState<{ entry: Campaign; archiving: boolean } | null>(null);
  const titleField = useRef<HTMLInputElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);
  const visible = filter === 'archive' ? archived : campaigns.filter(({ role }) =>
    filter === 'all' || (filter === 'owned' ? role !== 'PLAYER' : role === 'PLAYER'));

  return <section className="hearth-page campaign-doors">
    <div className="hearth-page-heading"><h1 ref={heading} tabIndex={-1}>{t('campaigns')}</h1><p className="muted">{copy.inviteNeeded}</p></div>
    <div className="hearth-filters" role="group" aria-label={t('campaigns')}>
      {filters.map((item) => <button key={item} type="button" className="quiet-button" aria-pressed={filter === item}
        onClick={() => { setFilter(item); if (item === 'archive') onLoadArchived(); }}>{copy[item]}</button>)}
    </div>
    <div className="doors-layout">
      <div>
        {loading && <p className="muted" role="status">{copy.loadingCampaigns}</p>}
        {!loading && !visible.length && <p className="hearth-empty">{filter === 'archive' ? copy.archiveEmpty : filter === 'all' ? t('noCampaigns') : copy.filterEmpty}</p>}
        <div className="doors-grid">
          {visible.map((entry) => <article key={entry.campaign.id} className="door-card">
            {filter === 'archive' ? <CampaignArt id={entry.campaign.id} />
              : <button className="door-open" type="button" aria-label={entry.campaign.title} onClick={() => onOpen(entry)}>
                <CampaignArt id={entry.campaign.id} /><span aria-hidden="true" className="door-arrow">↗</span>
              </button>}
            <div className="door-card-detail">
              <button type="button" className="door-title" aria-label={copy.details}
                title={entry.campaign.description || undefined} onClick={() => setSelected({ entry, archiving: false })}>{entry.campaign.title}</button>
              <p>{entry.campaign.description || copy.noDescription}</p>
              <div className="door-card-actions"><span className="hearth-role">{roleLabel(copy, entry.role)}</span>
                {filter === 'archive' ? (entry.role === 'OWNER' && <button className="quiet-button" disabled={busy} onClick={() => onRestore(entry)}>{t('restore')}</button>)
                  : (entry.role !== 'PLAYER' && <button className="quiet-button" disabled={busy} onClick={() => onCopy(entry)}>{t('duplicateCampaign')}</button>)}
              </div>
            </div>
          </article>)}
        </div>
      </div>
      <form className="hearth-create" onSubmit={onCreate}>
        <button type="button" className="new-door" aria-label={t('newCampaign')} onClick={() => titleField.current?.focus()}><DoorMark /><span aria-hidden="true">+</span></button>
        <h2>{copy.createAdventure}</h2>
        <label>{t('title')}<input name="title" ref={titleField} maxLength={80} required /></label>
        <label>{t('description')}<textarea name="description" maxLength={500} rows={3} /></label>
        <button className="button primary" disabled={busy || loading}>{t('create')}</button>
      </form>
    </div>
    {selected && <CampaignDialog title={selected.archiving ? copy.archiveCampaign : selected.entry.campaign.title}
      onClose={() => setSelected(null)}>
      <p>{selected.archiving ? copy.archiveHelp : selected.entry.campaign.description || copy.noDescription}</p>
      <div className="dialog-actions">
        <button type="button" className="button secondary" onClick={() => setSelected(null)}>{t('cancel')}</button>
        {selected.archiving
          ? <button type="button" className="button primary" disabled={busy} onClick={() => { onArchive(selected.entry); setSelected(null); }}>{copy.archiveCampaign}</button>
          : filter !== 'archive' && selected.entry.role === 'OWNER' && <button type="button" className="quiet-button"
            onClick={() => setSelected({ ...selected, archiving: true })}>{copy.archiveCampaign}</button>}
      </div>
    </CampaignDialog>}
  </section>;
}

export function CampaignLobby({ campaign, members, scene, connected, busy, onBack, onEnter, onCharacters, onInvite, chat }: {
  campaign: Campaign; members: Member[]; scene: Scene | null; connected: boolean; busy: boolean;
  onBack: () => void; onEnter: () => void; onCharacters: () => void; onInvite: () => void;
  chat: ReactNode;
}) {
  const { t } = useTranslation();
  const copy = useExperienceCopy();
  const canManage = campaign.role === 'OWNER' || campaign.role === 'GM';
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, [campaign.campaign.id]);
  return <section className="hearth-page campaign-lobby">
    <button className="back-link" onClick={onBack}>← {t('back')}</button>
    <div className="lobby-layout">
      <div className="lobby-main">
        <header className="lobby-hero">
          <CampaignArt id={campaign.campaign.id} />
          <div className="lobby-heading"><p className="lobby-label">{copy.lobby}</p>
            <h1 ref={heading} tabIndex={-1}>{campaign.campaign.title}</h1><p>{campaign.campaign.description || copy.noDescription}</p>
          </div>
        </header>
        <div className="lobby-table">
          <section className="lobby-paper"><h2>{copy.party}</h2>
            <p>{canManage ? copy.hostPrep : copy.playerPrep}</p>
            <button type="button" className="button secondary" onClick={onCharacters}>{t('characterStudio')}</button>
          </section>
          <section className="lobby-paper"><h2>{copy.nextScene}</h2>
            <p>{scene?.title ?? copy.noActiveScene}</p>
            <button type="button" className="button primary" onClick={onEnter}>{t('open')} <span aria-hidden="true">↗</span></button>
          </section>
        </div>
      </div>
      <aside className="lobby-members" aria-labelledby="lobby-members-title">
        <h2 id="lobby-members-title">{copy.group}</h2>
        <span className={`live-status ${connected ? 'online' : ''}`} role="status"><i />{t(connected ? 'connection' : 'offline')}</span>
        {members.length ? <ul>{members.map((member) => <li key={member.userId}>
          <span className="lobby-avatar" aria-hidden="true">{Array.from(member.displayName)[0]?.toLocaleUpperCase()}</span>
          <span>{member.displayName}<small>{roleLabel(copy, member.role)}</small></span>
        </li>)}</ul> : <p className="muted">{copy.groupEmpty}</p>}
        {canManage && <button type="button" className="button secondary" disabled={busy} onClick={onInvite}>{t('invite')}</button>}
      </aside>
      <div className="lobby-chat">{chat}</div>
    </div>
  </section>;
}
