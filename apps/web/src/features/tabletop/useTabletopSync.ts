import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from 'react';
import type { Socket } from 'socket.io-client';
import type { PublicSceneLayer, PublicSceneObject, PublicToken } from '@nri/contracts';
import { api, RequestRateLimited } from '../../services/api';
import type { Campaign, ChatItem, InitiativeView, Member, RollItem, Scene, SharedPointer, User } from './models';

type Options = {
  user: User | null;
  campaign: Campaign | null;
  preferredSceneId?: string;
  socket: Socket;
  setCampaign: Dispatch<SetStateAction<Campaign | null>>;
  setCampaigns: Dispatch<SetStateAction<Campaign[]>>;
  setError: Dispatch<SetStateAction<string>>;
  onRollReceipt: (campaignId: string, requestId: string) => void;
  setUser: Dispatch<SetStateAction<User | null>>;
};
type TokenChange = (tokens: PublicToken[]) => PublicToken[];
type TokenSnapshot = { sceneId: string; changes: TokenChange[] };

function mergeChat(current: ChatItem[], incoming: ChatItem[]) {
  const byId = new Map(incoming.map((item) => [item.id, { ...item, private: Boolean(item.private || item.recipientId) } as ChatItem]));
  for (const item of current) byId.set(item.id, item);
  return [...byId.values()].sort((left, right) => (left.createdAt ?? '').localeCompare(right.createdAt ?? '')).slice(-100);
}

function mergeToken(items: PublicToken[], next: PublicToken, canManage: boolean) {
  const previous = items.find((item) => item.id === next.id);
  if (!previous) return [...items, next];
  if (previous.version > next.version) return items;
  const ownerNote = next.ownerNote ?? (previous.ownerUserId === next.ownerUserId ? previous.ownerNote : undefined);
  const projection = canManage && previous.hidden !== undefined && next.hidden === undefined
    ? { ...previous, ...next, resources: previous.resources }
    : next;
  const token = ownerNote === undefined ? projection : { ...projection, ownerNote };
  return items.map((item) => item.id === next.id ? token : item);
}

function latestInitiative(current: InitiativeView, next: InitiativeView) {
  if (current.tracker && (!next.tracker || current.tracker.version > next.tracker.version)) return current;
  return next;
}

export function useTabletopSync({ user, campaign, preferredSceneId, socket, setCampaign, setCampaigns, setError, setUser, onRollReceipt }: Options) {
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [scene, updateScene] = useState<Scene | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [tokens, setTokens] = useState<PublicToken[]>([]);
  const [layers, setLayers] = useState<PublicSceneLayer[]>([]);
  const [objects, setObjects] = useState<PublicSceneObject[]>([]);
  const [activeLayerId, setActiveLayerId] = useState('');
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [rolls, setRolls] = useState<RollItem[]>([]);
  const [initiative, updateInitiative] = useState<InitiativeView>({ tracker: null, entries: [] });
  const [connected, setConnected] = useState(false);
  const [sceneLoad, setSceneLoad] = useState<'loading' | 'ready' | 'error'>('loading');
  const retryScene = useRef<() => void>(() => {});
  const campaignId = campaign?.campaign.id ?? null;
  const role = campaign?.role;
  const userId = user?.id;
  const campaignIdRef = useRef(campaignId);
  campaignIdRef.current = campaignId;
  const scope = `${userId ?? ''}:${campaignId ?? ''}:${role ?? ''}`;
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  const scopeIdentity = useMemo(() => Symbol(), [scope]);
  const currentScopeIdentity = useRef(scopeIdentity);
  currentScopeIdentity.current = scopeIdentity;
  const isCurrentScope = useCallback(() => currentScopeIdentity.current === scopeIdentity, [scopeIdentity]);
  const setInitiative = useCallback((view: InitiativeView) => {
    if (isCurrentScope()) updateInitiative((current) => latestInitiative(current, view));
  }, [isCurrentScope]);
  const sceneIdRef = useRef<string | null>(null);
  const preferredSceneIdRef = useRef(preferredSceneId);
  preferredSceneIdRef.current = preferredSceneId;
  const sceneRequest = useRef(0);
  const contentRequest = useRef(0);
  const tokenSnapshot = useRef<TokenSnapshot | null>(null);

  const clearScene = useCallback(() => {
    sceneIdRef.current = null;
    tokenSnapshot.current = null;
    contentRequest.current++;
    updateScene(null);
    setTokens([]);
    setLayers([]);
    setObjects([]);
    setActiveLayerId('');
  }, []);

  const setScene = useCallback((value: Scene | null) => {
    if (value === null) clearScene();
    else if (sceneIdRef.current === value.id && value.campaignId === campaignIdRef.current) {
      updateScene((current) => current && current.version > value.version ? current : value);
    }
  }, [clearScene]);

  const reloadSceneTokens = useCallback(async (sceneId: string) => {
    if (sceneIdRef.current !== sceneId) return;
    const currentScope = scopeRef.current;
    const snapshot: TokenSnapshot = { sceneId, changes: [] };
    tokenSnapshot.current = snapshot;
    const active = () => scopeRef.current === currentScope && sceneIdRef.current === sceneId && tokenSnapshot.current === snapshot;
    try {
      const list = await api<PublicToken[]>(`/api/scenes/${sceneId}/tokens`);
      if (active()) setTokens(snapshot.changes.reduce((items, apply) => apply(items), list));
    } catch (error) {
      if (active()) setError((error as Error).message);
    } finally {
      if (active()) tokenSnapshot.current = null;
    }
  }, [setError]);

  const reloadSceneContent = useCallback(async (sceneId: string, refreshTokens = false) => {
    if (sceneIdRef.current !== sceneId) return;
    const tokenLoad = refreshTokens ? reloadSceneTokens(sceneId) : undefined;
    const request = ++contentRequest.current;
    const currentScope = scopeRef.current;
    const active = () => scopeRef.current === currentScope && sceneIdRef.current === sceneId && contentRequest.current === request;
    try {
      const [nextLayers, nextObjects] = await Promise.all([
        api<PublicSceneLayer[]>(`/api/scenes/${sceneId}/layers`),
        api<PublicSceneObject[]>(`/api/scenes/${sceneId}/objects`),
      ]);
      if (!active()) return;
      const readableLayers = new Set(nextLayers.map(({ id }) => id));
      setLayers(nextLayers);
      setObjects(nextObjects.filter(({ layerId }) => readableLayers.has(layerId)));
      setActiveLayerId((current) => nextLayers.some((layer) => layer.id === current) ? current : nextLayers.find((layer) => layer.kind === 'OBJECTS')?.id ?? nextLayers[0]?.id ?? '');
    } catch (error) { if (active()) setError((error as Error).message); }
    finally { await tokenLoad; }
  }, [reloadSceneTokens, setError]);

  const openScene = useCallback(async (next: Scene) => {
    if (next.campaignId !== campaignIdRef.current) return;
    if (sceneIdRef.current !== next.id) clearScene();
    sceneIdRef.current = next.id;
    updateScene((current) => current?.id === next.id && current.version > next.version ? current : next);
    await reloadSceneContent(next.id, true);
  }, [clearScene, reloadSceneContent]);

  const followFloor = useCallback(async (destination: string) => {
    const id = campaignIdRef.current;
    if (!id) return;
    const request = ++sceneRequest.current;
    const list = await api<Scene[]>(`/api/campaigns/${id}/scenes`);
    if (!isCurrentScope() || sceneRequest.current !== request || campaignIdRef.current !== id) return;
    const next = list.find(item => item.id === destination);
    if (!next) return;
    setScenes(list);
    await openScene(next);
  }, [isCurrentScope, openScene]);

  useLayoutEffect(() => {
    clearScene();
    setScenes([]);
    setMessages([]);
    setRolls([]);
    setMembers([]);
    updateInitiative({ tracker: null, entries: [] });
    setConnected(false);
    setSceneLoad('loading');
  }, [scope, clearScene]);

  useEffect(() => {
    if (!campaignId || !userId) return;
    let active = true;
    const current = () => active && isCurrentScope();
    const canManage = role === 'OWNER' || role === 'GM';
    const report = (error: Error) => { if (current()) setError(error.message); };
    let initiativeRequest = 0;
    let membersRequest = 0;
    let campaignReconcileRequest = 0;
    let sceneRetry: ReturnType<typeof setTimeout> | undefined;
    const refreshInitiative = () => {
      const revision = ++initiativeRequest;
      void api<InitiativeView>(`/api/campaigns/${campaignId}/initiative`).then((view) => {
        if (current() && revision === initiativeRequest) {
          if (!view.tracker) updateInitiative(view);
          else setInitiative(view);
        }
      }).catch(report);
    };

    const refreshScenes = async (refreshContent = false) => {
      const request = ++sceneRequest.current;
      clearTimeout(sceneRetry);
      if (!sceneIdRef.current) setSceneLoad('loading');
      const list = await api<Scene[]>(`/api/campaigns/${campaignId}/scenes`).catch((error: Error) => {
        if (!current() || sceneRequest.current !== request) return;
        setSceneLoad('error');
        if (error instanceof RequestRateLimited) {
          sceneRetry = setTimeout(() => { if (current()) void refreshScenes(true); }, error.retryAfterMs + 250);
        } else report(error);
      });
      if (!list || !current() || sceneRequest.current !== request) return;
      setSceneLoad('ready');
      setScenes(list);
      const next = (canManage ? list.find((item) => item.id === (sceneIdRef.current ?? preferredSceneIdRef.current)) : undefined)
        ?? list.find((item) => item.isActive) ?? list[0];
      if (next && sceneIdRef.current === next.id && !refreshContent) {
        updateScene((currentScene) => currentScene && currentScene.version > next.version ? currentScene : next);
      } else if (next) await openScene(next);
      else clearScene();
    };
    retryScene.current = () => { if (current()) void refreshScenes(true); };

    const refreshMembers = () => {
      const request = ++membersRequest;
      void api<Member[]>(`/api/campaigns/${campaignId}/members`).then((list) => {
        if (current() && request === membersRequest) setMembers(list);
      }).catch(report);
    };

    const refreshCampaign = (refreshContent = false) => {
      void refreshScenes(refreshContent).catch(report);
      refreshMembers();
      void api<ChatItem[]>(`/api/campaigns/${campaignId}/messages`).then((list) => { if (current()) setMessages((prev) => mergeChat(prev, list)); }).catch(report);
      refreshInitiative();
    };

    const reconcileCampaignAvailability = async (rejoin = false) => {
      const request = scopeRef.current;
      const revision = ++campaignReconcileRequest;
      try {
        const campaigns = await api<Campaign[]>('/api/campaigns');
        if (scopeRef.current !== request || !isCurrentScope() || revision !== campaignReconcileRequest) return;
        const currentCampaign = campaigns.find((item) => item.campaign.id === campaignId);
        if (!currentCampaign) { closeCampaign(campaignId); return; }
        if (currentCampaign.role !== role) { changeRole(currentCampaign.role); return; }
        if (rejoin && socket.connected) {
          socket.emit('campaign:join', campaignId, (result: { role?: string; error?: string }) => {
            if (!current() || revision !== campaignReconcileRequest) return;
            if (result.error === 'FORBIDDEN') { closeCampaign(campaignId); return; }
            if (result.role && result.role !== role) { changeRole(result.role); return; }
            setConnected(true);
            refreshCampaign(true);
          });
        }
        setCampaigns((items) => items.map((item) => item.campaign.id === campaignId ? currentCampaign : item));
        setCampaign((item) => item?.campaign.id === campaignId ? currentCampaign : item);
      } catch (error) { if (current()) setError((error as Error).message); }
    };

    const closeCampaign = (removedId: string) => {
      setCampaigns((items) => items.filter((item) => item.campaign.id !== removedId));
      setCampaign((item) => item?.campaign.id === removedId ? null : item);
      if (removedId === campaignId) clearScene();
    };

    const changeRole = (nextRole: string) => {
      if (nextRole === role) return;
      const update = (entry: Campaign) => entry.campaign.id === campaignId ? { ...entry, role: nextRole } : entry;
      clearScene();
      setCampaign((entry) => entry ? update(entry) : entry);
      setCampaigns((entries) => entries.map(update));
    };

    const onConnect = () => {
      socket.emit('campaign:join', campaignId, (result: { role?: string; error?: string }) => {
        if (!current()) return;
        if (result.error === 'FORBIDDEN') { closeCampaign(campaignId); return; }
        if (result.error) { if (result.error !== 'JOIN_CANCELLED') setError(result.error); return; }
        if (result.role && result.role !== role) { changeRole(result.role); return; }
        setConnected(true);
        // Changes to visibility may have happened while this socket was outside the campaign room.
        refreshCampaign(true);
      });
    };

    const onDisconnect = (reason: string) => {
      if (!current()) return;
      setConnected(false);
      if (reason !== 'io server disconnect') return;
      void api<{ user: User }>('/api/auth/me').then(() => {
        if (current()) socket.connect();
      }).catch((error: Error) => {
        if (current() && error.message === 'UNAUTHENTICATED') {
          setCampaign(null);
          setCampaigns([]);
          setUser(null);
        }
      });
    };

    const applyTokenChange = (id: string, change: TokenChange) => {
      if (!current() || sceneIdRef.current !== id) return;
      const snapshot = tokenSnapshot.current;
      if (snapshot?.sceneId === id) snapshot.changes.push(change);
      setTokens(change);
    };
    const onToken = (token: PublicToken) => {
      // A delayed manager projection must not enter a Player store after a role change.
      if (!canManage && (token.hidden !== undefined || token.gmNote !== undefined || token.ownerNote !== undefined)) return;
      applyTokenChange(token.sceneId, (items) => mergeToken(items, token, canManage));
    };
    const onTokenHidden = ({ id, sceneId }: { id: string; sceneId: string }) => {
      applyTokenChange(sceneId, (items) => items.filter((item) => item.id !== id));
    };
    const onOwnerNote = ({ id, ownerUserId, ownerNote, version }: { id: string; ownerUserId: string; ownerNote: string; version: number }) => {
      const sceneId = sceneIdRef.current;
      if (!sceneId || ownerUserId !== userId) return;
      applyTokenChange(sceneId, (items) => items.map((item) => item.id === id && item.ownerUserId === userId && item.version === version ? { ...item, ownerNote } : item));
    };

    const onChat = (item: ChatItem) => {
      if (item.recipientId && item.senderId !== userId && item.recipientId !== userId) return;
      if (current() && item.campaignId === campaignId) setMessages((items) => mergeChat(items, [item]));
    };
    const onDice = ({ requestId, ...roll }: RollItem & { userId: string; requestId?: string }) => {
      if (current() && roll.campaignId === campaignId && (canManage || !roll.hidden)) {
        if (requestId && roll.id && roll.userId === userId) onRollReceipt(campaignId, requestId);
        setRolls((items) => roll.id && items.some((item) => item.id === roll.id) ? items : [...items.slice(-19), roll]);
      }
    };
    const onPointer = (pointer: SharedPointer) => {
      if (current() && pointer.sceneId === sceneIdRef.current && pointer.userId !== userId) window.dispatchEvent(new CustomEvent('nri-shared-pointer', { detail: pointer }));
    };
    const onSceneUpdated = ({ scene: updated, focusCamera }: { focusCamera?:boolean; scene: Partial<Scene> & { id: string; campaignId?: string } }) => {
      if (current() && (!updated.campaignId || updated.campaignId === campaignId)) {
        if(focusCamera&&sceneIdRef.current===updated.id)window.dispatchEvent(new CustomEvent('nri-focus-camera',{detail:updated}));
        void refreshScenes().catch(report);
      }
    };
    const onDrawingPermission = ({ id }: { id: string }) => {
      if (current() && id === campaignId) void reconcileCampaignAvailability();
    };
    const onSceneActivated = (event: { campaignId?: string }) => {
      if (current() && (!event.campaignId || event.campaignId === campaignId)) {
        void refreshScenes().catch(report);
        refreshInitiative();
      }
    };
    const onMembershipChanged = (event: { campaignId?: string; userId: string; role?: string }) => {
      if (!current() || (event.campaignId && event.campaignId !== campaignId)) return;
      if (event.userId === userId) {
        socket.emit('campaign:join', campaignId, (result: { role?: string; error?: string }) => {
          if (!current()) return;
          if (result.error === 'FORBIDDEN') { closeCampaign(campaignId); return; }
          if (!result.error) void reconcileCampaignAvailability();
        });
      } else refreshMembers();
    };
    const onRosterChanged = (event: { campaignId: string }) => {
      if (current() && event.campaignId === campaignId) refreshMembers();
    };
    const onMembershipRemoved = (event: { userId: string; campaignId: string }) => {
      if (current() && event.userId === userId && event.campaignId === campaignId) void reconcileCampaignAvailability(true);
    };
    const onArchived = (event: { campaignId: string }) => { if (current() && event.campaignId === campaignId) void reconcileCampaignAvailability(); };
    let contentRefresh: ReturnType<typeof setTimeout> | undefined;
    let refreshSceneId: string | undefined;
    const reload = ({ sceneId }: { sceneId: string }) => {
      if (!current() || sceneIdRef.current !== sceneId) return;
      contentRequest.current++;
      if (contentRefresh !== undefined && refreshSceneId === sceneId) return;
      clearTimeout(contentRefresh);
      refreshSceneId = sceneId;
      contentRefresh = setTimeout(() => {
        contentRefresh = undefined;
        if (current()) void reloadSceneContent(sceneId);
      }, 0);
    };
    const onObject = ({ object }: { object: PublicSceneObject }) => reload(object);
    const onObjectRemoved = ({ sceneId, objectId }: { sceneId: string; objectId: string }) => {
      if (!current() || sceneIdRef.current !== sceneId) return;
      setObjects((items) => items.filter((item) => item.id !== objectId));
      reload({ sceneId });
    };
    const onLayerRemoved = ({ sceneId, layerId }: { sceneId: string; layerId: string }) => {
      if (!current() || sceneIdRef.current !== sceneId) return;
      setLayers((items) => items.filter((item) => item.id !== layerId));
      setObjects((items) => items.filter((item) => item.layerId !== layerId));
      reload({ sceneId });
    };
    const onInitiative = (view: InitiativeView & { campaignId?: string }) => {
      if (!current() || view.campaignId !== campaignId) return;
      // The subscribed event already carries this role's projection. Restricted
      // observers receive initiative:invalidated instead and still fetch it.
      initiativeRequest++;
      setInitiative(view);
    };
    const onVisibilityInvalidated = ({ sceneId, refreshSceneMetadata }: { sceneId: string; refreshSceneMetadata?: boolean }) => {
      if (!current() || sceneIdRef.current !== sceneId) return;
      void reloadSceneContent(sceneId, true);
      if (refreshSceneMetadata) void refreshScenes().catch(report);
      refreshInitiative();
    };
    const onInitiativeInvalidated = ({ campaignId: changedCampaignId }: { campaignId: string }) => {
      if (current() && changedCampaignId === campaignId) refreshInitiative();
    };

    const listeners = {
      connect: onConnect, disconnect: onDisconnect,
      'campaign:archived': onArchived, 'campaign:drawing_permission': onDrawingPermission,
      'membership:changed': onMembershipChanged, 'membership:removed': onMembershipRemoved, 'membership:list_changed': onRosterChanged,
      'scene:updated': onSceneUpdated, 'scene:activated': onSceneActivated, 'scene:pointer': onPointer,
      'scene:layer_created': reload, 'scene:layer_updated': reload, 'scene:layer_hidden': onLayerRemoved, 'scene:layer_deleted': onLayerRemoved,
      'scene:object_created': onObject, 'scene:object_updated': onObject, 'scene:object_deleted': onObjectRemoved,
      'scene:visibility:invalidated': onVisibilityInvalidated, 'initiative:invalidated': onInitiativeInvalidated,
      'token:moved': onToken, 'token:updated': onToken, 'token:created': onToken, 'token:hidden': onTokenHidden, 'token:owner_note': onOwnerNote,
      'chat:message': onChat, 'chat:private': onChat, 'dice:result': onDice,
      [canManage ? 'initiative:gm_updated' : 'initiative:updated']: onInitiative,
    };
    for (const [event, handler] of Object.entries(listeners)) socket.on(event, handler);
    if (socket.connected) onConnect();
    else refreshCampaign();

    return () => {
      active = false;
      clearTimeout(contentRefresh);
      clearTimeout(sceneRetry);
      retryScene.current = () => {};
      for (const [event, handler] of Object.entries(listeners)) socket.off(event, handler);
      if (socket.connected) socket.emit('campaign:leave', campaignId);
    };
  }, [campaignId, role, userId, socket, clearScene, isCurrentScope, openScene, reloadSceneContent, setCampaign, setCampaigns, setError, setUser, setInitiative, onRollReceipt]);

  return { scenes, setScenes, scene, setScene, tokens, setTokens, layers, setLayers, objects, setObjects, activeLayerId, setActiveLayerId,
    members, messages, setMessages, rolls, setRolls, initiative, setInitiative, connected, sceneLoad,
    retryScene: () => retryScene.current(), campaignIdRef, isCurrentScope, openScene, followFloor, reloadSceneContent };
}
