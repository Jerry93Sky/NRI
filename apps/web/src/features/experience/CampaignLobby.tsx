import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import type { Socket } from 'socket.io-client';
import { lobbyStateSchema, type LobbyChange, type LobbyState } from '@nri/contracts/lobby';
import { api } from '../../services/api';
import type { Campaign, Member, Scene } from '../tabletop/models';
import { english, roleLabel, russian } from './experienceCopy';
import { InstrumentIcon } from './InstrumentIcon';
import './sessionSpaces.css';

const en = {
  gathering: 'Gathering', playing: 'In session', begin: 'Start session', end: 'End session',
  ready: 'Ready', waiting: 'Preparing', setReady: 'Mark ready', unsetReady: 'Return to preparation',
  layout: 'Swap materials', applications: 'Applications', layoutConflict: 'The table changed. Review it and try again.',
};
const ru: typeof en = {
  gathering: 'Сбор группы', playing: 'Идёт сессия', begin: 'Начать сессию', end: 'Завершить сессию',
  ready: 'Готов', waiting: 'Подготовка', setReady: 'Отметить готовность', unsetReady: 'Вернуться к подготовке',
  layout: 'Поменять материалы местами', applications: 'Заявки', layoutConflict: 'Состояние стола изменилось. Проверьте его и повторите действие.',
};

export function CampaignLobby({ campaign, userId, socket, members, scene, connected, busy, onBack, onEnter, onAddMap, onCharacters, onApplications, onInvite, chat, adventure }: {
  campaign: Campaign; userId: string; socket: Socket; members: Member[]; scene: Scene | null; connected: boolean; busy: boolean;
  onBack: () => void; onEnter: () => void; onCharacters: () => void; onApplications: () => void; onInvite: () => void; chat: ReactNode; adventure?: ReactNode;
  onAddMap?: () => void;
}) {
  const { t, i18n } = useTranslation();
  const isRussian = i18n.resolvedLanguage?.startsWith('ru');
  const copy = isRussian ? russian : english;
  const labels = isRussian ? ru : en;
  const canManage = campaign.role === 'OWNER' || campaign.role === 'GM';
  const id = campaign.campaign.id;
  const path = '/api/campaigns/' + id + '/lobby';
  const heading = useRef<HTMLHeadingElement>(null);
  const [state, setState] = useState<LobbyState | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState('');
  const mutation = useRef<AbortController | null>(null);
  const [saving, setSaving] = useState(false);
  const ownReady = Boolean(state?.ready.includes(userId));

  useEffect(() => { heading.current?.focus(); }, [id]);
  useEffect(() => {
    const invalidate = (event: { campaignId: string }) => {
      if (event.campaignId === id) setRefresh((old) => old + 1);
    };
    socket.on('lobby:changed', invalidate);
    return () => { socket.off('lobby:changed', invalidate); mutation.current?.abort(); };
  }, [socket, id]);
  useEffect(() => {
    if (!connected) { setState(null); return; }
    const controller = new AbortController();
    void api(path, { signal: controller.signal }).then((result) => {
      if (!controller.signal.aborted) setState(lobbyStateSchema.parse(result));
    }).catch((cause: Error) => {
      if (!controller.signal.aborted) { setState(null); setError(cause.message); }
    });
    return () => controller.abort();
  }, [path, connected, refresh]);

  async function change(input: LobbyChange, enter = false) {
    if (mutation.current || !connected) return;
    const controller = new AbortController();
    mutation.current = controller;
    setSaving(true);
    setError('');
    try {
      const result = await api(path, { method: 'PATCH', body: JSON.stringify(input), signal: controller.signal });
      if (controller.signal.aborted) return;
      setState(lobbyStateSchema.parse(result));
      if (enter) onEnter();
    } catch (cause) {
      if (!controller.signal.aborted) setError((cause as Error).message);
    } finally {
      mutation.current = null;
      if (!controller.signal.aborted) { setSaving(false); setRefresh((old) => old + 1); }
    }
  }
  const disabled = !connected || !state || saving;
  const sceneNote = <article className="briefing-item chart-item" key="scene">
    <div className="chart-sketch" aria-hidden="true">
      {scene?.backgroundAssetId && canManage ? <img src={'/api/assets/' + scene.backgroundAssetId + '?variant=thumbnail'} alt="" /> : <InstrumentIcon name="compass" />}
    </div>
    <div><small>{copy.nextScene}</small><h2>{scene?.title ?? copy.noActiveScene}</h2></div>
    <button className="button primary" onClick={onEnter}>{t('open')} <span aria-hidden="true">↗</span></button>
  </article>;
  const partyNote = <article className="briefing-item dossier-item" key="party">
    <InstrumentIcon name="sheet" /><div><h2>{copy.party}</h2><p>{canManage ? copy.hostPrep : copy.playerPrep}</p></div>
    <div className="briefing-actions"><button className="button secondary" onClick={onCharacters}>{t('characterStudio')}</button>
      <button className="quiet-button" onClick={onApplications}>{labels.applications}</button></div>
  </article>;
  return <section className="hearth-page campaign-lobby meeting-room">
    <div className="meeting-toolbar"><button className="back-link" onClick={onBack}>← {t('back')}</button>
      <span>{copy.lobby}</span></div>
    <div className="meeting-layout">
      <div className="meeting-table">
        <header className="meeting-title"><p><InstrumentIcon name="lamp" /> {state ? (state.playing ? labels.playing : labels.gathering) : t('loading')}</p>
          <h1 ref={heading} tabIndex={-1}>{campaign.campaign.title}</h1>
          {campaign.campaign.description && <p className="meeting-description">{campaign.campaign.description}</p>}
        </header>
        {canManage && onAddMap && !scene && <div className="first-session-lobby">
          <p>{isRussian ? 'Добавьте карту, пригласите друзей и покажите им готовую сцену за столом.'
            : 'Add a map, invite friends, then share the scene from the tabletop.'}</p>
          <button type="button" className="button primary" onClick={onAddMap}>{isRussian ? 'Добавить карту' : 'Add a map'}</button>
        </div>}
        <div className="briefing-materials">{state?.sceneFirst === false ? [partyNote, sceneNote] : [sceneNote, partyNote]}</div>
        {adventure}
        {canManage && <div className="meeting-manage">
          <button type="button" className="quiet-button" disabled={disabled} onClick={() => state && void change({
            action: 'layout', sceneFirst: !state.sceneFirst, expectedVersion: state.version,
          })}><InstrumentIcon name="layout" />{labels.layout}</button>
          <button type="button" className="button secondary" disabled={disabled} onClick={() => state && void change({
            action: 'session', playing: !state.playing, expectedVersion: state.version,
          }, !state.playing)}>{state?.playing ? labels.end : labels.begin}</button>
        </div>}
      </div>
      <aside className="lobby-members meeting-side" aria-labelledby="lobby-members-title">
        <span className={`live-status ${connected ? 'online' : ''}`} role="status"><i />{t(connected ? 'connection' : 'offline')}</span>
        <h2 id="lobby-members-title">{copy.group} <small>{members.length}</small></h2>
        {members.length ? <ul>{members.map((member) => <li key={member.userId}>
          <span className="lobby-avatar" aria-hidden="true">{Array.from(member.displayName)[0]?.toLocaleUpperCase()}</span>
          <div className="meeting-person"><strong>{member.displayName}</strong><small>{roleLabel(copy, member.role)}</small></div>
          {state && !state.playing && <span className="meeting-ready" data-ready={state.ready.includes(member.userId)}>{state.ready.includes(member.userId) ? labels.ready : labels.waiting}</span>}
        </li>)}</ul> : <p className="muted">{copy.groupEmpty}</p>}
        {state && !state.playing && <button className="button secondary" disabled={disabled} aria-pressed={ownReady}
          onClick={() => void change({ action: 'ready', ready: !ownReady, expectedVersion: state.version })}>{ownReady ? labels.unsetReady : labels.setReady}</button>}
        {canManage && <button className="quiet-button" disabled={busy} onClick={onInvite}><InstrumentIcon name="people" />{t('invite')}</button>}
      </aside>
      <div className="meeting-chat">{chat}</div>
    </div>
    {error && <p className="form-error" role="alert">{error === 'REVISION_CONFLICT' ? labels.layoutConflict : copy.requestFailed}</p>}
  </section>;
}
