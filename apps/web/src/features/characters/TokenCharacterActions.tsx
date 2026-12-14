import { useStealth } from './Stealth';
import { useTurnEconomy } from './TurnEconomy';
import { BattleBar, type BattleControls } from './BattleBar';
import { hasExpandedDndRules } from '@nri/contracts/dnd';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import type { Socket } from 'socket.io-client';
import type { PublicToken } from '@nri/contracts';
import { characterPersistenceResponses, type AdjustLinkedCharacterResource, type BindTokenCharacter } from '@nri/contracts/character-persistence';
import { sheetProfileSchema, type SheetProfile } from '@nri/contracts/sheet-profile';
import {InventoryPanel} from './InventoryPanel';
import { CharacterRuleActions } from './CharacterRuleActions';
import { sceneActionTargets } from './boardActionTargets';
import { DndConcentrationBadge } from './DndConcentration';
import { isOfficialDnd } from './dndPresentationCopy';
import { appliesToCharacter } from './CharacterFields';
import { api } from '../../services/api';
import { characterMessage, english, russian } from './characterCopy';

type Link = ReturnType<typeof characterPersistenceResponses.tokenCharacter.parse>;
type Cards = ReturnType<typeof characterPersistenceResponses.characters.parse>;
type Intent = { method: 'PATCH' | 'POST'; path: string; body: BindTokenCharacter | AdjustLinkedCharacterResource };

export function TokenCharacterActions({ hud, campaignId, tokens, socket, connected, canManage, initialToken, onOpenSheet, onTrade, viewerId, boardTokens, pickBoardTarget }: {
  campaignId: string; tokens: PublicToken[]; socket: Socket; connected: boolean; canManage: boolean;
  hud?: BattleControls; initialToken?: string; onTrade?:(characterId:string)=>void;
  viewerId?: string;
  boardTokens?: readonly PublicToken[];
  pickBoardTarget?: (select: (id: string) => void) => void;
  onOpenSheet: (characterId: string, tokenId: string, tab?: 'sheet' | 'inventory') => void;
}) {
  const { t, i18n } = useTranslation();
  const copy = i18n.language.startsWith('ru') ? russian : english;
  const [open, setOpen] = useState(Boolean(initialToken));
  const [tokenId, setTokenId] = useState(initialToken??'');
  const [view, setView] = useState<{ tokenId: string; link: Link } | null>(null);
  const [cards, setCards] = useState<Cards['items']>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [intent, setIntent] = useState<Intent | null>(null);
  const [busy, setBusy] = useState(false);
  const [actions,setActions]=useState(false);
  const [journalRevision, setJournalRevision] = useState(0);
  const [images, setImages] = useState<{ characterId: string; profile: SheetProfile } | null>(null);
  const [artStatus, setArtStatus] = useState('');
  const artUpload = useRef<{ image: string; characterId: string; assetId: string } | null>(null);
  const selected = tokens.find(({ id }) => id === tokenId);
  const link = view?.tokenId === tokenId ? view.link : null;
  const request = useRef(0);
  const sending = useRef(false);
  const activeToken = useRef('');
  activeToken.current = connected && open && selected ? selected.id : '';
  const base = `/api/campaigns/${campaignId}`;
  const path = `${base}/tokens/${tokenId}/character`;
  const sheet = link?.sheet;
  const board = selected && boardTokens ? { sceneId: selected.sceneId, sourceTokenId: selected.id, pick: pickBoardTarget,
    targets: sceneActionTargets(selected.sceneId, boardTokens, canManage, i18n.language.startsWith('ru')) } : undefined;
  const artwork = sheet && images?.characterId === sheet.character.id ? images.profile : null;
  const load = useCallback(async () => {
    const version = ++request.current;
    if (!tokenId || activeToken.current !== tokenId) return;
    try {
      const current = characterPersistenceResponses.tokenCharacter.parse(await api(path));
      if (request.current === version && activeToken.current === tokenId) setView({ tokenId, link: current });
    } catch (cause) {
      if (request.current === version && activeToken.current === tokenId) {
        setView(null);
        setStatus((cause as Error).message);
      }
    }
  }, [path, tokenId]);

  async function loadCards(cursor: string | null = null) {
    try {
      const params = new URLSearchParams({ limit: '100' });
      if (cursor) params.set('cursor', cursor);
      const result = characterPersistenceResponses.characters.parse(await api(`${base}/characters?${params}`));
      const available = result.items.filter(({ archivedAt }) => !archivedAt);
      setCards((current) => cursor ? [...current, ...available] : available);
      setNextCursor(result.nextCursor);
    } catch (cause) { setStatus((cause as Error).message); }
  }

  useEffect(() => {
    if (!connected || !open || !selected) {
      setView(null);
      return;
    }
    const invalidate = ({ campaignId: affected }: { campaignId: string }) => {
      if (affected === campaignId) {
        setJournalRevision(value => value + 1);
        void load();
      }
    };
    void load();
    socket.on('character:changed', invalidate);
    return () => { request.current++; socket.off('character:changed', invalidate); };
  }, [campaignId, connected, load, open, selected?.id, selected?.version, socket]);

  useEffect(() => {
    if (hud || !initialToken || !open || !connected || !sheet) return;
    const characterId = sheet.character.id;
    const controller = new AbortController();
    void api(`${base}/characters/${characterId}/profile`, { signal: controller.signal }).then(value => {
      if (!controller.signal.aborted) setImages({ characterId, profile: sheetProfileSchema.parse(value) });
    }).catch(() => {
      if (!controller.signal.aborted) setImages(null);
    });
    return () => controller.abort();
  }, [base, connected, initialToken, open, sheet?.character.id, sheet?.character.revision]);

  async function send(command: Intent) {
    if (!connected || !selected || sending.current) return;
    sending.current = true;
    setBusy(true);
    setStatus('');
    try {
      const result = characterPersistenceResponses.tokenCharacter.parse(await api(command.path, {
        method: command.method, body: JSON.stringify(command.body), recoverable: 'scene',
      }));
      if (activeToken.current === tokenId) {
        request.current++;
        setView({ tokenId, link: result });
        setIntent(null);
      }
    } catch (cause) {
      if (activeToken.current !== tokenId) return;
      const code = (cause as Error).message;
      setStatus(code);
      setIntent(code === 'OUTCOME_UNKNOWN' ? command : null);
      void load();
    } finally { sending.current = false; setBusy(false); }
  }

  async function applyTokenArtwork() {
    if (!canManage || !connected || !selected || !sheet || !link || !artwork?.tokenImage || sending.current) return;
    const isRu = i18n.language.startsWith('ru');
    if (!window.confirm(isRu ? 'Показать изображение участникам, которым виден этот токен?' : 'Show this artwork to participants who can see the token?')) return;
    const image = artwork.tokenImage;
    const characterId = sheet.character.id;
    sending.current = true;
    setBusy(true);
    setArtStatus('');
    try {
      let upload = artUpload.current;
      if (upload?.image !== image || upload.characterId !== characterId) {
        const pixelBytes = Uint8Array.from(atob(image.slice('data:image/webp;base64,'.length)), char => char.charCodeAt(0));
        const artwork = new Blob([pixelBytes], { type: 'image/webp' });
        const body = new FormData();
        const name = sheet.character.name.replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);
        body.append('file', artwork, name + '-token.webp');
        const result = await api<{ assets: Array<{ id: string }>; failures?: Array<{ error: string }> }>(`${base}/assets?category=TOKEN`, {
          method: 'POST', body, recoverable: 'scene',
        });
        if (!result.assets[0]) throw Error(result.failures?.[0]?.error ?? 'INVALID_IMAGE');
        upload = { image, characterId, assetId: result.assets[0].id };
        artUpload.current = upload;
      }
      await api(`/api/tokens/${tokenId}`, { method: 'PATCH', recoverable: 'scene',
        body: JSON.stringify({ imageAssetId: upload.assetId, expectedVersion: link.tokenVersion }) });
      setArtStatus(isRu ? 'Изображение токена установлено.' : 'Token artwork applied.');
    } catch (reason) {
      setArtStatus(characterMessage((reason as Error).message, copy));
      void load();
    } finally { sending.current = false; setBusy(false); }
  }

  const stealth=useStealth(socket,campaignId,selected,boardTokens,hud?.showZones,
    [journalRevision,hud?.turnVersion].join('/'),canManage,i18n.language.startsWith('ru'));
  const turn=useTurnEconomy(socket,campaignId,tokenId,connected ? hud?.turnVersion??0 : 0,
    [journalRevision,selected?.version,sheet?.character.revision].join('/'),canManage);
  if (!tokens.length) return null;
  const disabled = !connected || busy || Boolean(intent);
  if (hud) {
    if (!selected || !connected) return null;
    // Leave the entrance clear on ordinary maps. The compact hero card already
    // provides the basic commands for unlinked figures outside initiative.
    if (!sheet && !hud.spatial && !hud.turnVersion) return null;
    const ru = i18n.language.startsWith('ru');
    if (!sheet || sheet.character.pin.formatVersion !== 2 || sheet.character.archivedAt)
      return <BattleBar controls={{...hud,stealth,turn,portrait:selected.imageAssetId}} storage="" name={selected.name} actions={[]} cards={[]} values={{}} ru={ru}
        translated={false} choose={()=>{}} close={()=>{}} busy={disabled} current="" />;
    return <CharacterRuleActions key={sheet.character.id} path={base+'/characters/'+sheet.character.id}
      hud={{...hud,stealth,turn,portrait:selected.imageAssetId,
        maximum:sheet.character.derived['hit-points-max'],defence:sheet.character.derived['armour-class'],
        inventory:()=>onOpenSheet(sheet.character.id,tokenId,'inventory'),
        sheet:()=>onOpenSheet(sheet.character.id,tokenId),name:sheet.character.name,values:sheet.character.values}} revision={sheet.character.revision}
      manager={canManage} disabled={disabled} refresh={journalRevision} onCommitted={()=>void load()}
      viewerId={viewerId} board={board} packageId={sheet.character.pin.packageId} packageVersion={sheet.character.pin.version}/>;
  }
  return <details open={initialToken?true:undefined} className="token-character-panel" onToggle={(event) => {
    const shown = event.currentTarget.open;
    setOpen(shown);
    if (shown && canManage) void loadCards();
  }}>
    <summary>{t('tokenCharacter')}</summary>
    {!initialToken&&<label>{t('tokenCharacterSelect')} <select value={selected?.id ?? ''} disabled={disabled} onChange={(event) => {
      setView(null);
      setStatus('');
      setIntent(null);
      setTokenId(event.target.value);
    }}>
      <option value="">{t('tokenCharacterChoose')}</option>
      {tokens.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
    </select></label>}
    {canManage && selected && link && <label>{t('tokenCharacterBinding')} <select
      value={sheet?.character.id ?? ''} disabled={disabled} onChange={(event) => void send({
        method: 'PATCH', path, body: { expectedTokenVersion: link.tokenVersion, characterId: event.target.value || null },
      })}>
      <option value="">{t('tokenCharacterUnbound')}</option>
      {sheet && !cards.some(({ id }) => id === sheet.character.id) && <option value={sheet.character.id}>{sheet.character.name}</option>}
      {cards.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
    </select></label>}
    {canManage && nextCursor && <button className="quiet-button" type="button" disabled={disabled}
      onClick={() => void loadCards(nextCursor)}>{t('tokenCharacterLoadMore')}</button>}
    {canManage && selected && link?.linked && !sheet && <button className="quiet-button" type="button" disabled={disabled}
      onClick={() => void send({ method: 'PATCH', path, body: { expectedTokenVersion: link.tokenVersion, characterId: null } })}>
      {t('tokenCharacterDetach')}
    </button>}
    {sheet && <div>
      {initialToken && artwork?.portrait && <img className="sheet-portrait" src={artwork.portrait} alt="" />}
      <strong>{sheet.character.name}</strong>
      {initialToken && typeof sheet.character.derived['armour-class'] === 'number' && <span className="token-character-armour">
        {i18n.language.startsWith('ru') ? 'КД' : 'AC'} {sheet.character.derived['armour-class']}</span>}
      {initialToken && !actions && isOfficialDnd(sheet.character.pin.packageId) && hasExpandedDndRules(sheet.character.pin.version) &&
        <DndConcentrationBadge path={`${base}/characters/${sheet.character.id}`} version={sheet.character.revision + journalRevision}
          ru={i18n.language.startsWith('ru')} />}
      <button type="button" className="quiet-button" disabled={!connected}
        onClick={() => onOpenSheet(sheet.character.id, tokenId)}>{t('tokenCharacterOpenSheet')}</button>
      {initialToken && canManage && artwork?.tokenImage && <button type="button" className="quiet-button" disabled={disabled}
        onClick={() => void applyTokenArtwork()}>{i18n.language.startsWith('ru') ? 'Применить изображение токена' : 'Apply token artwork'}</button>}
      {artStatus && <small role="status">{artStatus}</small>}
      {initialToken&&onTrade&&<button type="button" onClick={()=>onTrade(sheet.character.id)}>{i18n.language.startsWith('ru')?'Обмен и добыча':'Trade and loot'}</button>}
      {initialToken&&<HudPack key={sheet.character.id} campaignId={campaignId} characterId={sheet.character.id} manager={canManage} ru={i18n.language.startsWith('ru')}/>}
      {sheet.form.fields.filter(field => field.kind === 'resource').filter(field => appliesToCharacter(field, sheet.character.values)).map((field) => {
        const value = Number(sheet.character.values[field.id]);
        const derivedMax = field.id === 'hit-points' ? sheet.character.derived['hit-points-max'] : undefined;
        const max = typeof derivedMax === 'number' ? derivedMax : field.max;
        const adjust = (delta: -1 | 1) => void send({ method: 'POST', path: path + '/resources/adjust',
          body: { expectedCharacterId: sheet.character.id, expectedRevision: sheet.character.revision, fieldId: field.id, delta },
        });
        return <div key={field.id} className="token-character-resource">
          <span>{field.label} <output>{value} / {max}</output></span>
          <button type="button" className="quiet-button" aria-label={t('tokenCharacterDecrease', { label: field.label })} disabled={disabled || !field.editable || value <= field.min} onClick={() => adjust(-1)}>−</button>
          <button type="button" className="quiet-button" aria-label={t('tokenCharacterIncrease', { label: field.label })} disabled={disabled || !field.editable || value >= max} onClick={() => adjust(1)}>＋</button>
        </div>;
      })}
    </div>}
    {initialToken&&sheet?.character.pin.formatVersion===2&&!sheet.character.archivedAt&&<><button aria-expanded={actions} onClick={()=>setActions(!actions)}>{i18n.language.startsWith('ru')?'Игровые действия':'Game actions'}</button>
      {actions&&<CharacterRuleActions key={sheet.character.id} path={base+'/characters/'+sheet.character.id} revision={sheet.character.revision}
        manager={canManage} disabled={disabled} refresh={link!.tokenVersion + journalRevision} onCommitted={()=>void load()} viewerId={viewerId} board={board}
        packageId={sheet.character.pin.packageId} packageVersion={sheet.character.pin.version}/>}</>}
    {selected && link && !link.linked && !canManage && <small>{t('tokenCharacterUnbound')}</small>}
    {status && <small role="status">{characterMessage(status, copy)}</small>}
    {intent && <button className="quiet-button" type="button" disabled={busy || !connected}
      onClick={() => void send(intent)}>{t('tokenCharacterRetry')}</button>}
  </details>;
}

function HudPack({campaignId,characterId,manager,ru}:{campaignId:string;characterId:string;manager:boolean;ru:boolean}){
  const [mode,setMode]=useState<'inventory'|'equipment'|null>(null);
  return <div><button type="button" aria-expanded={mode==='inventory'} onClick={()=>setMode(mode==='inventory'?null:'inventory')}>{ru?'Инвентарь':'Inventory'}</button>
    <button type="button" aria-expanded={mode==='equipment'} onClick={()=>setMode(mode==='equipment'?null:'equipment')}>{ru?'Экипировка':'Equipment'}</button>
    {mode&&<InventoryPanel campaignId={campaignId} characterId={characterId} manager={manager} equipment={mode==='equipment'}/>}</div>;
}
