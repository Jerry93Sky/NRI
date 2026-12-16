import { combatError } from '../features/characters/TurnEconomy';
import { TurnStrip } from '../features/tabletop/TurnStrip';
import { PlayerDisplays } from '../features/tabletop/PlayerDisplays';
import { sceneActionTargets } from '../features/characters/boardActionTargets';
import { CampaignRuleSettings } from '../features/characters/CampaignRuleSettings';
import {CampaignDoorSettings} from '../features/experience/DoorStudio';
import {LiveLibrary} from '../features/live-library/LiveLibrary';
import {QuickNpc} from '../features/tabletop/QuickNpc';
import type {CampaignDoorDraft} from '@nri/contracts/campaign-doors';
import {parseDiceExpression,type CreateTokenInput} from '@nri/contracts';
import './recoveryTable.css';
import './rebuildWorkspace.css';
import { useTabletopWorkspace, WorkspaceModes, WorkspaceTabs, type WorkspaceTab } from '../features/tabletop/WorkspaceSettings';
import { InitiativeEditor, type InitiativeEdit } from '../features/tabletop/InitiativeEditor';
import { PlayerHeroCard } from '../features/tabletop/PlayerHeroCard';
import {TokenAppearance} from '../features/tabletop/TokenAppearance';
import {SceneShelf} from '../features/tabletop/SceneShelf';
import {AreaTools} from '../features/tabletop/AreaTools';
import { AddTableImage, type ImagePlacement, type UploadedTableImage } from '../features/tabletop/AddTableImage';
import { useSceneDelivery, type SceneDisplay } from '../features/tabletop/useSceneDelivery';
import '../features/tabletop/firstSession.css';
import { ExchangeDialog } from '../features/characters/ExchangeDialog';
import { WorkspaceMenu, leaveWorkspace, useWorkspaceGuard } from '../features/experience/WorkspaceMenu';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import { io, type Socket } from 'socket.io-client';
import { useTranslation } from 'react-i18next';
import type { PublicToken, TokenResource } from '@nri/contracts';
import { calculateCellSize } from './canvasMath';
import { api, clearRecoverableRequests } from '../services/api';
import { useTabletopSync } from '../features/tabletop/useTabletopSync';
import { useSceneGeometry, type LightingCanvasControls } from '../features/tabletop/useSceneGeometry';
import { normalizeScenePoint } from '@nri/contracts/geometry';
import { useSceneFog } from '../features/tabletop/useSceneFog';
import { reportFogPhase } from '../features/tabletop/fogTiming';
import { SceneLightingEditor } from '../features/tabletop/SceneLightingEditor';
import { useVisionCanvasTools } from '../features/tabletop/SceneVisionCanvasFields';
import { StairActions } from '../features/tabletop/StairActions';
import { isFordScene } from '@nri/contracts/spatial';
import { PlayerDoorActions } from '../features/tabletop/PlayerDoorActions';
import { PlayerActionDock, type RailTarget } from '../features/tabletop/PlayerActionDock';
import { GeometryEditor } from './GeometryEditor';
import { CampaignLobby } from '../features/experience/CampaignLobby';
import { InstrumentIcon } from '../features/experience/InstrumentIcon';
import { PlayerView } from '../features/tabletop/PlayerView';
import { CampaignDoors, DoorMark, LanguageControl, SignIn, useExperienceCopy } from '../features/experience/Experience';
import { pickChanged, useCommandHistory, versionsOf, type Versions } from '../features/tabletop/useCommandHistory';
import type { AssetFolder, Campaign, CampaignAsset, ChatItem, DeletedToken, InitiativeView, RollItem, Scene, User } from '../features/tabletop/models';
import type { PublicSceneObject as SceneObject, PublicSceneLayer as SceneLayer } from '@nri/contracts';

import type { CharacterPackagePin } from '@nri/contracts/characters';

type GroupPatch = Partial<Pick<PublicToken, 'x' | 'y' | 'color' | 'hidden' | 'locked' | 'showName' | 'opacity' | 'zIndex'>>;
const RulesetLibrary = lazy(() => import('../features/rules/RulesetLibrary').then(({ RulesetLibrary: component }) => ({ default: component })));
const PersonalSheets = lazy(() => import('../features/characters/PersonalSheets'));
const ItemStudio = lazy(() => import('../features/item-studio/ItemStudio').then(m => ({ default: m.ItemStudio })));
const ItemExchange = lazy(() => import('../features/item-exchange/ItemExchange').then(m => ({ default: m.ItemExchange })));
const MasterStudio = lazy(() => import('../features/master-studio/MasterStudio').then(m => ({ default: m.MasterStudio })));
const AdventureBuilder = lazy(() => import('../features/adventures/AdventureBuilder').then(m => ({ default: m.AdventureBuilder })));
const CampaignAdventure = lazy(() => import('../features/campaign-adventures/CampaignAdventure').then(m => ({ default: m.CampaignAdventure })));
const MapStudio = lazy(() => import('../features/map-studio/MapStudio').then(({ MapStudio: component }) => ({ default: component })));
const TableCanvas = lazy(() => import('./TableCanvas').then(({ TableCanvas: component }) => ({ default: component })));
const CharacterStudio = lazy(() => import('../features/characters/CharacterStudio').then(({ CharacterStudio: component }) => ({ default: component })));
const TokenCharacterActions = lazy(() => import('../features/characters/TokenCharacterActions').then(({ TokenCharacterActions: component }) => ({ default: component })));

function TokenPropertyDetails({ summary, children, tokenId, editing }: { summary: React.ReactNode; children: () => React.ReactNode; tokenId:string; editing:boolean }) {
  const [opened, setOpened] = useState(false);
  return <details className="token-property-card" data-token-property={tokenId} open={editing||undefined} onToggle={(event) => {
    if (event.currentTarget.open) setOpened(true);
  }}>
    {summary}
    {opened && children()}
  </details>;
}

function libraryRoute() {
  const match = /^#rulesets(?:\/([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}))?$/.exec(window.location.hash);
  return match ? { open: true, id: match[1] } : { open: false, id: undefined };
}

function studioRoute() {
  const match = /^#maps(?:\/([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}))?$/.exec(window.location.hash);
  return match ? { id: match[1] ?? null } : null;
}

function authoringRoute() {
  const section = window.location.hash.slice(1).split('/')[0];
  return section === 'item-studio' || section === 'master-studio' || section === 'adventures' ? section : null;
}

export function App() {
  const { t, i18n } = useTranslation();
  const experience = useExperienceCopy();
  const [user, setUser] = useState<User | null>(null);
  const [library, setLibrary] = useState(libraryRoute);
  const [studio, setStudio] = useState(studioRoute);
  const [authoring, setAuthoring] = useState(authoringRoute);
  const [exchange,setExchange]=useState<{scope:string;objectId?:string;characterId?:string}|null>(null);
  const [workspacePath,setWorkspacePath]=useState(()=>location.hash);
  const personalRoute=/^#characters(?:\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}))?$/.exec(workspacePath);
  const campaignLink=/^#campaigns\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})(?:\/(table|characters))?$/.exec(workspacePath);
  const language = i18n.language.startsWith('ru') ? 'ru' : 'en';
  const ru = language === 'ru';
  function navigateAuthoring(section: ReturnType<typeof authoringRoute>) {
    const url = new URL(window.location.href);
    url.hash = section ?? '';
    window.history.pushState(null, '', url);
    setWorkspacePath(url.hash);
    setAuthoring(section);
    setLibrary(libraryRoute());
    setStudio(studioRoute());
  }
  const [mapScene, setMapScene] = useState<{ campaignId: string; sceneId: string } | null>(null);
  const libraryOpen = library.open;
  function navigateStudio(open: boolean, id: string | null = null) {
    const url = new URL(window.location.href);
    url.hash = open ? id ? 'maps/' + id : 'maps' : '';
    window.history.pushState(null, '', url);
    setWorkspacePath(url.hash);
    setStudio(studioRoute());
    setAuthoring(authoringRoute());
    setLibrary(libraryRoute());
  }
  function setLibraryOpen(open: boolean) {
    const url = new URL(window.location.href);
    url.hash = open ? 'rulesets' : '';
    window.history.pushState(null, '', url);
    setWorkspacePath(url.hash);
    setLibrary(libraryRoute());
    setStudio(studioRoute());
    setAuthoring(authoringRoute());
  }
  useEffect(() => {
    const sync = () => {
      setWorkspacePath(location.hash);
      const route = libraryRoute();
      const mapRoute = studioRoute();
      setAuthoring(authoringRoute());
      if (route.open || mapRoute || authoringRoute() || /^#characters(?:\/|$)/.test(location.hash) || location.hash==='#campaigns' || !location.hash) {
        clearRecoverableRequests();
        setCampaign(null);
        setCreationPin(null);
        setTableCampaignId('');
        setCharacterStudioScope('');
      }
      setLibrary(route);
      setStudio(mapRoute);
    };
    window.addEventListener('popstate', sync);
    window.addEventListener('hashchange', sync);
    return () => { window.removeEventListener('popstate', sync); window.removeEventListener('hashchange', sync); };
  }, []);
  const [creationPin, setCreationPin] = useState<CharacterPackagePin | null>(null);
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [archivedCampaigns, setArchivedCampaigns] = useState<Campaign[]>([]);
  const [loadingCampaigns, setLoadingCampaigns] = useState(true);
  const [campaign, setCampaign] = useState<Campaign | null>(null);
  const [tableCampaignId, setTableCampaignId] = useState('');
  const atTable = Boolean(campaign && tableCampaignId === campaign.campaign.id);
  const [characterStudioScope, setCharacterStudioScope] = useState('');
  const [studioSection, setStudioSection] = useState<'characters' | 'admissions'>('characters');
  const [studioTab, setStudioTab] = useState<'sheet' | 'inventory' | 'equipment'>('sheet');
  const [portraitToken, setPortraitToken] = useState<string | null>(null);
  const [characterStudioSheet, setCharacterStudioSheet] = useState<string | null>(null);
  const currentCharacterStudioScope = [user?.id, campaign?.campaign.id, campaign?.role].join(':');
  const role = campaign?.role ?? 'PLAYER';
  const canManage = role === 'OWNER' || role === 'GM';
  const workspace = useTabletopWorkspace(user && campaign ? currentCharacterStudioScope : '', canManage);
  const { layout, tab, rightRailWidth, rightRailCollapsed, liveLibraryOpen, liveLibraryWidth } = workspace;
  const simpleTable = workspace.simple ?? Boolean(campaign?.campaign.tabletopMode);
  const simpleRail = !rightRailCollapsed && tab !== 'all';
  const [imageDialogScope, setImageDialogScope] = useState('');
  const [illustration, setIllustration] = useState<{ sceneId: string; asset: UploadedTableImage }>();
  const imageScene = useRef<{ assetId: string; scene: Scene }>(undefined);
  const [activation, setActivation] = useState<{ id: string; pending?: boolean; failed?: boolean }>();
  const [sightSetup, setSightSetup] = useState<{ sceneId: string; error?: boolean; pending?: boolean }>();
  const [libraryMountedScope, setLibraryMountedScope] = useState('');
  useEffect(() => {
    if (atTable && canManage && liveLibraryOpen) setLibraryMountedScope(currentCharacterStudioScope);
  }, [atTable, canManage, liveLibraryOpen, currentCharacterStudioScope]);
  const [embeddedScope, setEmbeddedScope] = useState('');
  useEffect(() => {
    if (atTable && layout === 'expanded') setEmbeddedScope(currentCharacterStudioScope);
  }, [atTable, layout, currentCharacterStudioScope]);
  const [openCharactersOnJoin, setOpenCharactersOnJoin] = useState('');
  useEffect(() => {
    if (campaign && openCharactersOnJoin === campaign.campaign.id) {
      setStudioSection('characters'); setCharacterStudioSheet(null); setCharacterStudioScope(currentCharacterStudioScope);
      setOpenCharactersOnJoin('');
    } else {
      setCharacterStudioScope('');
    }
  }, [currentCharacterStudioScope]);
  const destinationId=campaignLink?.[1],destinationArea=campaignLink?.[2];
  useEffect(()=>{
    if(!destinationId||loadingCampaigns)return;
    const entry=campaigns.find(c=>c.campaign.id===destinationId);
    if(!entry){setCampaign(null);setTableCampaignId('');setError(language==='ru'?'Кампания недоступна.':'This campaign is unavailable.');return;}
    setCampaign(entry);
    setTableCampaignId(destinationArea==='table'?destinationId:'');
    if(destinationArea==='table'&&gameReturn?.campaignId===destinationId&&entry.role!=='PLAYER')setMapScene(gameReturn);
    if(destinationArea==='characters'){
      setCharacterStudioSheet(null);setStudioSection('characters');
      setCharacterStudioScope([user?.id,destinationId,entry.role].join(':'));
      setOpenCharactersOnJoin(destinationId);
    }
  },[destinationId,destinationArea,loadingCampaigns,campaigns,user?.id,language]);
  useWorkspaceGuard(language==='ru');
  const [editingTokenId,setEditingTokenId]=useState('');
  const [stealthZones,setStealthZones]=useState<Parameters<import('../features/characters/Stealth').ShowZones>[0]>(null);
  const [combatAim,setCombatAim]=useState<import('@nri/contracts/spatial').CombatPreview|null>(null);
  const [aimAt, setAimAt] = useState<((id:string)=>void)|null>(null);
  const armHotbar = useCallback((pick:((id:string)=>void)|null)=>setAimAt(()=>pick),[]);
  // null outside an interactive 3D surface, empty while waiting for an explicit choice.
  const [walkId,setWalkId]=useState<string|null>(null);
  const [walkFeet,setWalkFeet]=useState<number>();
  const [walkError,setWalkError]=useState('');
  const [selectedTokenIds, setSelectedTokenIds] = useState<string[]>([]);
  const [tokenClipboard, setTokenClipboard] = useState<PublicToken[]>([]);
  const [assets, setAssets] = useState<CampaignAsset[]>([]);
  const [assetFolders, setAssetFolders] = useState<AssetFolder[]>([]);
  const [deletedTokens, setDeletedTokens] = useState<DeletedToken[]>([]);
  const [assetStorageBytes, setAssetStorageBytes] = useState(0);
  const [quickNpc,setQuickNpc]=useState(false);
  const [npcPlacement,setNpcPlacement]=useState<{sceneId:string;draft:Pick<CreateTokenInput,'name'|'gmNote'|'resources'|'imageAssetId'>;file:File|null;point?:{x:number;y:number};uncertain?:boolean}|null>(null);
  const [lightPlacement, setLightPlacement] = useState<{ sceneId: string; kind: 'new' | 'move' } | null>(null);
  const npcSending=useRef(false);
  const [gameReturn,setGameReturn]=useState<{campaignId:string;sceneId:string}|null>(null);
  const [assetLibraryOpen, setAssetLibraryOpen] = useState(false);
  const [assetDropActive, setAssetDropActive] = useState(false);
  const [tokenTrashOpen, setTokenTrashOpen] = useState(false);
  const [assetSearch, setAssetSearch] = useState('');
  const [assetCategoryFilter, setAssetCategoryFilter] = useState('ALL');
  const [assetFolderFilter, setAssetFolderFilter] = useState('ALL');
  const [newAssetFolderName, setNewAssetFolderName] = useState('');
  const [assetSort, setAssetSort] = useState<'NAME' | 'SIZE'>('NAME');
  const [assetUploadCategory, setAssetUploadCategory] = useState<CampaignAsset['category']>('OTHER');
  const [selectedObjectId, setSelectedObjectId] = useState('');
  const [selectedObjectIds, setSelectedObjectIds] = useState<string[]>([]);
  const [objectClipboard, setObjectClipboard] = useState<SceneObject[]>([]);
  const [drawMode, setDrawMode] = useState(false);
  const [rulerActive, setRulerActive] = useState(false);
  const [pointerActive, setPointerActive] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [drawingColor, setDrawingColor] = useState('#c8794a');
  const [drawingWidth, setDrawingWidth] = useState(3);
  const [hiddenRoll, setHiddenRoll] = useState(false);
  const [privateRoll, setPrivateRoll] = useState(false);
  const [initiativeScores, setInitiativeScores] = useState<Record<string, string>>({});
  const [initiativePending, setInitiativePending] = useState(false);
  const initiativeRequest = useRef(false);
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  useEffect(() => { setHiddenRoll(false); setPrivateRoll(false); }, [campaign?.campaign.id, campaign?.role]);

  const [busy, setBusy] = useState(false);
  const rightRail = useRef<HTMLElement>(null);
  const [inspectRail, setInspectRail] = useState<RailTarget | null>(null);
  useEffect(() => {
    if (!inspectRail || rightRailCollapsed) return;
    const section = rightRail.current?.querySelector<HTMLElement>('.' + inspectRail + '-section');
    if (section) {
      section.tabIndex = -1;
      section.focus({ preventScroll: true });
      section.scrollIntoView({ block: 'nearest' });
    }
    setInspectRail(null);
  }, [inspectRail, rightRailCollapsed, tab]);
  const [theme, setTheme] = useState<'dark' | 'light'>(() => window.localStorage.getItem('nri:theme') === 'light' ? 'light' : 'dark');
  const [fullscreen, setFullscreen] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    if (!atTable || !error) return;
    const timer = window.setTimeout(() => setError(''), 10000);
    return () => window.clearTimeout(timer);
  }, [atTable, error]);
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 6500);
    return () => window.clearTimeout(timer);
  }, [notice]);
  const [manualInvite, setManualInvite] = useState<{ campaignId: string; link: string } | null>(null);
  const [chatText, setChatText] = useState('');
  const [messageRecipient, setMessageRecipient] = useState('');
  const [pendingChat, setPendingChat] = useState<{ campaignId: string; clientMessageId: string; body: string; recipientId: string | null; state: 'sending' | 'unknown' } | null>(null);
  const [pendingRoll, setPendingRoll] = useState<{ campaignId: string; requestId: string; expression: string; hidden: boolean;
    privateRoll?: boolean; state: 'sending' | 'unknown' } | null>(null);
  useEffect(() => { setPendingChat(null); setPendingRoll(null); setChatText(''); setManualInvite(null); }, [user?.id, campaign?.campaign.id]);
  const [sceneDialog, setSceneDialog] = useState<'create' | 'rename' | 'grid' | null>(null);
  const sceneDialogOpener = useRef<HTMLElement | null>(null);
  useEffect(() => {
    if (sceneDialog !== 'create') return;
    const opener = sceneDialogOpener.current;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      setSceneTitle('');
      setSceneDialog(null);
    };
    window.addEventListener('keydown', onEscape);
    return () => {
      window.removeEventListener('keydown', onEscape);
      if (opener?.isConnected) opener.focus();
    };
  }, [sceneDialog]);
  const [calibrationActive, setCalibrationActive] = useState(false);
  const [calibrationDistance, setCalibrationDistance] = useState<number | null>(null);
  const [calibrationCellCount, setCalibrationCellCount] = useState('1');
  const [gridPreviewSize, setGridPreviewSize] = useState<number | null>(null);
  const [gridPreviewOffsetX, setGridPreviewOffsetX] = useState<number | null>(null);
  const [gridPreviewOffsetY, setGridPreviewOffsetY] = useState<number | null>(null);
  const [calibrationDialog, setCalibrationDialog] = useState(false);
  const [sceneTitle, setSceneTitle] = useState('');
  const [archivedScenes, setArchivedScenes] = useState<Scene[]>([]);
  const [showArchivedScenes, setShowArchivedScenes] = useState(false);
  const [confirmAction, setConfirmAction] = useState<(() => void) | null>(null);
  const [confirmText, setConfirmText] = useState('');
  useEffect(() => { window.localStorage.setItem('nri:theme', theme); }, [theme]);
  useEffect(() => {
    const updateFullscreen = () => setFullscreen(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', updateFullscreen);
    return () => document.removeEventListener('fullscreenchange', updateFullscreen);
  }, []);
  async function toggleFullscreen() {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.querySelector('.app-shell')?.requestFullscreen();
    } catch (e) { setError((e as Error).message); }
  }
  const [sceneMenu, setSceneMenu] = useState<{ x: number; y: number; scene: Scene } | null>(null);
  const mapInput = useRef<HTMLInputElement>(null);
  const assetInput = useRef<HTMLInputElement>(null);
  const onRollReceipt = useCallback((campaignId: string, requestId: string) => {
    setPendingRoll(current => current?.campaignId === campaignId && current.requestId === requestId ? null : current);
  }, []);
  const socket = useMemo<Socket>(() => io({ autoConnect: false, withCredentials: true, transports: ['websocket', 'polling'] }), []);
  const { scene, setScene, scenes, setScenes, openScene, followFloor, reloadSceneContent, tokens, setTokens,
    layers, setLayers, objects, setObjects, activeLayerId, setActiveLayerId, members, messages, setMessages,
    rolls, setRolls, initiative, setInitiative, connected, sceneLoad, retryScene, campaignIdRef, isCurrentScope } = useTabletopSync({
    user, campaign, preferredSceneId: workspace.sceneId, socket, onRollReceipt, setCampaign, setCampaigns, setError, setUser,
  });
  const [floorFocus, setFloorFocus] = useState<{ sceneId: string; tokenId: string }>();
  const [buildingView, setBuildingView] = useState<'auto' | 'interior' | 'whole' | 'roof-off'>('auto');
  const focusFloorToken = scene && scene.id === floorFocus?.sceneId ? floorFocus.tokenId : undefined;
  const defaultTokenRequest = useRef<{ sceneId: string; body: string; sending: boolean } | null>(null);
  useEffect(() => {
    if (!mapScene || mapScene.campaignId !== campaign?.campaign.id) return;
    const target = scenes.find(entry => entry.id === mapScene.sceneId);
    if (!target) return;
    setMapScene(null);
    void openScene(target);
  }, [mapScene, campaign?.campaign.id, scenes, openScene]);
  useEffect(()=>{
    if(atTable&&campaign&&scene?.campaignId===campaign.campaign.id){
      setGameReturn({campaignId:campaign.campaign.id,sceneId:scene.id});
      if(canManage) workspace.update({ sceneId: scene.id });
    }
  },[atTable,campaign?.campaign.id,scene?.id]);
  useEffect(()=>{if(!user)setGameReturn(null);},[user?.id]);
  useEffect(() => { clearRecoverableRequests(); }, [user?.id, campaign?.campaign.id, campaign?.role]);
  useEffect(() => {
    clearRecoverableRequests('scene');
    defaultTokenRequest.current = null;
  }, [user?.id, campaign?.campaign.id, campaign?.role, scene?.id]);
  useEffect(() => {
    setSelectedTokenIds([]); setSelectedObjectId(''); setSelectedObjectIds([]); setObjectClipboard([]); setPointerActive(false); setQuickNpc(false); setNpcPlacement(null);
  }, [scene?.id, campaign?.role]);
  useEffect(() => {
    setTokenClipboard([]); setAssets([]); setAssetFolders([]); setDeletedTokens([]); setArchivedScenes([]); setAssetLibraryOpen(false); setTokenTrashOpen(false); setShowArchivedScenes(false);
  }, [campaign?.campaign.id, campaign?.role]);
  const spatialDemo = Boolean(scene && !scene.fogEnabled && isFordScene(scene));
  const fogSceneId = !canManage && scene?.fogEnabled ? scene.id : undefined;
  const fogScope = fogSceneId ? `${currentCharacterStudioScope}:${fogSceneId}:${scene?.version}` : '';
  const fog = useSceneFog(socket, fogSceneId, fogScope, connected);
  const [backgroundResult, setBackgroundResult] = useState<{ url: string; state: 'rendered' | 'error' }>();
  const [backgroundRetry, setBackgroundRetry] = useState(0);
  const backgroundUrl = fogSceneId ? fog.image?.url : scene?.backgroundAssetId
    ? '/api/assets/' + scene.backgroundAssetId + (backgroundRetry ? '?retry=' + backgroundRetry : '') : undefined;
  const rendered = backgroundUrl && backgroundResult?.url === backgroundUrl ? backgroundResult.state : undefined;
  const displayState = !atTable ? 'loading' : fog.image?.failed || rendered === 'error' ? 'error'
    : fogSceneId ? rendered === 'rendered' ? fog.image?.hasVisibleArea === false ? 'no-sight' : 'rendered' : 'loading'
      : !backgroundUrl ? 'no-map' : rendered ?? 'loading';
  // Pixi reports only a failed texture. Keep manual retry available, and
  // retry the same authorized scene twice, including after a full quota window.
  const backgroundAttempts = useRef(0);
  useEffect(() => {
    backgroundAttempts.current = 0;
    setBackgroundResult(undefined);
  }, [currentCharacterStudioScope, scene?.id, scene?.backgroundAssetId, fogSceneId, atTable]);
  useEffect(() => {
    if (rendered === 'rendered') backgroundAttempts.current = 0;
    if (!atTable || !connected || fogSceneId || !backgroundUrl || rendered !== 'error') return;
    // Leave time for the GM's 4.5 s delivery snapshot before the first retry.
    const delay = [6000, 60_000][backgroundAttempts.current];
    if (!delay) return;
    const timer = window.setTimeout(() => {
      backgroundAttempts.current++;
      setBackgroundRetry(value => value + 1);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [atTable, connected, fogSceneId, backgroundUrl, rendered, scene?.id, currentCharacterStudioScope]);
  const assignedScene = scenes.find(item => item.isActive) ?? null;
  const sceneDelivery = useSceneDelivery(socket, connected && atTable, campaign?.campaign.id, canManage,
    canManage ? assignedScene : scene, displayState);
  const geometry = useSceneGeometry(socket,
    user && atTable && canManage && scene ? [user.id, scene.campaignId, role, scene.id].join(':') : '',
    scene?.campaignId ?? '', scene?.id ?? '', connected);
  const setGeometryMode = geometry.setMode;
  useEffect(() => {
    if (geometry.mode !== 'LIGHT' || !connected || lightPlacement?.sceneId !== scene?.id) setLightPlacement(null);
  }, [geometry.mode, connected, lightPlacement?.sceneId, scene?.id]);
  const placement = lightPlacement?.sceneId === scene?.id ? lightPlacement?.kind ?? null : null;
  const areaTools = useVisionCanvasTools(connected && scene && geometry.mode === 'LIGHT' ?
    `${currentCharacterStudioScope}:${scene.id}:${geometry.lightRevision}` : '', geometry.lighting,
    scene?.width ?? 0, scene?.height ?? 0, geometry.changeLighting);
  const lightingCanvas: LightingCanvasControls | undefined = canManage && geometry.mode === 'LIGHT' && geometry.lighting
    ? { lights: geometry.lighting.lights, revision: geometry.lightRevision, selectedId: geometry.selectedLightId, editable: geometry.lightEditable,
      placement, select: geometry.setSelectedLightId, edit: geometry.editLight, vision: geometry.lighting.vision,
      selectedAreaId: areaTools.selected?.item.id, areaAnchor: areaTools.operation?.kind === 'draw' ? areaTools.operation.anchor : undefined,
      placeArea: areaTools.operation ? areaTools.click : undefined,
      place(point) {
        const position = normalizeScenePoint(point);
        if (placement === 'new') {
          if (geometry.lighting!.lights.length >= 16) return;
          const id = crypto.randomUUID();
          geometry.changeLighting(value => ({ ...value, lights: [...value.lights, { id, position, radius: 256, intensity: 1, tint: '#ffc47c' }] }));
          geometry.setSelectedLightId(id);
        } else if (placement === 'move') geometry.editLight(geometry.selectedLightId, { position });
        setLightPlacement(null);
      } } : undefined;
  function openGeometry() {
    setCalibrationActive(false);
    setRulerActive(false);
    setSelectionMode(false);
    setDrawMode(false);
    setPointerActive(false);
    setGeometryMode('select');
  }
  const commandHistory = useCommandHistory([user?.id, campaign?.campaign.id, role, scene?.id].join(':'), (reason) => {
    setError(t('historyFailed', { reason: reason === 'CONFLICT' ? t('historyConflict') : movementMessage(reason) }));
    if (scene && (reason === 'CONFLICT' || reason === 'NOT_FOUND')) void openScene(scene);
    if (scene && reason === 'MOVEMENT_OUTCOME_UNKNOWN') void reloadSceneContent(scene.id);
  });
  const canDraw = canManage || (campaign?.campaign.playersCanDraw === true && scene?.isActive === true);
  useEffect(() => { if (!canDraw) setDrawMode(false); }, [canDraw]);
  const drawingLayer = layers.find((layer) => layer.id === activeLayerId);
  const layerSortOrder = useMemo(() => Object.fromEntries(layers.map((layer) => [layer.id, layer.sortOrder])), [layers]);
  const canEditObject = useCallback((object: SceneObject) => !object.locked && layers.some(layer=>layer.id===object.layerId&&!layer.locked) && (canManage || (canDraw && object.ownedByMe === true)), [layers, canManage, canDraw]);
  const visibleAssets = useMemo(() => assets.filter((asset) => (assetCategoryFilter === 'ALL' || asset.category === assetCategoryFilter) && (assetFolderFilter === 'ALL' || (assetFolderFilter === 'ROOT' ? asset.folderId === null : asset.folderId === assetFolderFilter)) && asset.name.toLocaleLowerCase().includes(assetSearch.trim().toLocaleLowerCase())).sort((a, b) => assetSort === 'SIZE' ? b.size - a.size : a.name.localeCompare(b.name)), [assets, assetCategoryFilter, assetFolderFilter, assetSearch, assetSort]);

  useEffect(() => {
    if (calibrationDistance === null) { setGridPreviewSize(null); return; }
    setGridPreviewSize(calculateCellSize(calibrationDistance, Number(calibrationCellCount)));
  }, [calibrationDistance, calibrationCellCount]);

  useEffect(() => {
    const toggleRuler = () => { setGeometryMode(null); setRulerActive((active) => !active); setSelectionMode(false); setDrawMode(false); setPointerActive(false); };
    window.addEventListener('nri-toggle-ruler', toggleRuler);
    return () => window.removeEventListener('nri-toggle-ruler', toggleRuler);
  }, [setGeometryMode]);

  useEffect(() => {
    const toggleSelection = () => { setGeometryMode(null); setSelectionMode((active) => !active); setRulerActive(false); setDrawMode(false); setPointerActive(false); };
    window.addEventListener('nri-toggle-selection', toggleSelection);
    return () => window.removeEventListener('nri-toggle-selection', toggleSelection);
  }, [setGeometryMode]);

  useEffect(() => {
    const togglePointer = () => { setGeometryMode(null); setPointerActive((active) => !active); setRulerActive(false); setSelectionMode(false); setDrawMode(false); };
    window.addEventListener('nri-toggle-pointer', togglePointer);
    return () => window.removeEventListener('nri-toggle-pointer', togglePointer);
  }, [setGeometryMode]);

  useEffect(() => {
    if (!atTable || characterStudioScope) return;
    const onTableKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      const isFormTarget = target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
      if (event.defaultPrevented || event.altKey || event.isComposing || (target instanceof HTMLElement&&target.closest('dialog[open], .modal-backdrop'))) return;
      if (event.key === 'Escape') {
        if (areaTools.operation) { event.preventDefault(); areaTools.cancel(); return; }
        if (lightPlacement) { setLightPlacement(null); return; }
        if (geometry.group) { geometry.cancelGroup(); return; }
        const panel = document.querySelector<HTMLDetailsElement>('.table-disclosure[open]');
        if (panel) { panel.open = false; panel.querySelector('summary')?.focus(); return; }
        if (npcPlacement) { if (!npcSending.current) setNpcPlacement(null); return; }
        if (calibrationActive) { setCalibrationActive(false); return; }
        if (geometry.mode) { setGeometryMode(null); return; }
        if (!isFormTarget) { setRulerActive(false); setSelectionMode(false); setDrawMode(false); setPointerActive(false); }
        return;
      }
      if (isFormTarget) return;
      if(event.key==='Delete'&&!event.repeat&&canManage&&!geometry.mode&&!npcPlacement&&!assetLibraryOpen&&!exchange&&scene){
        const selectedTokens=tokens.filter(token=>selectedTokenIds.includes(token.id)&&!token.locked);
        const selectedObjects=objects.filter(object=>selectedObjectIds.includes(object.id)&&canEditObject(object));
        if(selectedTokens.length||selectedObjects.length){
          event.preventDefault();
          void (async()=>{if(selectedTokens.length)await deletePlacementTokens(selectedTokens);
            if(selectedObjects.length)await deletePlacementObjects(selectedObjects);
          })();
        }
        return;
      }
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && (key === 'z' || key === 'y') && scene) {
        const redo = key === 'y' || event.shiftKey;
        const history = geometry.mode ? geometry : commandHistory;
        const available = redo ? history.canRedo : history.canUndo;
        if (available) {
          event.preventDefault();
          if (!event.repeat) {
            const direction = redo ? 'redo' : 'undo';
            if (geometry.mode) geometry.applyHistory(direction);
            else void commandHistory.apply(direction);
          }
        }
        return;
      }
      if (geometry.mode && key !== 'f') return;
      if ((event.ctrlKey || event.metaKey) && scene && (role === 'OWNER' || role === 'GM')) {
        const key = event.key.toLowerCase();
        if (key === 'c') {
          const selected = tokens.filter((token) => selectedTokenIds.includes(token.id));
          if (selected.length > 0) { event.preventDefault(); setTokenClipboard(selected); setObjectClipboard([]); return; }
        }
        if (key === 'c' && selectedObjectIds.length > 0) {
          const selected = objects.filter((object) => selectedObjectIds.includes(object.id));
          if (selected.length > 0) { event.preventDefault(); setObjectClipboard(selected); return; }
        }
        if (key === 'v' && tokenClipboard.length > 0) { event.preventDefault(); void pasteToken(); return; }
        if (key === 'v' && objectClipboard.length > 0) { event.preventDefault(); void pasteSceneObject(); return; }
      }
      if (event.ctrlKey || event.metaKey) return;
      if (event.key.toLowerCase() === 'r') { event.preventDefault(); setRulerActive(true); setSelectionMode(false); setDrawMode(false); setPointerActive(false); }
      else if (event.key.toLowerCase() === 's' && (role === 'OWNER' || role === 'GM')) { event.preventDefault(); setSelectionMode(true); setRulerActive(false); setDrawMode(false); setPointerActive(false); }
      else if (event.key.toLowerCase() === 'p') { event.preventDefault(); setPointerActive(true); setRulerActive(false); setSelectionMode(false); setDrawMode(false); }
      else if (event.key.toLowerCase() === 'f') { event.preventDefault(); window.dispatchEvent(new Event('nri-fit-scene')); }
    };
    window.addEventListener('keydown', onTableKeyDown);
    return () => window.removeEventListener('keydown', onTableKeyDown);
  }, [atTable, characterStudioScope, role, selectedObjectIds, objects, objectClipboard, scene, activeLayerId, layers, selectedTokenIds, tokens, tokenClipboard, commandHistory, geometry, setGeometryMode, canManage, canEditObject, npcPlacement, lightPlacement, areaTools, assetLibraryOpen, exchange, calibrationActive]);

  useEffect(() => {
    if (!atTable) return;
    const closeMenus = (event: PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      for (const menu of document.querySelectorAll<HTMLDetailsElement>('.preparation-tools[open], .scene-commands[open], .first-table-tools > details[open]')) {
        if (!menu.contains(event.target)) menu.open = false;
      }
    };
    document.addEventListener('pointerdown', closeMenus);
    return () => document.removeEventListener('pointerdown', closeMenus);
  }, [atTable]);

  useEffect(() => {
    const request = new AbortController();
    void api<{ user: User }>('/api/auth/me', { signal: request.signal }).then((result) => {
      if (!request.signal.aborted) setUser((current) => current ?? result.user);
    }).catch(() => {});
    return () => { request.abort(); socket.disconnect(); };
  }, [socket]);
  useEffect(() => {
    if (!user) return;
    setLoadingCampaigns(true);
    setArchivedCampaigns([]);
    const invite = new URLSearchParams(location.search).get('invite');
    let active = true;
    if (invite) {
      void api<{ campaignId: string }>(`/api/invitations/${encodeURIComponent(invite)}/accept`, { method: 'POST' }).then(async ({ campaignId }) => {
        if (!active) return;
        history.replaceState(null, '', location.pathname);
        const list = await api<Campaign[]>('/api/campaigns');
        if (!active) return;
        setCampaigns(list);
        const joined = list.find((entry) => entry.campaign.id === campaignId); if (joined) { clearRecoverableRequests(); setCampaign(joined); }
      }).catch((e) => {
        if (active) { history.replaceState(null, '', location.pathname); setError((e as Error).message); }
      }).finally(() => { if (active) setLoadingCampaigns(false); });
    } else void api<Campaign[]>('/api/campaigns').then((items) => {
      if (active) setCampaigns(items);
    }).catch((e) => { if (active) setError(e.message); }).finally(() => { if (active) setLoadingCampaigns(false); });
    return () => { active = false; };
  }, [user]);
  useEffect(() => {
    document.documentElement.lang = i18n.resolvedLanguage ?? 'en';
  }, [i18n.resolvedLanguage]);
  useEffect(() => { if (user && !socket.connected) socket.connect(); }, [user, socket]);

  async function submitAuth(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true); setError(''); const form = new FormData(event.currentTarget);
    try {
      const input = Object.fromEntries(form.entries());
      const data = await api<{ user: User }>(`/api/auth/${authMode === 'register' ? 'register' : 'login'}`, { method: 'POST', body: JSON.stringify(input) }); setUser(data.user);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function createCampaign(event: React.FormEvent<HTMLFormElement>, door?:CampaignDoorDraft) {
    event.preventDefault(); setBusy(true); setError(''); const data = new FormData(event.currentTarget);
    try { const created = await api<{ campaign: Campaign['campaign'] }>('/api/campaigns', { method: 'POST', body: JSON.stringify({ title: data.get('title'), description: data.get('description'), tabletopMode: data.get('tabletopMode'), ...(door&&{door}), ...(creationPin && { rulesPin: creationPin }) }), recoverable: true }); const entry = { campaign: created.campaign, role: 'OWNER' }; setCampaigns((items) => [...items, entry]); setCampaign(entry); setCreationPin(null); }
    catch (e) { return (e as Error).message; } finally { setBusy(false); }
  }
  async function duplicateCampaign(entry: Campaign) {
    setBusy(true); setError('');
    try {
      const copied = await api<{ campaign: Campaign['campaign'] }>(`/api/campaigns/${entry.campaign.id}/duplicate`, { method: 'POST', recoverable: true });
      const next = { campaign: copied.campaign, role: 'OWNER' };
      setCampaigns((items) => [...items, next]); setCampaign(next);
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  function leaveCampaign() {
    if (location.hash.startsWith('#characters') || location.hash.startsWith('#campaigns')) navigateAuthoring(null);
    if (libraryOpen) setLibraryOpen(false);
    if (studio) navigateStudio(false);
    if (authoring) navigateAuthoring(null);
    setMapScene(null);
    setCreationPin(null);
    clearRecoverableRequests();
    setTableCampaignId('');
    setCampaign(null);
  }
  function updateDoor(updated:Campaign['campaign']){
    const replace=(entry:Campaign)=>entry.campaign.id===updated.id?{...entry,campaign:{...entry.campaign,...updated}}:entry;
    setCampaigns(items=>items.map(replace));setCampaign(entry=>entry?replace(entry):null);
  }
  function returnToLobby() {
    if(campaign)location.hash='campaigns/'+campaign.campaign.id;
    setMapScene(null);
    setGeometryMode(null);
    setSceneMenu(null);
    setSceneDialog(null);
    setCalibrationDialog(false);
    setCalibrationActive(false);
    setConfirmAction(null);
    setAssetLibraryOpen(false);
    setTokenTrashOpen(false);
    setTableCampaignId('');
  }
  async function loadArchivedCampaigns() {
    setLoadingCampaigns(true);
    try { setArchivedCampaigns(await api<Campaign[]>('/api/campaigns?archived=true')); }
    catch (cause) { setError((cause as Error).message); }
    finally { setLoadingCampaigns(false); }
  }
  async function updateCampaignArchive(entry: Campaign, archive: boolean) {
    setBusy(true);
    setError('');
    const id = entry.campaign.id;
    const remaining = (items: Campaign[]) => items.filter((item) => item.campaign.id !== id);
    try {
      const { campaign: updated } = await api<{ campaign: Campaign['campaign'] }>(
        `/api/campaigns/${id}/${archive ? 'archive' : 'restore'}`, { method: 'PUT' },
      );
      const updatedEntry = { ...entry, campaign: updated };
      setCampaigns((items) => archive ? remaining(items) : [...remaining(items), updatedEntry]);
      setArchivedCampaigns((items) => archive ? [...remaining(items), updatedEntry] : remaining(items));
    } catch (cause) { setError((cause as Error).message); }
    finally { setBusy(false); }
  }
  function openSceneCreator(event: React.MouseEvent<HTMLButtonElement>) {
    sceneDialogOpener.current = event.currentTarget;
    setSceneTitle('');
    setSceneDialog('create');
  }
  async function addScene() {
    if (!campaign || !sceneTitle.trim()) return;
    setError('');
    try { await createTableScene(sceneTitle.trim()); setSceneTitle(''); setSceneDialog(null); }
    catch (e) { setError((e as Error).message); }
  }
  async function createTableScene(title: string, gridSize?: number, backgroundAssetId?: string) {
    if (!campaign) throw new Error('NOT_FOUND');
    const { scene: created } = await api<{ scene: Scene }>('/api/scenes', { method: 'POST',
      body: JSON.stringify({ campaignId: campaign.campaign.id, title, gridSize, backgroundAssetId, draft: simpleTable || Boolean(backgroundAssetId) || undefined }),
      recoverable: true });
    if (isCurrentScope()) {
      setScenes(items => items.some(item => item.id === created.id) ? items : [...items, created].sort((a, b) => a.sortOrder - b.sortOrder));
      await openScene(created);
    }
    return created;
  }
  function studioBindings(current: Scene): NonNullable<import('./TableCanvas').TableCanvasProps['studioControls']> {
    return {
      sources: scenes.filter(s => s.id !== current.id && !s.archivedAt),
      title: current.title, active: current.isActive, newMap: createStudio, show: () => performActivation(current),
      initiative, roll: () => rollDice(), lastRoll: rolls.slice(-1).map(r => r.expression + ' · ' + r.result).join(''),
      next: advanceInitiative, stop: stopInitiative,
      start: async (entries,studio) => {
        if (!await submitInitiative('start', { sceneId: current.id, entries, studio })) throw Error('Не удалось начать инициативу');
      },
      sync: updates => {
        if (!isCurrentScope()) return;
        setTokens(prev => {
          const merged = new Map(prev.map(t => [t.id, t]));
          for (const t of updates) {
            if (t.sceneId === current.id && (merged.get(t.id)?.version ?? 0) <= t.version) merged.set(t.id, t);
          }
          return Array.from(merged.values());
        });
      },
    };
  }
  async function createStudio(title:string){
    if(!campaign || !canManage)return;
    const {scene:created}=await api<{scene:Scene}>('/api/scenes',{method:'POST',recoverable:true,body:JSON.stringify({campaignId:campaign.campaign.id,title:'Ольховый брод · 3D · '+title,gridSize:32,draft:true})});
    const path='/api/scenes/'+created.id;
    await api(path,{method:'PATCH',body:JSON.stringify({expectedVersion:created.version,width:1920,height:1920,unitLabel:'ft',unitsPerCell:5})});
    const geometry=await api<{revision:number}>(path+'/geometry');
    await api(path+'/geometry/visibility-policy',{method:'PATCH',body:JSON.stringify({expectedRevision:geometry.revision,enabled:false,backgroundMapPublic:true})});
    const all=await api<Scene[]>('/api/campaigns/'+campaign.campaign.id+'/scenes');
    const target=all.find(s=>s.id===created.id);
    if(target&&isCurrentScope()){setScenes(all);await openScene(target)}
  }
  async function patchScene(patch: Partial<Scene>&{focusCamera?:boolean}) {
    if (!scene) return;
    const { scene: updated } = await api<{ scene: Scene }>(`/api/scenes/${scene.id}`, { method: 'PATCH', body: JSON.stringify({ ...patch, expectedVersion: scene.version }) });
    setScene(updated); setScenes((items) => items.map((item) => item.id === updated.id ? updated : item));
  }
  async function renameScene() {
    if (!scene || !sceneTitle.trim()) return;
    try { await patchScene({ title: sceneTitle.trim() }); setSceneDialog(null); setSceneTitle(''); }
    catch (e) { setError((e as Error).message); }
  }
  async function duplicateScene(target: Scene) {
    try { const { scene: duplicate } = await api<{ scene: Scene }>(`/api/scenes/${target.id}/duplicate`, { method: 'POST', recoverable: true }); setScenes((items) => [...items, duplicate].sort((a, b) => a.sortOrder - b.sortOrder)); setNotice(t('duplicateDraft')); }
    catch (e) { setError((e as Error).message); }
  }
  async function performArchive(target: Scene) {
    try {
      await api(`/api/scenes/${target.id}/archive`, { method: 'PUT', body: JSON.stringify({ expectedVersion: target.version }) });
      const next = scenes.filter((item) => item.id !== target.id); setScenes(next);
      if (scene?.id === target.id) { const active = next.find((item) => item.isActive); if (active) await openScene(active); else { setScene(null); setTokens([]); } }
      setConfirmAction(null);
    } catch (e) { setError((e as Error).message); }
  }
  function archiveScene(target: Scene) { setConfirmText(t('archiveConfirm', { title: target.title })); setConfirmAction(() => () => void performArchive(target)); }
  async function refreshSceneList(campaignId: string) {
    const refreshed = await api<Scene[]>(`/api/campaigns/${campaignId}/scenes`);
    if (!isCurrentScope()) return [];
    setScenes(refreshed);
    const current = refreshed.find(item => item.id === scene?.id);
    if (current) setScene(current);
    return refreshed;
  }
  async function performActivation(target: Scene, requireMap = false) {
    if (requireMap) setActivation({ id: target.id, pending: true });
    try {
      const { scene: activated, deactivated } = await api<{ scene: Scene; deactivated: Pick<Scene, 'id' | 'version'> | null }>(`/api/scenes/${target.id}/activate`, { method: 'PUT', body: JSON.stringify({ expectedVersion: target.version, requireMap: requireMap || undefined }) });
      if (!isCurrentScope()) return false;
      const applyActivation = (item: Scene) => {
        if (item.id === activated.id && item.version <= activated.version) return activated;
        if (deactivated && item.id === deactivated.id && item.version <= deactivated.version) {
          return { ...item, isActive: false, version: deactivated.version };
        }
        return item;
      };
      setScenes((items) => items.map(applyActivation));
      if (scene) setScene(applyActivation(scene));
      setConfirmAction(null); setNotice(t('activeChanged'));
      if (requireMap) setActivation(undefined);
      return true;
    } catch (e) {
      if (!isCurrentScope()) return false;
      if (!requireMap) setError((e as Error).message);
      else {
        setActivation({ id: target.id, failed: true });
        try {
          const current = (await refreshSceneList(target.campaignId)).find(item => item.id === target.id);
          if (current?.isActive && current.backgroundAssetId) {
            setActivation(undefined);
            return true;
          }
        } catch { /* The retry remains available. */ }
      }
      return false;
    }
  }
  function activateScene(target: Scene) { if (target.isActive || target.interiorFloor) return; setConfirmText(t('activeConfirm', { title: target.title })); setConfirmAction(() => () => void performActivation(target)); }
  async function restoreScene(target: Scene) {
    try { const { scene: restored } = await api<{ scene: Scene }>(`/api/scenes/${target.id}/restore`, { method: 'PUT', body: JSON.stringify({ expectedVersion: target.version }) }); setArchivedScenes((items) => items.filter((item) => item.id !== target.id)); setScenes((items) => [...items, restored].sort((a, b) => a.sortOrder - b.sortOrder)); }
    catch (e) { setError((e as Error).message); }
  }
  async function loadArchivedScenes() {
    if (!campaign || !canManage) return;
    try { setArchivedScenes(await api<Scene[]>(`/api/campaigns/${campaign.campaign.id}/scenes?archived=true`)); setShowArchivedScenes((value) => !value); }
    catch (e) { setError((e as Error).message); }
  }
  async function reorderScene(target: Scene, direction: -1 | 1) {
    if (!campaign) return;
    const index = scenes.findIndex((item) => item.id === target.id); const nextIndex = index + direction;
    if (index < 0 || nextIndex < 0 || nextIndex >= scenes.length) return;
    const reordered = [...scenes]; [reordered[index], reordered[nextIndex]] = [reordered[nextIndex]!, reordered[index]!];
    try { const updated = await api<Scene[]>(`/api/campaigns/${campaign.campaign.id}/scenes/reorder`, { method: 'PUT', body: JSON.stringify({ scenes: scenes.map((item) => ({ id: item.id, expectedVersion: item.version })).sort((a, b) => reordered.findIndex((item) => item.id === a.id) - reordered.findIndex((item) => item.id === b.id)) }) }); setScenes(updated); }
    catch (e) { setError((e as Error).message); }
  }
  async function saveGridSettings(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); if (!scene) return;
    const fields = new FormData(event.currentTarget);
    try {
      await patchScene({ gridSize: Number(fields.get('gridSize')), width: Number(fields.get('width')), height: Number(fields.get('height')), gridColor: String(fields.get('gridColor')), gridOpacity: Number(fields.get('gridOpacity')), gridOffsetX: Number(fields.get('gridOffsetX')), gridOffsetY: Number(fields.get('gridOffsetY')), gridEnabled: fields.has('gridEnabled'), snapToGrid: fields.has('snapToGrid'), unitsPerCell: Number(fields.get('unitsPerCell')), unitLabel: String(fields.get('unitLabel')), cameraX: Number(fields.get('cameraX')), cameraY: Number(fields.get('cameraY')), cameraZoom: Number(fields.get('cameraZoom')) });
      setGridPreviewSize(null); setCalibrationDistance(null); setSceneDialog(null); setNotice(t('settingsSaved'));
    } catch (e) { setError((e as Error).message); }
  }
  async function addSceneObject(kind: import('@nri/contracts').AreaKind | 'RECTANGLE' | 'ELLIPSE' | 'LINE' | 'IMAGE' | 'TEXT', assetId: string | null = null, text?: string, point?:{x:number;y:number}, layerId = activeLayerId, size?: { width: number; height: number }) {
    if (!scene || !layerId) return;
    try {
      const width = size?.width ?? scene.gridSize * (kind==='AREA_LINE'?5:kind==='AREA_RECTANGLE'||kind==='AREA_CONE'?3:2);
      const height = size?.height ?? scene.gridSize * (kind==='AREA_LINE'?.35:2);
      const points = kind === 'LINE' ? [{ x: 0, y: height / 2 }, { x: width, y: height / 2 }] : undefined;
      const { object } = await api<{ object: SceneObject }>(`/api/scenes/${scene.id}/objects`, { method: 'POST', body: JSON.stringify({ layerId, kind, assetId, text, x: Math.max(0,Math.min(scene.width-width,Math.round((point?.x??scene.width/2)-width/2))), y: Math.max(0,Math.min(scene.height-height,Math.round((point?.y??scene.height/2)-height/2))), width, height, color: drawingColor, strokeWidth: drawingWidth, points }), recoverable: 'scene' });
      applyObjectUpdates([object]);
      recordObjectCreation([object]);
      if (assetId) setAssets((items) => items.map((asset) => asset.id === assetId ? { ...asset, usageCount: asset.usageCount + 1 } : asset));
      return object;
    } catch (e) { setError((e as Error).message); }
  }
  function addTextObject() {
    const draft = window.prompt(t('textPrompt'));
    if (!draft?.trim()) return;
    const text = draft.trim();
    if (text.length > 500) { setError(t('textTooLong')); return; }
    void addSceneObject('TEXT', null, text);
  }
  function editTextObject(object: SceneObject) {
    const draft = window.prompt(t('textPrompt'), object.text ?? '');
    if (draft === null || !draft.trim()) return;
    const text = draft.trim();
    if (text.length > 500) { setError(t('textTooLong')); return; }
    void updateSceneObject(object, { text });
  }
  async function addFreehandDrawing(points: Array<{ x: number; y: number }>) {
    if (!scene || !activeLayerId || points.length < 2) return;
    const xs = points.map((point) => point.x); const ys = points.map((point) => point.y);
    const x = Math.min(...xs); const y = Math.min(...ys); const width = Math.max(8, Math.max(...xs) - x); const height = Math.max(8, Math.max(...ys) - y);
    try {
      const { object } = await api<{ object: SceneObject }>(`/api/scenes/${scene.id}/objects`, { method: 'POST', body: JSON.stringify({ layerId: activeLayerId, kind: 'FREEHAND', x, y, width, height, color: drawingColor, strokeWidth: drawingWidth, points: points.map((point) => ({ x: point.x - x, y: point.y - y })) }), recoverable: 'scene' });
      applyObjectUpdates([object]);
      if (canManage) recordObjectCreation([object]);
    } catch (e) { setError((e as Error).message); }
  }
  async function setPlayerDrawingPermission(enabled: boolean) {
    if (!campaign || !canManage) return;
    const campaignId = campaign.campaign.id;
    const update = (item: Campaign, playersCanDraw: boolean) => item.campaign.id === campaignId ? { ...item, campaign: { ...item.campaign, playersCanDraw } } : item;
    setCampaign((item) => item ? update(item, enabled) : item); setCampaigns((items) => items.map((item) => update(item, enabled)));
    try {
      const result = await api<{ playersCanDraw: boolean }>(`/api/campaigns/${campaignId}/player-drawing`, { method: 'PUT', body: JSON.stringify({ enabled }) });
      setCampaign((item) => item ? update(item, result.playersCanDraw) : item); setCampaigns((items) => items.map((item) => update(item, result.playersCanDraw)));
    } catch (e) { setCampaign((item) => item ? update(item, !enabled) : item); setCampaigns((items) => items.map((item) => update(item, !enabled))); setError((e as Error).message); }
  }
  function applyObjectUpdates(updated: SceneObject[]) {
    if (!commandHistory.isCurrent()) return;
    setObjects((items) => {
      const byId = new Map(items.map((item) => [item.id, item]));
      for (const object of updated) if ((byId.get(object.id)?.version ?? 0) <= object.version) byId.set(object.id, object);
      return [...byId.values()];
    });
  }

  function applyObjectLifecycle(sceneId: string, ids: string[], action: 'delete' | 'restore') {
    return async (versions: Versions) => {
      const result = await api<{ objects: SceneObject[] }>(`/api/scenes/${sceneId}/object-lifecycle`, {
        method: 'PATCH',
        body: JSON.stringify({ action, objects: ids.map((objectId) => ({ objectId, expectedVersion: versions[objectId] })) }),
      });
      if (commandHistory.isCurrent()) {
        if (action === 'restore') applyObjectUpdates(result.objects);
        else {
          setObjects((items) => items.filter((item) => !ids.includes(item.id)));
          setSelectedObjectId((id) => ids.includes(id) ? '' : id);
          setSelectedObjectIds((items) => items.filter((id) => !ids.includes(id)));
        }
      }
      return versionsOf(result.objects);
    };
  }

  function recordObjectCreation(created: SceneObject[]) {
    if (!created.length) return;
    const sceneId = created[0]!.sceneId;
    const ids = created.map(({ id }) => id);
    commandHistory.record({
      before: {}, after: versionsOf(created),
      undo: applyObjectLifecycle(sceneId, ids, 'delete'), redo: applyObjectLifecycle(sceneId, ids, 'restore'),
    });
  }

  async function updateSceneObject(object: SceneObject, patch: Partial<SceneObject>) {
    const apply = (changes: Partial<SceneObject>) => async (versions: Versions) => {
      const { object: updated } = await api<{ object: SceneObject }>(`/api/objects/${object.id}`, {
        method: 'PATCH', body: JSON.stringify({ ...changes, expectedVersion: versions[object.id] }),
      });
      applyObjectUpdates([updated]);
      return updated;
    };
    try {
      const before = versionsOf([object]);
      const updated = await apply(patch)(before);
      const changed = canManage && object.visible !== updated.visible ? { ...patch, visible: updated.visible } : patch;
      commandHistory.record({ before, after: versionsOf([updated]),
        undo: async (versions) => versionsOf([await apply(pickChanged(object, changed))(versions)]),
        redo: async (versions) => versionsOf([await apply(pickChanged(updated, changed))(versions)]),
      });
    } catch (e) { setError((e as Error).message); }
  }
  async function duplicateSceneObject(object: SceneObject) {
    if (!scene) return;
    try {
      const copy = await createSceneObjectCopy(object, object.layerId);
      setSelectedObjectId(copy.id);
    } catch (e) { setError((e as Error).message); }
  }
  async function createSceneObjectCopy(source: SceneObject, layerId: string) {
    if (!scene) throw new Error('SCENE_REQUIRED');
    const { objects: [copy] } = await api<{ objects: SceneObject[] }>(`/api/scenes/${scene.id}/objects/duplicate`, {
      method: 'POST',
      body: JSON.stringify({ layerId, objects: [{ objectId: source.id, expectedVersion: source.version,
        x: source.x + scene.gridSize / 2, y: source.y + scene.gridSize / 2 }] }),
      recoverable: 'scene',
    });
    if (!copy) throw new Error('NOT_FOUND');
    applyObjectUpdates([copy]);
    recordObjectCreation([copy]);
    if (copy.assetId) setAssets((items) => items.map((asset) => asset.id === copy.assetId ? { ...asset, usageCount: asset.usageCount + 1 } : asset));
    return copy;
  }
  async function pasteSceneObject() {
    const targetLayer = layers.find((layer) => layer.id === activeLayerId);
    if (!canManage || objectClipboard.length === 0 || !targetLayer || targetLayer.locked || targetLayer.kind === 'BACKGROUND') return;
    setError('');
    try {
      if (objectClipboard.length === 1) {
        const copy = await createSceneObjectCopy(objectClipboard[0]!, targetLayer.id);
        setSelectedObjectId(copy.id); setSelectedObjectIds([copy.id]); setObjectClipboard([copy]);
        return;
      }
      if (!scene) return;
      const { objects: copies } = await api<{ objects: SceneObject[] }>(`/api/scenes/${scene.id}/objects/duplicate`, {
        method: 'POST',
        body: JSON.stringify({ layerId: targetLayer.id, objects: objectClipboard.map((object) => ({ objectId: object.id, expectedVersion: object.version, x: object.x + scene.gridSize / 2, y: object.y + scene.gridSize / 2 })) }), recoverable: 'scene',
      });
      applyObjectUpdates(copies);
      recordObjectCreation(copies);
      setSelectedObjectId(copies.at(-1)?.id ?? ''); setSelectedObjectIds(copies.map((object) => object.id)); setObjectClipboard(copies);
      const assetCounts = new Map<string, number>();
      for (const copy of copies) if (copy.assetId) assetCounts.set(copy.assetId, (assetCounts.get(copy.assetId) ?? 0) + 1);
      setAssets((items) => items.map((asset) => assetCounts.has(asset.id) ? { ...asset, usageCount: asset.usageCount + assetCounts.get(asset.id)! } : asset));
    }
    catch (e) { setError((e as Error).message); }
  }
  function applyTokenLifecycle(sceneId:string,ids:string[],action:'delete'|'restore'){
    return async (versions:Versions)=>{
      const result=await api<{tokens:PublicToken[]}>(`/api/scenes/${sceneId}/token-lifecycle`,{method:'PATCH',
        body:JSON.stringify({action,tokens:ids.map(tokenId=>({tokenId,expectedVersion:versions[tokenId]}))})});
      if(commandHistory.isCurrent()){
        const allowed=new Set(ids);
        setTokens(items=>action==='delete'?items.filter(item=>!allowed.has(item.id)):
          [...items.filter(item=>!allowed.has(item.id)),...result.tokens]);
        if(action==='delete')setSelectedTokenIds(items=>items.filter(id=>!allowed.has(id)));
      }
      return versionsOf(result.tokens);
    };
  }
  async function deletePlacementTokens(items:PublicToken[]){
    const sceneId=items[0]?.sceneId;
    if(!sceneId||!canManage)return;
    const ids=items.map(item=>item.id),before=versionsOf(items),redo=applyTokenLifecycle(sceneId,ids,'delete');
    try{commandHistory.record({before,after:await redo(before),undo:applyTokenLifecycle(sceneId,ids,'restore'),redo});
      setNotice(language==='ru'?'Токен снят со сцены. Доступна отмена.':'Token removed from the scene. Undo is available.');
    }catch(error){setError((error as Error).message);}
  }
  async function deletePlacementObjects(items:SceneObject[]){
    const sceneId=items[0]?.sceneId;
    if(!sceneId||!canManage)return;
    const ids=items.map(item=>item.id),before=versionsOf(items),redo=applyObjectLifecycle(sceneId,ids,'delete');
    try{commandHistory.record({before,after:await redo(before),undo:applyObjectLifecycle(sceneId,ids,'restore'),redo});
      setNotice(language==='ru'?'Объект снят со сцены. Доступна отмена.':'Object removed from the scene. Undo is available.');
    }catch(error){setError((error as Error).message);}
  }
  function inspectPlacedToken(token:PublicToken){
    setEditingTokenId(token.id); workspace.update({ rightRailCollapsed: false, tab: 'objects' });
    setTimeout(()=>document.querySelector<HTMLElement>('[data-token-property="'+token.id+'"]')?.scrollIntoView({block:'nearest'}),0);
  }
  function commandForObject(id:string,command:'inspect'|'duplicate'|'delete'|'hide'|'lock'|'raise'|'lower'|'exchange'){
    const item=objects.find(o=>o.id===id);
    if(!item||!canManage)return;
    if(command==='exchange'){setExchange({scope:exchangeScope,objectId:id});return;}
    if(command==='inspect'){
      setActiveLayerId(item.layerId);setSelectedObjectId(id);setSelectedObjectIds([id]);
      const panel=document.querySelector<HTMLDetailsElement>('.recovery-table .layer-tools');
      if(panel)panel.open=true;
      setTimeout(()=>document.querySelector<HTMLElement>('[data-object-id="'+id+'"]')?.scrollIntoView({block:'nearest'}),0);
    }
    else if(command==='delete'){void deletePlacementObjects([item]);}
    else if(command==='duplicate'){void duplicateSceneObject(item);}
    else if(command==='hide'){void updateSceneObject(item,{visible:!item.visible});}
    else if(command==='lock'){void updateSceneObject(item,{locked:!item.locked});}
    else void updateSceneObject(item,{zIndex:Math.max(-100000,Math.min(100000,item.zIndex+(command==='raise'?1:-1)))});
  }
  async function deleteSceneObject(object: SceneObject) {
    try {
      if (canManage) {
        await deletePlacementObjects([object]);
        return;
      }
      await api(`/api/objects/${object.id}`, { method: 'DELETE', body: JSON.stringify({ expectedVersion: object.version }) });
      setObjects((items) => items.filter((item) => item.id !== object.id));
      setSelectedObjectId((id) => id === object.id ? '' : id);
      setSelectedObjectIds((items) => items.filter((id) => id !== object.id));
    }
    catch (e) { setError((e as Error).message); }
  }
  async function clearMyDrawings() {
    if (!scene || !window.confirm(t('clearMyDrawingsConfirm'))) return;
    try {
      const result = await api<{ deletedCount: number }>(`/api/scenes/${scene.id}/my-drawings`, { method: 'DELETE' });
      setObjects((items) => items.filter((object) => !(object.kind === 'FREEHAND' && object.ownedByMe)));
      if (result.deletedCount) setNotice(t('myDrawingsCleared', { count: result.deletedCount }));
    } catch (e) { setError((e as Error).message); }
  }
  async function updateSceneLayer(layer: SceneLayer, patch: Partial<SceneLayer>) {
    try {
      const { layer: updated } = await api<{ layer: SceneLayer }>(`/api/layers/${layer.id}`, { method: 'PATCH', body: JSON.stringify({ ...patch, expectedVersion: layer.version }) });
      setLayers((items) => items.map((item) => item.id === updated.id ? updated : item).sort((a, b) => a.sortOrder - b.sortOrder));
    } catch (e) { setError((e as Error).message); }
  }
  async function addCustomLayer() {
    if (!scene) return;
    try {
      const { layer } = await api<{ layer: SceneLayer }>(`/api/scenes/${scene.id}/layers`, { method: 'POST', body: JSON.stringify({ name: `${t('customLayer')} ${layers.filter((item) => item.kind === 'CUSTOM').length + 1}`, kind: 'CUSTOM', sortOrder: layers.length, visibleToPlayers: true }) });
      setLayers((items) => [...items, layer].sort((a, b) => a.sortOrder - b.sortOrder)); setActiveLayerId(layer.id);
    } catch (e) { setError((e as Error).message); }
  }
  async function deleteCustomLayer(layer: SceneLayer) {
    try { await api(`/api/layers/${layer.id}`, { method: 'DELETE', body: JSON.stringify({ expectedVersion: layer.version }) }); setLayers((items) => items.filter((item) => item.id !== layer.id)); if (activeLayerId === layer.id) setActiveLayerId(layers.find((item) => item.id !== layer.id)?.id ?? ''); }
    catch (e) { setError((e as Error).message); }
  }
  function startGridCalibration() {
    setGridPreviewSize(null); setCalibrationDistance(null); setCalibrationCellCount('1'); setGridPreviewOffsetX(scene?.gridOffsetX ?? 0); setGridPreviewOffsetY(scene?.gridOffsetY ?? 0); setSceneDialog(null); setCalibrationActive(true);
  }
  function finishGridCalibration(start: { x: number; y: number }, end: { x: number; y: number }) {
    setCalibrationActive(false); setCalibrationCellCount('1'); setCalibrationDistance(Math.hypot(end.x - start.x, end.y - start.y)); setCalibrationDialog(true);
  }
  async function saveCalibratedGrid() {
    if (!scene || gridPreviewSize === null) return;
    try { await patchScene({ gridSize: gridPreviewSize, gridOffsetX: gridPreviewOffsetX ?? 0, gridOffsetY: gridPreviewOffsetY ?? 0 }); setCalibrationDialog(false); setCalibrationDistance(null); setGridPreviewSize(null); setGridPreviewOffsetX(null); setGridPreviewOffsetY(null); setNotice(t('settingsSaved')); }
    catch (e) { setError((e as Error).message); }
  }
  async function useLiveAsset(id:string,kind:'TOKEN'|'IMAGE'|'BACKGROUND',point?:{x:number;y:number}){
    if(!scene||!canManage)return false;
    const position=point??{x:scene.width/2,y:scene.height/2};
    if(kind==='TOKEN')return dropTokenAsset(id,position.x,position.y);
    if(kind==='IMAGE')return Boolean(await addSceneObject('IMAGE',id,undefined,position));
    try{
      const data=await api<{scene:Scene}>(`/api/scenes/${scene.id}/background`,{method:'PUT',body:JSON.stringify({assetId:id,expectedVersion:scene.version})});
      if(!commandHistory.isCurrent())return false;
      setScene(data.scene);setScenes(items=>items.map(item=>item.id===scene.id?data.scene:item));return true;
    }catch(error){setError((error as Error).message);return false;}
  }
  async function showLibraryMap(id:string){
    if(!campaign)return;
    try{
      const next=await api<Scene[]>(`/api/campaigns/${campaign.campaign.id}/scenes`);
      if(!isCurrentScope())return;
      setScenes(next);const target=next.find(item=>item.id===id);if(target)await openScene(target);
    }catch(error){setError((error as Error).message);}
  }
  useEffect(()=>{
    if(atTable&&canManage&&liveLibraryOpen)void fetchLiveAssets();
  },[atTable,canManage,liveLibraryOpen,campaign?.campaign.id]);
  async function fetchLiveAssets(){
    if(!campaign)return;
    try{
      const data=await api<{assets:CampaignAsset[];folders:AssetFolder[];storageBytes:number}>(`/api/campaigns/${campaign.campaign.id}/assets`);
      if(campaignIdRef.current!==campaign.campaign.id)return;
      setAssets(data.assets);setAssetFolders(data.folders);setAssetStorageBytes(data.storageBytes);
    }catch(e){setError((e as Error).message);}
  }
  async function placeQuickNpc(requested:{x:number;y:number}){
    if(!scene||!canManage||!campaign||npcPlacement?.sceneId!==scene.id||npcSending.current)return;
    npcSending.current=true;
    setError('');
    const current=npcPlacement;
    const point=current.uncertain&&current.point?current.point:requested;
    setNpcPlacement({...current,point});
    try{
      let imageAssetId=current.draft.imageAssetId;
      if(current.file){
        const body=new FormData();body.append('files',current.file);
        const upload=await api<{assets:CampaignAsset[];failures?:unknown[]}>(`/api/campaigns/${campaign.campaign.id}/assets?category=TOKEN`,{method:'POST',body,recoverable:'scene'});
        if(!upload.assets[0])throw Error(language==='ru'?'Изображение не загружено':'Image upload failed');
        imageAssetId=upload.assets[0].id;
        setNpcPlacement({...current,point,draft:{...current.draft,imageAssetId},file:null});
      }
      const cell=(n:number,max:number)=>Math.max(0,Math.min(max/scene.gridSize,scene.snapToGrid?Math.round(n/scene.gridSize):n/scene.gridSize));
      const {token}=await api<{token:PublicToken}>('/api/tokens',{method:'POST',recoverable:'scene',body:JSON.stringify({
        ...current.draft,sceneId:scene.id,imageAssetId,x:cell(point.x,scene.width),y:cell(point.y,scene.height),
      })});
      if(!commandHistory.isCurrent())return;
      setTokens(items=>items.some(i=>i.id===token.id)?items:[...items,token]);
      setSelectedObjectIds([]);setSelectedTokenIds([token.id]);setNpcPlacement(null);
      setNotice(language==='ru'?'NPC размещён на карте':'NPC placed on the map');
    }catch(e){if(commandHistory.isCurrent()){
      const message=(e as Error).message;
      setError(message);
      setNpcPlacement(state=>state?.sceneId===scene.id?{...state,uncertain:message==='OUTCOME_UNKNOWN'}:state);
    }}
    finally{npcSending.current=false;}
  }
  async function addToken() {
    if (!scene) return;
    const pending = defaultTokenRequest.current;
    // On multi-floor maps start near the edge, outside the usual building
    // footprint. This is a placement hint, never a change to sight or collision.
    let x = 3 + tokens.length % 5, y = 3;
    if (simpleTable) {
      const cols = Math.max(1, Math.floor(scene.width / scene.gridSize));
      const rows = Math.max(1, Math.floor(scene.height / scene.gridSize));
      const startX = Math.min(3, cols / 2), startY = Math.min(scene.stairsEnabled ? 1 : 3, rows / 2);
      x = startX; y = startY;
      findSpace: for (let row = startY; row < rows; row += 3) {
        for (let col = startX; col < cols; col += 3) {
          if (tokens.some(t => Math.abs(col - t.x) < (t.width + 3) / 2 && Math.abs(row - t.y) < (t.height + 3) / 2)) continue;
          x = col; y = row;
          break findSpace;
        }
      }
    }
    if (pending?.sceneId === scene.id && pending.sending) return;
    const intent = pending?.sceneId === scene.id ? pending : {
      sceneId: scene.id,
      body: JSON.stringify({ sceneId: scene.id, name: `Token ${tokens.length + 1}`, x, y, color: ['#c8794a', '#668d7b', '#b2a26a', '#9b738d'][tokens.length % 4] }),
      sending: false,
    };
    defaultTokenRequest.current = intent;
    intent.sending = true;
    setError('');
    try {
      const { token } = await api<{ token: PublicToken }>('/api/tokens', { method: 'POST', body: intent.body, recoverable: 'scene' });
      if (defaultTokenRequest.current !== intent || !commandHistory.isCurrent()) return;
      defaultTokenRequest.current = null;
      setTokens((items) => items.some((item) => item.id === token.id) ? items : [...items, token]);
    } catch (e) {
      if (defaultTokenRequest.current !== intent) return;
      const message = (e as Error).message;
      if (message !== 'OUTCOME_UNKNOWN') defaultTokenRequest.current = null;
      setError(message);
    } finally {
      intent.sending = false;
    }
  }
  async function dropTokenAsset(assetId: string, worldX: number, worldY: number) {
    const asset = assets.find((item) => item.id === assetId && (item.category === 'TOKEN' || item.category === 'PORTRAIT'));
    if (!asset) return false;
    try { return await placeImageToken(asset, worldX, worldY); }
    catch (e) { setError((e as Error).message); return false; }
  }
  async function placeImageToken(asset: CampaignAsset, worldX: number, worldY: number) {
    if (!scene || !canManage) return false;
    const maxX = Math.max(0, scene.width / scene.gridSize - 0.25);
    const maxY = Math.max(0, scene.height / scene.gridSize - 0.25);
    const rawX = worldX / scene.gridSize; const rawY = worldY / scene.gridSize;
    const x = Math.max(0, Math.min(maxX, scene.snapToGrid ? Math.round(rawX) : rawX));
    const y = Math.max(0, Math.min(maxY, scene.snapToGrid ? Math.round(rawY) : rawY));
    const result = await api<{ token: PublicToken }>('/api/tokens', { method: 'POST', body: JSON.stringify({ sceneId: scene.id, name: asset.name.slice(0, 48), x, y, imageAssetId: asset.id }), recoverable: 'scene' });
    if (!commandHistory.isCurrent()) return false;
    setTokens((items) => items.some((item) => item.id === result.token.id) ? items : [...items, result.token]);
    setAssets((items) => items.map((item) => item.id === asset.id ? { ...item, usageCount: item.usageCount + 1 } : item));
    return true;
  }
  async function pasteToken() {
    if (!scene || tokenClipboard.length === 0) return;
    setError('');
    try {
      const duplicates = tokenClipboard.map((source) => {
        const maxX = Math.max(0, scene.width / scene.gridSize - source.width / 2);
        const maxY = Math.max(0, scene.height / scene.gridSize - source.height / 2);
        const offset=scene.snapToGrid?1:.5;
        return { tokenId: source.id, expectedVersion: source.version,
          x: Math.min(maxX, Math.max(0, source.x + offset)), y: Math.min(maxY, Math.max(0, source.y + offset)) };
      });
      const created = tokenClipboard.length === 1
        ? [await api<{ token: PublicToken }>(`/api/tokens/${tokenClipboard[0]!.id}/duplicate`, { method: 'POST', body: JSON.stringify({ sceneId: scene.id, ...duplicates[0] }), recoverable: 'scene' }).then((result) => result.token)]
        : (await api<{ tokens: PublicToken[] }>(`/api/scenes/${scene.id}/tokens/duplicate`, { method: 'POST', body: JSON.stringify({ sceneId: scene.id, tokens: duplicates }), recoverable: 'scene' })).tokens;
      if (!commandHistory.isCurrent()) return;
      setTokens((items) => [...items, ...created.filter((token) => !items.some((item) => item.id === token.id))]);
      setSelectedTokenIds(created.map((token) => token.id));
      const copiedAssetCounts = new Map<string, number>();
      for (const token of created) if (token.imageAssetId) copiedAssetCounts.set(token.imageAssetId, (copiedAssetCounts.get(token.imageAssetId) ?? 0) + 1);
      setAssets((items) => items.map((asset) => ({ ...asset, usageCount: asset.usageCount + (copiedAssetCounts.get(asset.id) ?? 0) })));
    } catch (e) { setError((e as Error).message); }
  }
  async function invite() {
    if (!campaign) return;
    const campaignId = campaign.campaign.id;
    try {
      const { invitation } = await api<{ invitation: string }>('/api/invitations', { method: 'POST', body: JSON.stringify({ campaignId }) });
      if (!isCurrentScope()) return;
      const link = new URL('/', location.origin);
      link.searchParams.set('invite', invitation);
      try { await navigator.clipboard.writeText(link.href); if (isCurrentScope()) setNotice(t('inviteCreated')); }
      catch { if (isCurrentScope()) setManualInvite({ campaignId, link: link.href }); }
    } catch (e) { if (isCurrentScope()) setError((e as Error).message); }
  }
  async function assignToken(token: PublicToken, ownerUserId: string) {
    try { const result = await api<{ token: PublicToken }>(`/api/tokens/${token.id}/owner`, { method: 'POST', body: JSON.stringify({ ownerUserId: ownerUserId || null }) }); if (commandHistory.isCurrent()) setTokens((items) => items.map((item) => item.id === token.id && result.token.version >= item.version ? result.token : item)); }
    catch (e) { setError((e as Error).message); }
  }
  function applyTokenUpdates(updates: PublicToken[]) {
    if (!commandHistory.isCurrent()) return;
    const byId = new Map(updates.map((token) => [token.id, token]));
    setTokens((items) => items.map((item) => {
      const next = byId.get(item.id);
      return next && next.version >= item.version ? { ...item, ...next } : item;
    }));
  }

  async function updateToken(token: PublicToken, patch: Partial<PublicToken>) {
    const apply = (changes: Partial<PublicToken>) => async (versions: Versions) => {
      const { token: updated } = await api<{ token: PublicToken }>("/api/tokens/" + token.id, {
        method: 'PATCH', body: JSON.stringify({ ...changes, expectedVersion: versions[token.id] }),
      });
      applyTokenUpdates([updated]);
      return updated;
    };
    try {
      const before = versionsOf([token]);
      const updated = await apply(patch)(before);
      commandHistory.record({ before, after: versionsOf([updated]),
        undo: async (versions) => versionsOf([await apply(pickChanged(token, patch))(versions)]),
        redo: async (versions) => versionsOf([await apply(pickChanged(updated, patch))(versions)]),
      });
    } catch (error) { setError((error as Error).message); }
  }

  function movementMessage(reason: string) {
    if(combatError(reason,ru))return combatError(reason,ru);
    if (reason === 'MOVE_BLOCKED') return t('movementBlocked');
    if (reason === 'MOVEMENT_OUTCOME_UNKNOWN') return t('movementUnknown');
    if (reason === 'CONFLICT') return t('historyConflict');
    return reason;
  }

  function reportMovementError(error: unknown, sceneId: string) {
    if (!commandHistory.isCurrent()) return;
    const reason = (error as Error).message;
    setError(movementMessage(reason));
    setWalkError(movementMessage(reason));
    if (reason === 'CONFLICT' || reason === 'MOVEMENT_OUTCOME_UNKNOWN') void reloadSceneContent(sceneId);
  }

  async function applyGroupChanges(selected: PublicToken[], changes: (token: PublicToken) => GroupPatch) {
    if (!scene || selected.length < 2 || selected.length > 50) return;
    const sceneId = scene.id;
    const patches = selected.map((token) => ({ tokenId: token.id, patch: changes(token) }));
    const moves = patches.some(({ patch }) => patch.x !== undefined || patch.y !== undefined);
    if (moves) setError('');
    const inverse = selected.map((token, index) => ({ tokenId: token.id, patch: pickChanged(token, patches[index]!.patch) }));
    const apply = (items: typeof patches) => async (versions: Versions) => {
      const result = await api<{ tokens: PublicToken[] }>("/api/scenes/" + sceneId + "/tokens/group", {
        method: 'PATCH',
        body: JSON.stringify({ updates: items.map((item) => ({ ...item, expectedVersion: versions[item.tokenId] })) }),
      }).catch((error: Error) => {
        if (moves && (error instanceof TypeError || error.message === 'INVALID_RESPONSE' || error.message === 'INTERNAL_ERROR')) {
          throw new Error('MOVEMENT_OUTCOME_UNKNOWN');
        }
        throw error;
      });
      applyTokenUpdates(result.tokens);
      return versionsOf(result.tokens);
    };
    try {
      const before = versionsOf(selected);
      const redo = apply(patches);
      const after = await redo(before);
      commandHistory.record({ before, after, undo: apply(inverse), redo });
    } catch (error) {
      if (moves) reportMovementError(error, sceneId);
      else if (commandHistory.isCurrent()) setError((error as Error).message);
    }
  }

  function updateTokenGroup(patch: GroupPatch) {
    return applyGroupChanges(tokens.filter((token) => selectedTokenIds.includes(token.id)), () => patch);
  }

  function moveTokenGroup(tokenIds: string[], deltaX: number, deltaY: number) {
    return applyGroupChanges(tokens.filter((token) => tokenIds.includes(token.id)), (token) => ({ x: token.x + deltaX, y: token.y + deltaY }));
  }

  async function updateTokenResource(token: PublicToken, index: 0 | 1, patch: Partial<TokenResource>) {
    const resources = token.resources.map((resource, resourceIndex) => {
      const current = resource ?? { label: `Resource ${resourceIndex + 1}`, current: 0, maximum: 0 };
      const visible = resource?.visible ?? false;
      const next = resourceIndex === index ? { ...current, ...patch, visible: patch.visible ?? visible } : { ...current, visible };
      if (resourceIndex === index && next.current > next.maximum) next.current = next.maximum;
      return next;
    }) as [TokenResource, TokenResource];
    await updateToken(token, { resources });
  }
  async function adjustTokenResource(token: PublicToken, resourceIndex: 0 | 1, delta: -1 | 1) {
    try {
      const result = await api<{ token: PublicToken }>(`/api/tokens/${token.id}/resources/adjust`, { method: 'POST', body: JSON.stringify({ resourceIndex, delta, expectedVersion: token.version }) });
      if (commandHistory.isCurrent()) setTokens((items) => items.map((item) => item.id === token.id && result.token.version >= item.version
        ? { ...result.token, ...(item.ownerUserId === result.token.ownerUserId && item.ownerNote !== undefined ? { ownerNote: item.ownerNote } : {}) } : item));
    } catch (e) {
      if (!commandHistory.isCurrent()) return;
      const detail = (e as Error).message;
      setError(`${i18n.language === 'ru' ? 'Изменение не подтверждено. Текущее значение будет загружено; если ответ потерялся, сервер мог применить действие. Проверьте значение перед следующим изменением.' : 'The change was not confirmed. The current value will be reloaded; if the response was lost, the server may have applied it. Review before another adjustment.'} (${detail})`);
      if (scene) try {
        const snapshot = await api<PublicToken[]>(`/api/scenes/${scene.id}/tokens`);
        if (commandHistory.isCurrent()) setTokens(snapshot);
      } catch { /* Keep the outcome-unknown message visible. */ }
    }
  }
  async function uploadBackground(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file || !campaign || !scene) return;
    setError('');
    const form = new FormData(); form.set('file', file);
    try {
      const uploaded = await api<{ asset: CampaignAsset }>(`/api/campaigns/${campaign.campaign.id}/assets`, { method: 'POST', body: form, recoverable: 'scene' });
      if (!commandHistory.isCurrent()) return;
      const updated = await api<{ scene: Scene }>(`/api/scenes/${scene.id}/background`, { method: 'PUT', body: JSON.stringify({ assetId: uploaded.asset.id, expectedVersion: scene.version }) });
      if (!commandHistory.isCurrent()) return;
      setScene(updated.scene); setScenes((items) => items.map((item) => item.id === scene.id ? updated.scene : item)); setNotice('Map uploaded');
    } catch (e) { if (commandHistory.isCurrent()) setError((e as Error).message); }
  }
  function openImageDialog() {
    imageScene.current = undefined;
    setImageDialogScope(currentCharacterStudioScope);
  }
  async function uploadTableImage(file: File, category: CampaignAsset['category']) {
    if (!campaign) throw new Error('NOT_FOUND');
    const form = new FormData();
    form.set('file', file);
    try {
      const { asset } = await api<{ asset: UploadedTableImage }>(`/api/campaigns/${campaign.campaign.id}/assets?category=${category}`, {
        method: 'POST', body: form, recoverable: true,
      });
      if (!asset || !isCurrentScope()) throw new Error('NOT_FOUND');
      setAssets(items => items.some(item => item.id === asset.id) ? items : [...items, { ...asset, usageCount: 0, folderId: null }]);
      return asset;
    } catch (reason) {
      if (/^(INVALID_IMAGE|INVALID_(PNG|JPEG|WEBP)|IMAGE_|FILE_TOO_LARGE)/.test((reason as Error).message)) throw new Error('IMAGE_INVALID');
      throw reason;
    }
  }
  async function placeTableImage(asset: UploadedTableImage, request: ImagePlacement) {
    if (!isCurrentScope()) throw new Error('NOT_FOUND');
    if (request.destination === 'library' || (request.destination === 'map' && request.mapAction === 'library')) {
      setNotice(language === 'ru' ? 'Изображение сохранено в библиотеке' : 'Image saved to the library');
      return;
    }
    if (request.destination === 'map' && request.mapAction === 'new') {
      const created = imageScene.current?.assetId === asset.id
        ? scenes.find(item => item.id === imageScene.current?.scene.id) ?? imageScene.current.scene
        : await createTableScene(request.title.trim(), request.gridSize, asset.id);
      imageScene.current = { assetId: asset.id, scene: created };
      if (request.show && !(await performActivation(created, true))) throw new Error('CONFLICT');
      return;
    }
    if (!scene) throw new Error('NOT_FOUND');
    const target = scene;
    if (request.destination === 'map') {
      try {
        const { scene: updated } = await api<{ scene: Scene }>(`/api/scenes/${target.id}/background`, { method: 'PUT',
          body: JSON.stringify({ assetId: asset.id, expectedVersion: target.version }) });
        if (isCurrentScope()) {
          setScene(updated);
          setScenes(items => items.map(item => item.id === updated.id ? updated : item));
        }
      } catch (reason) {
        if ((reason as Error).message === 'CONFLICT' && isCurrentScope()) {
          await refreshSceneList(target.campaignId).catch(() => {});
        }
        throw reason;
      }
    } else if (request.destination === 'token') {
      await placeImageToken(asset, target.width / 2, target.height / 2);
    } else if (request.destination === 'illustration') {
      setIllustration({ sceneId: target.id, asset });
    } else {
      await placeTablePicture(asset);
    }
  }
  async function placeTablePicture(asset: UploadedTableImage, sharedIllustration = false) {
    const layer = layers.find(item => item.kind === 'OBJECTS' && !item.locked && item.visibleToPlayers);
    if (!layer || !scene) throw new Error('LAYER_NOT_AVAILABLE');
    const maxWidth = sharedIllustration ? scene.width * 0.55 : scene.gridSize * 2;
    const maxHeight = sharedIllustration ? scene.height * 0.55 : scene.gridSize * 2;
    const scale = Math.min(maxWidth / asset.width, maxHeight / asset.height);
    const size = { width: Math.max(1, asset.width * scale), height: Math.max(1, asset.height * scale) };
    if (!await addSceneObject('IMAGE', asset.id, undefined, undefined, layer.id, size)) throw new Error('IMAGE_NOT_PLACED');
  }
  async function showIllustration() {
    if (!illustration || illustration.sceneId !== scene?.id) return;
    try {
      await placeTablePicture(illustration.asset, true);
      if (isCurrentScope()) setIllustration(undefined);
    } catch {
      setError(language === 'ru' ? 'Иллюстрация не добавлена. Проверьте, открыт ли игрокам слой объектов.' : 'Illustration could not be placed. Check that the objects layer is visible to players.');
    }
  }
  async function openAssetLibrary() {
    if (!campaign) return;
    try { const library = await api<{ assets: CampaignAsset[]; folders: AssetFolder[]; storageBytes: number }>(`/api/campaigns/${campaign.campaign.id}/assets`); setAssets(library.assets); setAssetFolders(library.folders); setAssetStorageBytes(library.storageBytes); setAssetLibraryOpen(true); }
    catch (e) { setError((e as Error).message); }
  }
  async function uploadAssetFiles(files: File[]) {
    if (!files.length || !campaign) return;
    setError('');
    const assetPath = `/api/campaigns/${campaign.campaign.id}/assets`;
    const form = new FormData(); for (const file of files) form.append('files', file);
    try {
      const result = await api<{ assets: CampaignAsset[]; failures?: Array<{ filename: string; error: string }> }>(`${assetPath}?category=${assetUploadCategory}`, { method: 'POST', body: form, recoverable: true });
      const library = await api<{ assets: CampaignAsset[]; folders: AssetFolder[]; storageBytes: number }>(assetPath);
      if (!isCurrentScope()) return;
      setAssets(library.assets); setAssetFolders(library.folders); setAssetStorageBytes(library.storageBytes);
      if (result.failures?.length) {
        const retry = i18n.language === 'ru' ? 'Повторите загрузку с теми же файлами в том же порядке.' : 'Repeat the upload with the same files in the same order.';
        setError(`${result.failures.length} ${t('assetUploadFailed')}. ${retry}`);
      }
      else setNotice(t('assetsUploaded', { count: result.assets.length }));
    } catch (e) { if (isCurrentScope()) setError((e as Error).message); }
  }
  function uploadAssets(event: React.ChangeEvent<HTMLInputElement>) {
    const files = [...(event.target.files ?? [])]; event.target.value = '';
    void uploadAssetFiles(files);
  }
  function dropAssets(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault(); event.stopPropagation(); setAssetDropActive(false);
    const tokenAssetId = event.dataTransfer.getData('application/x-nri-token-asset');
    if (tokenAssetId) { window.dispatchEvent(new CustomEvent('nri-drop-token-asset', { detail: { assetId: tokenAssetId, clientX: event.clientX, clientY: event.clientY } })); return; }
    const files = [...event.dataTransfer.files].filter((file) => file.type.startsWith('image/'));
    void uploadAssetFiles(files);
  }
  async function updateAsset(asset: CampaignAsset, patch: Partial<Pick<CampaignAsset, 'name' | 'category' | 'folderId'>>) {
    try {
      const result = await api<{ asset: CampaignAsset }>(`/api/assets/${asset.id}`, { method: 'PATCH', body: JSON.stringify(patch) });
      setAssets((items) => items.map((item) => item.id === asset.id ? { ...item, ...result.asset } : item));
    } catch (e) { setError((e as Error).message); }
  }
  async function createAssetFolder() {
    if (!campaign || !newAssetFolderName.trim()) return;
    try {
      const result = await api<{ folder: AssetFolder }>(`/api/campaigns/${campaign.campaign.id}/asset-folders`, { method: 'POST', body: JSON.stringify({ name: newAssetFolderName }) });
      setAssetFolders((items) => [...items, result.folder].sort((a, b) => a.name.localeCompare(b.name)));
      setNewAssetFolderName('');
    } catch (e) { setError((e as Error).message); }
  }
  async function renameAssetFolder(folder: AssetFolder) {
    const name = window.prompt(t('renameAssetFolder'), folder.name)?.trim();
    if (!name || name === folder.name) return;
    try {
      const result = await api<{ folder: AssetFolder }>(`/api/asset-folders/${folder.id}`, { method: 'PATCH', body: JSON.stringify({ name }) });
      setAssetFolders((items) => items.map((item) => item.id === folder.id ? result.folder : item).sort((a, b) => a.name.localeCompare(b.name)));
    } catch (e) { setError((e as Error).message); }
  }
  async function deleteAssetFolder(folder: AssetFolder) {
    if (!window.confirm(t('confirmDeleteAssetFolder', { name: folder.name }))) return;
    try {
      await api(`/api/asset-folders/${folder.id}`, { method: 'DELETE' });
      setAssetFolders((items) => items.filter((item) => item.id !== folder.id));
      setAssets((items) => items.map((item) => item.folderId === folder.id ? { ...item, folderId: null } : item));
      setAssetFolderFilter('ALL');
    } catch (e) { setError((e as Error).message); }
  }
  async function deleteAsset(asset: CampaignAsset) {
    if (asset.usageCount !== 0) return;
    if (!window.confirm(t('confirmDeleteAsset', { name: asset.name }))) return;
    try { await api(`/api/assets/${asset.id}`, { method: 'DELETE' }); setAssets((items) => items.filter((item) => item.id !== asset.id)); setAssetStorageBytes((bytes) => Math.max(0, bytes - asset.size)); }
    catch (e) { setError((e as Error).message); }
  }
  async function openTokenTrash() {
    if (!campaign) return;
    try { setDeletedTokens(await api<DeletedToken[]>(`/api/campaigns/${campaign.campaign.id}/token-trash`)); setTokenTrashOpen(true); }
    catch (e) { setError((e as Error).message); }
  }
  async function restoreToken(item: DeletedToken) {
    try {
      const result = await api<{ token: PublicToken }>(`/api/tokens/${item.id}/restore`, { method: 'POST', body: JSON.stringify({ expectedVersion: item.version }) });
      if (commandHistory.isCurrent() && scene?.id === item.sceneId) setTokens((items) => items.some((token) => token.id === result.token.id) ? items : [...items, result.token]);
      setDeletedTokens((items) => items.filter((token) => token.id !== item.id));
    } catch (e) { setError((e as Error).message); }
  }
  function requestDeleteToken(token: PublicToken) {
    setConfirmText(t('confirmDeleteToken', { name: token.name }));
    setConfirmAction(() => async () => {
      try {
        await api(`/api/tokens/${token.id}`, { method: 'DELETE', body: JSON.stringify({ expectedVersion: token.version }) });
        setTokens((items) => items.filter((item) => item.id !== token.id));
        setConfirmAction(null);
      } catch (e) { setError((e as Error).message); setConfirmAction(null); }
    });
  }
  async function submitInitiative(action: 'end-turn' | 'start' | 'advance' | 'stop' | 'entries', body: object) {
    if (!campaign || initiativeRequest.current) return;
    const campaignId = campaign.campaign.id;
    initiativeRequest.current = true;
    setInitiativePending(true);
    try {
      const view = await api<InitiativeView>(`/api/campaigns/${campaignId}/initiative/${action}`, { method: 'POST', body: JSON.stringify(body) });
      if (isCurrentScope()) setInitiative(view);
      return true;
    } catch (error) {
      if (campaignIdRef.current === campaignId) {
        setError((error as Error).message);
        if ((error as Error).message === 'CONFLICT') {
          const latest = await api<InitiativeView>(`/api/campaigns/${campaignId}/initiative`).catch(() => undefined);
          if (latest && isCurrentScope()) setInitiative(latest);
        }
      }
    } finally {
      initiativeRequest.current = false;
      setInitiativePending(false);
    }
  }
  function startInitiative() {
    if (!campaign || !scene) return;
    const entries = tokens.map((token) => ({ tokenId: token.id, label: token.name, score: Number(initiativeScores[token.id] ?? 0) }));
    if (!entries.length || entries.some((entry) => !Number.isInteger(entry.score))) { setError(t('initiativeInvalid')); return; }
    return submitInitiative('start', { sceneId: scene.id, entries });
  }
  async function editInitiative(command: InitiativeEdit) {
    if (initiative.tracker) await submitInitiative('entries', { ...command, expectedVersion: initiative.tracker.version });
  }
  function advanceInitiative() {
    if (initiative.tracker) return submitInitiative('advance', { expectedVersion: initiative.tracker.version });
  }
  function stopInitiative() {
    if (initiative.tracker) return submitInitiative('stop', { expectedVersion: initiative.tracker.version });
  }
  async function moveToken(token: PublicToken, x: number, y: number, waypoints?: {x:number;y:number}[]) {
    const move = (nextX: number, nextY: number, via?: {x:number;y:number}[]) => async (versions: Versions) => {
      if (!socket.connected) throw new Error(t('offline'));
      reportFogPhase('move-dispatch');
      const result = await socket.timeout(5000).emitWithAck('token:move', { tokenId: token.id, x: nextX, y: nextY, waypoints: via, expectedVersion: versions[token.id] })
        .catch(() => { throw new Error('MOVEMENT_OUTCOME_UNKNOWN'); }) as { error?: string; token?: PublicToken };
      if (result.error === 'INTERNAL_ERROR') throw new Error('MOVEMENT_OUTCOME_UNKNOWN');
      if (result.token) applyTokenUpdates([result.token]);
      if (!result.token || result.error) throw new Error(result.error ?? 'MOVE_FAILED');
      reportFogPhase('move-acknowledged');
      return versionsOf([result.token]);
    };
    try {
      if (!connected) throw new Error(t('offline'));
      if (x === token.x && y === token.y && !waypoints?.length) return;
      setError('');
      const before = versionsOf([token]);
      const redo = move(x, y, waypoints);
      const after = await redo(before);
      commandHistory.record({ before, after, undo: move(token.x, token.y, waypoints?.slice().reverse()), redo });
      return true;
    } catch (error) { reportMovementError(error, token.sceneId); return false; }
  }

  async function transferToken(source:PublicToken,target:Scene){
    const from=scenes.find(s=>s.id===source.sceneId);
    if(!from||!canManage||!connected)return;
    const apply=(origin:Scene,dest:Scene,x:number,y:number)=>async(versions:Versions)=>{
      const result=await api<{token:PublicToken}>('/api/tokens/'+source.id+'/transfer',{method:'POST',
        body:JSON.stringify({sourceSceneId:origin.id,destinationSceneId:dest.id,x,y,expectedVersion:versions[source.id]})});
      if(scene?.id===origin.id)setTokens(rows=>rows.filter(t=>t.id!==source.id));
      if(scene?.id===dest.id)applyTokenUpdates([result.token]);
      return versionsOf([result.token]);
    };
    const redo=apply(from,target,Math.floor(target.width/target.gridSize/2),Math.floor(target.height/target.gridSize/2));
    try{const before=versionsOf([source]);const after=await redo(before);
      commandHistory.record({before,after,undo:apply(target,from,source.x,source.y),redo});
    }catch(e){setError((e as Error).message==='IN_INITIATIVE'?(language==='ru'?'Завершите инициативу перед переносом':'End initiative before transferring this token'):(e as Error).message);}
  }
  function openTokenSheet(characterId:string,tokenId:string,tab:typeof studioTab='sheet'){
    setStudioSection('characters');
    setPortraitToken(tokenId);
    setStudioTab(tab);
    setCharacterStudioSheet(characterId);
    setCharacterStudioScope(currentCharacterStudioScope);
  }

  function transmitChat(pending: NonNullable<typeof pendingChat>) {
    if (!connected || campaign?.campaign.id !== pending.campaignId) { setPendingChat({ ...pending, state: 'unknown' }); return; }
    setPendingChat({ ...pending, state: 'sending' });
    socket.timeout(5000).emit('chat:send', pending, (timeout: Error | null, result: { error?: string; message?: ChatItem }) => {
      if (timeout) {
        if (campaignIdRef.current === pending.campaignId) setPendingChat((current) => current?.clientMessageId === pending.clientMessageId ? { ...pending, state: 'unknown' } : current);
        return;
      }
      if (result.message && isCurrentScope() && result.message.campaignId === campaignIdRef.current) {
        setMessages((items) => items.some((item) => item.id === result.message!.id) ? items : [...items.slice(-99), result.message!]);
        setChatText(''); setPendingChat((current) => current?.clientMessageId === pending.clientMessageId ? null : current);
      } else if (campaignIdRef.current === pending.campaignId) {
        setPendingChat((current) => current?.clientMessageId === pending.clientMessageId ? null : current);
        if (result.error) setError(result.error);
      }
    });
  }
  function sendChat(event: React.FormEvent) {
    event.preventDefault(); if (!campaign) return;
    if (pendingChat?.state === 'unknown' && pendingChat.campaignId === campaign.campaign.id) { transmitChat(pendingChat); return; }
    if (pendingChat || !chatText.trim()) return;
    transmitChat({ campaignId: campaign.campaign.id, clientMessageId: crypto.randomUUID(), body: chatText.trim(), recipientId: messageRecipient || null, state: 'sending' });
  }
  function transmitRoll(pending: NonNullable<typeof pendingRoll>) {
    if (!connected || campaign?.campaign.id !== pending.campaignId) { setPendingRoll({ ...pending, state: 'unknown' }); return; }
    setPendingRoll({ ...pending, state: 'sending' });
    socket.timeout(5000).emit('dice:roll', pending, (timeout: Error | null, result: { error?: string; roll?: RollItem }) => {
      if (timeout) {
        if (campaignIdRef.current === pending.campaignId) setPendingRoll((current) => current?.requestId === pending.requestId ? { ...pending, state: 'unknown' } : current);
        return;
      }
      if (result.roll && isCurrentScope() && result.roll.campaignId === campaignIdRef.current) {
        setRolls((items) => result.roll!.id && items.some((item) => item.id === result.roll!.id) ? items : [...items.slice(-19), result.roll!]);
        setPendingRoll((current) => current?.requestId === pending.requestId ? null : current);
      } else if (campaignIdRef.current === pending.campaignId) {
        setPendingRoll((current) => current?.requestId === pending.requestId ? null : current);
        if (result.error) setError(result.error);
      }
    });
  }
  function rollDice(expression='1d20') {
    if (!campaign) return;
    if (pendingRoll?.state === 'unknown' && pendingRoll.campaignId === campaign.campaign.id) { transmitRoll(pendingRoll); return; }
    if (pendingRoll) return;
    if(!parseDiceExpression(expression)){setError(language==='ru'?'Проверьте число кубиков и модификатор.':'Check the dice count and modifier.');return;}
    transmitRoll({ campaignId: campaign.campaign.id, requestId: crypto.randomUUID(), expression,
      hidden: hiddenRoll, ...(privateRoll ? { privateRoll: true } : {}), state: 'sending' });
  }
  const activeEntry = initiative.tracker?.active ? initiative.entries.find(e=>e.id===initiative.tracker?.currentEntryId) : undefined;
  const turnToken = activeEntry?.tokenId;
  const actingToken = tokens.find(t=>t.id===turnToken);
  const ownTurn = !!actingToken && !!user && actingToken.ownerUserId===user.id;
  // Reset inspection on handoff without arming click-to-move.
  useEffect(()=>{
    if(turnToken||walkId)setSelectedTokenIds([]);
    setWalkId(id=>id===null?null:'');
  },[turnToken]);
  if (!user) return <SignIn mode={authMode} busy={busy} error={error}
    onSubmit={(event) => void submitAuth(event)}
    onToggle={() => { setError(''); setAuthMode(authMode === 'login' ? 'register' : 'login'); }} />;

  const exchangeScope=[user?.id,campaign?.campaign.id,campaign?.role,scene?.id].join('/');
  function openCharacters(section: 'characters' | 'admissions' = 'characters', sectionTab: typeof studioTab = 'sheet') {
    setStudioSection(section);
    setStudioTab(sectionTab);
    setPortraitToken(null);
    setCharacterStudioSheet(null);
    setCharacterStudioScope(currentCharacterStudioScope);
  }

  function focusWorkspaceTab(next: WorkspaceTab) {
    workspace.update({ tab: next, rightRailCollapsed: false });
    if (next === 'chat' || next === 'roll' || next === 'initiative') setInspectRail(next);
  }
  function toggleSimpleRail(next: WorkspaceTab) {
    if (simpleRail && tab === next) workspace.update({ rightRailCollapsed: true });
    else focusWorkspaceTab(next);
  }
  function enterTable() {
    if (!campaign) return;
    setTableCampaignId(campaign.campaign.id);
    location.hash = 'campaigns/' + campaign.campaign.id + '/table';
  }
  function displayLabel(state: SceneDisplay) {
    const labels = {
      waiting: ru ? 'Ждём открытия стола' : 'Waiting for the tabletop',
      loading: ru ? 'Загрузка карты' : 'Loading the map',
      rendered: ru ? 'Карта отрисована' : 'Map rendered',
      error: ru ? 'Ошибка загрузки карты' : 'Map failed to load',
      'no-map': ru ? 'У сцены пока нет карты' : 'This scene has no map yet',
      'no-sight': !canManage && !compactHero && fog.image?.hasSightSource === false
        ? (ru ? 'Игроку не назначен персонаж или источник зрения' : 'No character or sight source is assigned to you')
        : (ru ? 'Карта загружена · нет видимой области' : 'Map loaded · no visible area'),
    };
    return labels[state];
  }
  function openSightSetup() {
    if (scene) setSightSetup({ sceneId: scene.id });
  }
  async function assignSightSource(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!scene || sightSetup?.sceneId !== scene.id || sightSetup.pending) return;
    const form = new FormData(event.currentTarget);
    const token = tokens.find(item => item.id === form.get('token'));
    if (!token) return;
    setSightSetup({ sceneId: scene.id, pending: true });
    try {
      const { token: updated } = await api<{ token: PublicToken }>(`/api/tokens/${token.id}/owner`, { method: 'POST',
        body: JSON.stringify({ ownerUserId: form.get('player'), expectedVersion: token.version, visionRadius: Number(form.get('radius')) }) });
      if (commandHistory.isCurrent()) {
        applyTokenUpdates([updated]);
        setSightSetup(undefined);
      }
    } catch {
      if (commandHistory.isCurrent()) {
        setSightSetup({ sceneId: scene.id, error: true });
        void reloadSceneContent(scene.id, true);
      }
    }
  }
  function changeFog() {
    const policy = geometry.visibilityPolicy;
    if (!policy) return;
    if (policy.enabled && scene?.backgroundAssetId && !policy.backgroundMapPublic) {
      setConfirmText(language === 'ru'
        ? 'Выключить туман и открыть фон карты игрокам?'
        : 'Disable fog and reveal the map background to players?');
      setConfirmAction(() => () => { setConfirmAction(null); geometry.setVisibilityPolicy(false, true); });
    } else if (simpleTable && !policy.enabled && scene) {
      const missing = members.filter(member => member.role === 'PLAYER' && !tokens.some(token =>
        token.ownerUserId === member.userId && !token.hidden && token.visionRadius));
      if (missing.length) {
        openSightSetup();
        return;
      }
      setConfirmText(ru ? 'Включить динамическую видимость для этой сцены?' : 'Enable dynamic vision for this scene?');
      setConfirmAction(() => () => { setConfirmAction(null); geometry.setVisibilityPolicy(true, false); });
    } else {
      geometry.setVisibilityPolicy(!policy.enabled, false);
    }
  }
  const compactHero = !canManage
    ? (ownTurn?actingToken:undefined) ?? tokens.find(token => token.ownerUserId === user.id && selectedTokenIds.includes(token.id)) ??
      tokens.find(token => token.ownerUserId === user.id)
    : undefined;

  const actor = canManage ? tokens.find(t=>t.id===selectedTokenIds[0]) ?? tokens.find(t=>t.id===turnToken) : compactHero;
  const characterBoard = atTable && connected && scene && scene.campaignId === campaign?.campaign.id &&
    (canManage || scene.isActive) ? { sceneId: scene.id, targets: sceneActionTargets(scene.id, tokens, canManage, language === 'ru') } : undefined;
  const playControls = <>
          <button className="quiet-button" aria-pressed={simpleRail && tab === 'roll'} onClick={() => toggleSimpleRail('roll')}>{ru ? 'Кубики' : 'Dice'}</button>
          <button className="quiet-button" aria-pressed={simpleRail && tab === 'chat'} onClick={() => toggleSimpleRail('chat')}>{t('chat')}</button>
  </>;
  const adventurePanel = campaign && <Suspense fallback={null}><CampaignAdventure key={currentCharacterStudioScope}
    campaignId={campaign.campaign.id} showBoard={!atTable} role={campaign.role === 'OWNER' || campaign.role === 'GM' ? campaign.role : 'PLAYER'}
    language={language} socket={socket} /></Suspense>;
  const campaignChat = <section className="rail-section chat-section"><div className="section-title">◌ {t('chat')}</div><select className="message-recipient" aria-label={t('chatRecipient')} value={messageRecipient} onChange={(event) => setMessageRecipient(event.target.value)}><option value="">{t('chatEveryone')}</option>{members.filter((member) => member.userId !== user.id && (canManage || member.role === 'OWNER' || member.role === 'GM')).map((member) => <option key={member.userId} value={member.userId}>{experience.privateChat} · {member.displayName}</option>)}</select><div className="chat-messages">{messages.map((message) => <div className={`chat-message ${message.private ? 'private' : ''}`} key={message.id}><strong>{message.private ? '🔒 ' : ''}{message.displayName}</strong><p>{message.body}</p></div>)}</div><form className="chat-compose" onSubmit={sendChat}><input value={chatText} disabled={Boolean(pendingChat)} onChange={(e) => setChatText(e.target.value)} maxLength={2000} placeholder={t('chatPlaceholder')} /><button aria-label={pendingChat?.state === 'unknown' ? (i18n.language === 'ru' ? 'Безопасно повторить' : 'Retry safely') : t('send')} disabled={pendingChat?.state === 'sending'}>{pendingChat?.state === 'unknown' ? (i18n.language === 'ru' ? 'Повторить' : 'Retry') : '↗'}</button></form>{pendingChat && <small role="status">{pendingChat.state === 'sending' ? (i18n.language === 'ru' ? 'Отправка…' : 'Sending…') : (i18n.language === 'ru' ? 'Исход неизвестен. Повтор использует тот же ID.' : 'Outcome unknown. Retry uses the same ID.')}</small>}</section>;

  const timeControls = (
    <div className="r21-ambient-controls" role="group" aria-label={language === 'ru' ? 'Время суток' : 'Time of day'}>
      {(['DAY', 'TWILIGHT', 'NIGHT'] as const).map(mode => <button key={mode} type="button" className="quiet-button"
        disabled={!connected || !geometry.editable || geometry.lightingChanged}
        onClick={() => geometry.setAmbient(mode)} aria-pressed={geometry.ambient === mode}>
        {mode === 'TWILIGHT' ? language === 'ru' ? 'Сумерки' : 'Twilight' : t(mode === 'DAY' ? 'lightingDay' : 'lightingNight')}
      </button>)}
    </div>
  );
  return <main className="app-shell" data-theme={theme}>
    <header className="topbar">
      <button className="brand wordmark" onClick={()=>{if(leaveWorkspace(language==='ru'))leaveCampaign();}}><DoorMark /><span>EVERDOOR</span></button>
      <nav className="r2-main-contexts" aria-label={language === 'ru' ? 'Основная навигация' : 'Primary navigation'}>
        <a href="#campaigns" aria-current={!campaign && !authoring && !libraryOpen && !studio && !personalRoute ? 'page' : undefined}>
          {language === 'ru' ? 'Кампании' : 'Campaigns'}
        </a>
        <WorkspaceMenu key={user.id} ownerId={user.id} ru={language==='ru'} campaigns={campaigns} activeCampaign={campaign?.campaign.id??null} table={atTable} character={!!characterStudioScope} prepare={!atTable||canManage} returnCampaign={atTable?null:gameReturn?.campaignId??null} mainContexts/>
        {(campaign || gameReturn) && <a aria-current={atTable ? 'page' : undefined}
          href={`#campaigns/${campaign?.campaign.id ?? gameReturn?.campaignId}/table`}>{language === 'ru' ? 'Игра' : 'Play'}</a>}
      </nav>
      <div className="topbar-right">
        {atTable && <span className={`live-status ${connected ? 'online' : ''}`}><i />{t(connected ? 'connection' : 'offline')}</span>}
        {!campaign && !libraryOpen && !studio && !authoring && !personalRoute && <button className="button secondary" onClick={() => navigateAuthoring('master-studio')}>
          {language === 'ru' ? 'Мастерская ведущего' : 'Master Studio'}
        </button>}
        {!campaign && !libraryOpen && !studio && !authoring && !personalRoute && <button className="button secondary" onClick={() => navigateStudio(true)}>
          {i18n.language.startsWith('ru') ? 'Мастерская карт' : 'Map Studio'}
        </button>}
        {!campaign && !libraryOpen && !studio && !authoring && !personalRoute && <button className="button secondary" onClick={() => setLibraryOpen(true)}>
          {i18n.language.startsWith('ru') ? 'Библиотека правил' : 'Ruleset Library'}
        </button>}
        <span className="user-chip">{user.displayName}</span>
        <button className="icon-button" aria-label={t(theme === 'dark' ? 'switchToLight' : 'switchToDark')}
          onClick={() => setTheme((current) => current === 'dark' ? 'light' : 'dark')}>
          {t(theme === 'dark' ? 'lightTheme' : 'darkTheme')}
        </button>
        <LanguageControl />
        <button className="quiet-button" onClick={() => void api('/api/auth/logout', { method: 'POST' }).finally(() => {
          try {localStorage.removeItem('everdoor.workspace.'+user.id);} catch {/* Private browsing. */}
          leaveCampaign();
          setCampaigns([]);
          setArchivedCampaigns([]);
          setError('');
          setNotice('');
          setAuthMode('login');
          setLibraryOpen(false);
          setCreationPin(null);
          setUser(null);
          socket.disconnect();
        })}>{t('signOut')}</button>
      </div>
    </header>
    {!campaign && personalRoute ? <Suspense fallback={<p role="status">{t('loading')}</p>}>
      <PersonalSheets key={user.id+workspacePath} language={language} id={personalRoute[1]??null} viewerId={user.id}/>
    </Suspense> : !campaign && authoring ? <Suspense fallback={<p role="status">{t('loading')}</p>}>
      {authoring === 'item-studio' ? <ItemStudio language={language}/> : authoring === 'master-studio' ? <MasterStudio key={user.id} ownerId={user.id} language={language} onBack={() => navigateAuthoring(null)}
        onMaps={() => navigateStudio(true)} onRules={() => setLibraryOpen(true)} onCharacters={()=>{if(leaveWorkspace(language==='ru'))location.hash='characters';}}
        onAdventures={() => navigateAuthoring('adventures')} /> :
        <AdventureBuilder key={user.id} ownerId={user.id} language={language} onBack={() => navigateAuthoring('master-studio')}
          onCampaign={async id => {
            try {
              const entries = await api<Campaign[]>('/api/campaigns');
              const entry = entries.find(c => c.campaign.id === id);
              if (!entry) return;
              setCampaigns(entries); navigateAuthoring(null); setTableCampaignId(''); setCampaign(entry);
            } catch (cause) { setError((cause as Error).message); }
          }} />}

    </Suspense> : !campaign && studio ? <Suspense fallback={<p role="status">{t('loading')}</p>}>
      <MapStudio key={user.id} ownerId={user.id} id={studio.id} language={i18n.language.startsWith('ru') ? 'ru' : 'en'} campaigns={campaigns}
        onOpen={id => navigateStudio(true, id)} onClose={() => navigateStudio(false)} onScene={(campaignId, sceneId) => {
          const entry = campaigns.find(value => value.campaign.id === campaignId && value.role !== 'PLAYER');
          if (!entry) return;
          navigateStudio(false); setMapScene({ campaignId, sceneId }); setCampaign(entry); setTableCampaignId(campaignId);
        }} />
    </Suspense> : !campaign && libraryOpen ? <Suspense fallback={<p role="status">{t('loading')}</p>}>
      <RulesetLibrary key={library.id??'library'} onProject={id=>{location.hash=id?'rulesets/'+id:'rulesets';}} {...(library.id && { initialRulesetId: library.id })} language={i18n.language.startsWith('ru') ? 'ru' : 'en'} onClose={() => setLibraryOpen(false)}
        onUseRuleset={(pin) => { setCreationPin(pin); setLibraryOpen(false); }} />
    </Suspense> : !campaign ? <CampaignDoors initialPin={creationPin} onCancelCreation={() => setCreationPin(null)} campaigns={campaigns} archived={archivedCampaigns} busy={busy} loading={loadingCampaigns}
      onOpen={(entry) => { clearRecoverableRequests(); setTableCampaignId(''); setCampaign(entry); location.hash='campaigns/'+entry.campaign.id; }}
      onCreate={createCampaign} onDoorSaved={updateDoor} onCopy={(entry) => void duplicateCampaign(entry)}
      onArchive={(entry) => void updateCampaignArchive(entry, true)} onRestore={(entry) => void updateCampaignArchive(entry, false)}
      onLoadArchived={() => void loadArchivedCampaigns()} />
      : !atTable ? <><CampaignLobby key={currentCharacterStudioScope} campaign={campaign} userId={user.id} socket={socket} members={members} scene={scenes.find((item) => item.isActive) ?? null}
        connected={connected} busy={busy} onBack={leaveCampaign} onEnter={enterTable}
        {...(simpleTable && canManage && { onAddMap: () => { enterTable(); openImageDialog(); } })}
        onCharacters={() => openCharacters()} onApplications={() => openCharacters('admissions')} onInvite={() => void invite()} chat={campaignChat} adventure={adventurePanel} />
        {campaign.role === 'OWNER' && <CampaignRuleSettings key={campaign.campaign.id} campaignId={campaign.campaign.id} ru={language === 'ru'} />}
        {canManage&&<div className="lobby-door-setting"><CampaignDoorSettings entry={campaign} onSaved={updateDoor}/></div>}</>
      : <section className={`table-layout recovery-table ${layout !== 'classic' ? 'rebuild-workspace' : ''} ${canManage ? 'gm-workspace' : 'player-workspace'} ${simpleTable ? 'first-session-table' : ''}`}
        data-layout={layout} data-panel-pinned={workspace.panelPinned} data-panel-tab={tab}>
      <header className="table-heading" hidden={simpleTable}>
        <div className="r21-table-identification">
          <button className="back-link" onClick={returnToLobby}>← {experience.lobby}</button>
          <span className="workspace-title">{canManage ? experience.gmScreen : experience.playerTable}</span>
          <h1>{campaign.campaign.title}</h1>
        </div>
        <div className="table-actions" hidden={simpleTable}>
          <button type="button" className="quiet-button" onClick={() => workspace.update({ simple: true, rightRailCollapsed: true })}>{ru ? 'Простой стол' : 'Simple tabletop'}</button>
          {canManage && <button className="button secondary" onClick={openImageDialog}>{ru ? 'Добавить изображение' : 'Add image'}</button>}
          {layout !== 'classic' && canManage && scene && <div className="r21-visibility-tools" role="group" aria-label={language === 'ru' ? 'Освещение и обзор' : 'Lighting and visibility'}>
            {timeControls}
            <button type="button" className="quiet-button" disabled={!geometry.editable || geometry.lightingChanged}
              onClick={changeFog} aria-pressed={geometry.visibilityPolicy?.enabled ?? false}>
              {language === 'ru' ? 'Туман войны' : 'Fog of war'}
            </button>
            {scene.isActive && connected && <PlayerView sceneId={scene.id} members={members} tokens={tokens} fog={geometry.visibilityPolicy?.enabled ?? false}
              vision={geometry.lighting?.vision} sceneRevision={geometry.lightRevision} linkedSight={geometry.linkedSight} />}
          </div>}
          <WorkspaceModes layout={layout} manage={canManage} ru={language === 'ru'} onLayout={next => {
            if (next === 'classic') setPrivateRoll(false);
            workspace.update(value => ({
              layout: next,
              ...(next === 'expanded' ? { rightRailCollapsed: false, tab: value.tab === 'all' ? 'hero' : value.tab }
                : value.tab === 'hero' ? { tab: 'all' as const } : {}),
              ...((next === 'immersion' || next === 'compact') && !value.panelPinned && (value.tab === 'all' || value.tab === 'hero')
                ? { rightRailCollapsed: true } : {}),
            }));
          }}/>
          {canManage && <button className="button secondary" disabled={!scene} aria-pressed={liveLibraryOpen}
            onClick={() => workspace.update(value => ({ liveLibraryOpen: !value.liveLibraryOpen }))}><InstrumentIcon name="folder" />{language === 'ru' ? 'Материалы' : 'Live Library'}</button>}
          {!simpleTable && adventurePanel}
          <button className="quiet-button" onClick={()=>setExchange({scope:exchangeScope})}>{language==='ru'?'Добыча и обмен':'Loot and trade'}</button>
          <button className="button secondary r21-utility" title={t('characterStudio')} onClick={() => openCharacters()}><InstrumentIcon name="sheet" /><span>{t('characterStudio')}</span></button>
          <button className="button secondary r21-utility" onClick={() => void toggleFullscreen()} title={t(fullscreen ? 'exitFullscreen' : 'enterFullscreen')}><InstrumentIcon name="expand" /><span>{t(fullscreen ? 'exitFullscreen' : 'enterFullscreen')}</span></button>
          <button type="button" className="quiet-button recovery-layout-reset r21-utility" onClick={workspace.reset}
            title={language==='ru'?'Сбросить панели':'Reset panels'}>
            <InstrumentIcon name="layout" /><span>{language==='ru'?'Сбросить панели':'Reset panels'}</span>
          </button>
          <button className="quiet-button r21-utility" disabled={!(geometry.mode ? geometry.canUndo : commandHistory.canUndo)}
            onClick={() => geometry.mode ? geometry.applyHistory('undo') : void commandHistory.apply('undo')} title={t(geometry.mode ? 'geometryUndo' : 'undoMove')}><InstrumentIcon name="undo" /><span>{t('undoMove')}</span></button>
          <button className="quiet-button r21-utility" disabled={!(geometry.mode ? geometry.canRedo : commandHistory.canRedo)}
            onClick={() => geometry.mode ? geometry.applyHistory('redo') : void commandHistory.apply('redo')} title={t(geometry.mode ? 'geometryRedo' : 'redoMove')}><InstrumentIcon name="redo" /><span>{t('redoMove')}</span></button>
        </div>
      </header>
      {simpleTable && <>
        <div className="first-table-header">
          <button className="back-link first-table-back" onClick={returnToLobby}>← {experience.lobby}</button>
          <div className="first-table-id"><span>{campaign.campaign.title}</span><h2>{scene?.title ?? (ru ? 'Игровой стол' : 'Tabletop')}</h2></div>
          {canManage && <button className={scene?.isActive ? "button secondary first-assigned" : "button primary"} disabled={!connected || !scene?.backgroundAssetId || scene.isActive || scene.interiorFloor || activation?.pending}
            onClick={() => scene && void performActivation(scene, true)}>
            {activation?.pending ? (ru ? 'Назначаем…' : 'Assigning…')
              : scene?.interiorFloor ? (ru ? 'Вход по лестнице' : 'Use stairs')
              : scene?.isActive ? (ru ? 'Назначено игрокам' : 'Shared with players')
              : (ru ? 'Показать игрокам' : 'Show to players')}
          </button>}
          <details>
            <summary>{ru ? 'Настройки' : 'Settings'}</summary>
            <button type="button" className="quiet-button" onClick={() => workspace.update({ simple: false })}>
              {ru ? 'Расширенный стол' : 'Advanced tabletop'}
            </button>
            {canManage && scene && <button type="button" className="quiet-button" onClick={() => setSceneDialog('grid')}>
              {t('gridSettings')}
            </button>}
          </details>
          {!canManage && <nav className="first-play-tools" aria-label={ru ? 'Инструменты стола' : 'Tabletop tools'}>{playControls}</nav>}
          <div className="first-table-status" role="status">
          {initiative.tracker?.active && <button className="quiet-button first-turn" onClick={() => toggleSimpleRail('initiative')}>
            {ru ? 'Ход' : 'Turn'} · {initiative.entries.find(entry => entry.id === initiative.tracker?.currentEntryId)?.label ?? (ru ? 'Скрытый ход' : 'Hidden turn')}
          </button>}
          {canManage ? <>
            {!scene?.isActive && <span>{ru ? 'Назначено игрокам' : 'Assigned to players'} · {assignedScene?.title ?? '—'}</span>}
            <PlayerDisplays key={currentCharacterStudioScope} campaignId={campaign.campaign.id} ru={ru}
              members={members} displays={sceneDelivery} label={displayLabel} scene={scene} assigned={assignedScene}
              tokens={tokens} onSight={openSightSetup} onSheet={id => openTokenSheet(id, '')}
              onSelect={token => { setSelectedTokenIds([token.id]); inspectPlacedToken(token); }} />
            {activation?.failed && activation.id === scene?.id && <span role="alert">
              {ru ? 'Показ не подтверждён. Нажмите «Показать игрокам» снова.' : 'Sharing was not confirmed. Choose “Show to players” again.'}
            </span>}
          </> : <>
            <span>{ru ? 'Ведущий' : 'GM'} · {members.filter(item => item.role === 'OWNER' || item.role === 'GM').map(item => item.displayName).join(', ') || '—'}</span>
            {!connected && <span>{ru ? 'Восстанавливаем соединение…' : 'Reconnecting…'}</span>}
            {scene && <span>{displayLabel(displayState)}</span>}
            {scene && !compactHero && <span>{ru ? 'На сцене нет доступного вам токена' : 'You have no available token on this scene'}</span>}
            {scene && displayState === 'error' && <button className="quiet-button" onClick={() => fogSceneId ? fog.retry() : setBackgroundRetry(value => value + 1)}>
              {ru ? 'Повторить загрузку' : 'Retry loading'}
            </button>}
          </>}
          </div>
        </div>
      </>}
      <div className="table-scene-bar" hidden={simpleTable}>
      {canManage && <button className="quiet-button scene-bar-tool" onClick={openSceneCreator} title={t('addScene')}
        aria-label={'＋ ' + t('addScene')}><InstrumentIcon name="map" /></button>}
      {canManage && <details className="preparation-tools gm-instruments table-disclosure">
        <summary>{experience.prepTools}</summary>
        <div className="preparation-actions">
          <button className="button secondary" onClick={() => void invite()} title={t('invite')}><InstrumentIcon name="people" />{t('invite')}</button>
          <button className="button secondary" onClick={() => void openAssetLibrary()} title={t('assetLibrary')}><InstrumentIcon name="folder" />{t('assetLibrary')}</button>
          <button className="button secondary" onClick={() => void openTokenTrash()} title={t('tokenTrash')}><InstrumentIcon name="archive" />{t('tokenTrash')}</button>
          <button className="button secondary" onClick={() => mapInput.current?.click()} disabled={!scene} title={t('uploadMap')}><InstrumentIcon name="upload" />{t('uploadMap')}</button>
          <input ref={mapInput} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={uploadBackground} />
          <button className="button secondary" disabled={!scene} onClick={()=>{setQuickNpc(true);void fetchLiveAssets();}}>{language==='ru'?'Быстрый NPC':'Quick NPC'}</button>
          {layout === 'classic' && scene?.isActive && connected && <PlayerView sceneId={scene.id} members={members} tokens={tokens}
            fog={geometry.visibilityPolicy?.enabled ?? false} vision={geometry.lighting?.vision} sceneRevision={geometry.lightRevision}
            linkedSight={geometry.linkedSight} />}
          <label className="quiet-button"><input type="checkbox" checked={Boolean(campaign.campaign.playersCanDraw)}
            onChange={(event) => void setPlayerDrawingPermission(event.target.checked)} />{t('playersCanDraw')}</label>
        </div>
      </details>}
      {canManage && <button className="quiet-button scene-bar-tool" onClick={() => void addToken()} disabled={!scene}
        title={t('addToken')} aria-label={t('addToken')}><InstrumentIcon name="token" /></button>}

        <div className="scene-workbench">{canManage&&<SceneShelf key={user.id+campaign.campaign.id} scope={user.id+':'+campaign.campaign.id} current={scene?.id??''} scenes={scenes} ru={language==='ru'} open={openScene}/>}<div className="scene-tabs">{scenes.map((item) => <div className={`scene-tab-wrap ${scene?.id === item.id ? 'selected' : ''}`} key={item.id} onContextMenu={(event) => { event.preventDefault(); if (canManage) setSceneMenu({ x: event.clientX, y: event.clientY, scene: item }); }}><button className="scene-tab" onClick={() => void openScene(item)}><span className="scene-thumbnail" style={item.backgroundAssetId ? { backgroundImage: `url(/api/assets/${item.backgroundAssetId})` } : undefined} /><span className="scene-tab-copy">{item.title}<small className={item.isActive ? 'scene-live' : 'scene-draft'}>{canManage ? t(item.isActive ? 'live' : 'draft') : t('scene')}</small></span></button>{canManage && <button className="scene-menu-trigger" aria-label={`Actions for ${item.title}`} onClick={(event) => setSceneMenu({ x: event.currentTarget.getBoundingClientRect().left, y: event.currentTarget.getBoundingClientRect().bottom, scene: item })}>•••</button>}</div>)}{!scenes.length && <span className="muted">{canManage ? experience.noScenes : experience.waitingForScene}</span>}</div>{canManage && scene && <details className="scene-commands table-disclosure"><summary>{t('sceneSettings')}</summary><div className="scene-actions"><button className="quiet-button" onClick={() => { setSceneTitle(scene.title); setSceneDialog('rename'); }}>{t('renameScene')}</button><button className="quiet-button" onClick={() => void duplicateScene(scene)}>{t('duplicateScene')}</button><button className="quiet-button" onClick={() => setSceneDialog('grid')}>{t('gridSettings')}</button><button className="quiet-button" disabled={scene.isActive || scene.interiorFloor} onClick={() => activateScene(scene)}>{scene.isActive ? t('activeForPlayers') : t('setActive')}</button><button className="quiet-button" onClick={() => void reorderScene(scene, -1)}>←</button><button className="quiet-button" onClick={() => void reorderScene(scene, 1)}>→</button><button className="quiet-button" onClick={() => void archiveScene(scene)}>{t('archive')}</button><button className="quiet-button" onClick={() => void loadArchivedScenes()}>{showArchivedScenes ? t('hideArchived') : t('archived')}</button></div></details>}{canManage && showArchivedScenes && archivedScenes.length > 0 && <div className="archived-scenes">{archivedScenes.map((item) => <span key={item.id}>{item.title}<button className="quiet-button" onClick={() => void restoreScene(item)}>{t('restore')}</button></span>)}</div>}</div>
      {canManage && scene && <AreaTools key={scene.id} ru={language==='ru'} sceneId={scene.id} objects={objects} tokens={tokens} canCreate={connected&&layers.some(l=>l.id===activeLayerId&&!l.locked&&l.kind!=='BACKGROUND')} add={addSceneObject} change={updateSceneObject} remove={deleteSceneObject}/>}
      {canManage && scene && <details className="layer-tools table-disclosure"><summary>{t('layers')} · {objects.length} {t('sceneObjects')}</summary><div className="layer-tools-body"><div className="layer-list">{layers.map((layer) => <div className={`layer-row ${activeLayerId === layer.id ? 'selected' : ''}`} key={layer.id}><button className="layer-select" onClick={() => { setActiveLayerId(layer.id); setSelectedObjectId(''); setSelectedObjectIds([]); }}>{layer.name}<small>{layer.kind}</small></button><label><input type="checkbox" checked={layer.visibleToPlayers} disabled={layer.kind === 'GM'} onChange={(event) => void updateSceneLayer(layer, { visibleToPlayers: event.target.checked })} />{t('visibleForPlayers')}</label><button className="quiet-button" title={t('raiseLayer')} onClick={() => void updateSceneLayer(layer, { sortOrder: layer.sortOrder + 1 })}>↑</button><button className="quiet-button" title={t('lowerLayer')} onClick={() => void updateSceneLayer(layer, { sortOrder: layer.sortOrder - 1 })}>↓</button><button className="quiet-button" onClick={() => void updateSceneLayer(layer, { locked: !layer.locked })}>{t(layer.locked ? 'unlock' : 'lock')}</button>{layer.kind === 'CUSTOM' && <button className="quiet-button" onClick={() => void deleteCustomLayer(layer)}>×</button>}</div>)}<button className="quiet-button add-layer" onClick={() => void addCustomLayer()}>＋ {t('addCustomLayer')}</button></div><div className="layer-object-tools"><div className="draw-style-controls"><label>{t('drawingColor')} <input type="color" value={drawingColor} onChange={(event) => setDrawingColor(event.target.value)} /></label><label>{t('drawingWidth')} <input type="range" min="1" max="16" step="1" value={drawingWidth} onChange={(event) => setDrawingWidth(Number(event.target.value))} /></label></div><div className="object-tool-actions"><button className="button secondary" disabled={!activeLayerId || layers.find((layer) => layer.id === activeLayerId)?.locked || layers.find((layer) => layer.id === activeLayerId)?.kind === 'BACKGROUND'} onClick={() => void addSceneObject('RECTANGLE')}>{t('addRectangle')}</button><button className="button secondary" disabled={!activeLayerId || layers.find((layer) => layer.id === activeLayerId)?.locked || layers.find((layer) => layer.id === activeLayerId)?.kind === 'BACKGROUND'} onClick={() => void addSceneObject('ELLIPSE')}>{t('addEllipse')}</button><button className="button secondary" disabled={!activeLayerId || layers.find((layer) => layer.id === activeLayerId)?.locked || layers.find((layer) => layer.id === activeLayerId)?.kind === 'BACKGROUND'} onClick={() => void addSceneObject('LINE')}>{t('addLine')}</button><button className="button secondary" disabled={!activeLayerId || layers.find((layer) => layer.id === activeLayerId)?.locked || layers.find((layer) => layer.id === activeLayerId)?.kind === 'BACKGROUND'} onClick={addTextObject}>{t('addText')}</button><button className={drawMode ? 'button primary' : 'button secondary'} aria-pressed={drawMode} disabled={!activeLayerId || layers.find((layer) => layer.id === activeLayerId)?.locked || layers.find((layer) => layer.id === activeLayerId)?.kind === 'BACKGROUND'} onClick={() => { setDrawMode((enabled) => !enabled); setRulerActive(false); setSelectionMode(false); setPointerActive(false); }}>{t(drawMode ? 'finishDrawing' : 'drawFreehand')}</button></div><div className="object-clipboard-actions"><button className="quiet-button" disabled={selectedObjectIds.length === 0} onClick={() => { const selected = objects.filter((object) => selectedObjectIds.includes(object.id)); if (selected.length) setObjectClipboard(selected); }}>{t('copyObject')}</button><button className="quiet-button" disabled={objectClipboard.length === 0 || !activeLayerId || layers.find((layer) => layer.id === activeLayerId)?.locked || layers.find((layer) => layer.id === activeLayerId)?.kind === 'BACKGROUND'} onClick={() => void pasteSceneObject()}>{t('pasteObject')}</button></div><div className="scene-object-list">{objects.filter((object) => object.layerId === activeLayerId).map((object) => <div className={`scene-object-row ${selectedObjectIds.includes(object.id) ? 'selected' : ''}`} key={object.id} data-object-id={object.id}><button className="quiet-button object-select" aria-label={t('multiSelectObjects')} aria-pressed={selectedObjectIds.includes(object.id)} onClick={(event) => { const multi = event.shiftKey || event.ctrlKey || event.metaKey; setSelectedObjectId(object.id); setSelectedObjectIds((current) => { if (!multi) return [object.id]; if (current.includes(object.id)) return current.filter((id) => id !== object.id); return [...current, object.id].slice(-50); }); }}>{t(object.kind.toLowerCase())}</button>{object.kind === 'TEXT' && <button className="quiet-button" title={t('editText')} onClick={() => editTextObject(object)}>✎</button>}<button className="quiet-button" title={t(object.visible ? 'hideObject' : 'showObject')} onClick={() => void updateSceneObject(object, { visible: !object.visible })}>{object.visible ? '◉' : '◎'}</button><button className="quiet-button" title={t('rotateObject')} onClick={() => void updateSceneObject(object, { rotation: (object.rotation + 15) % 360 })}>↻</button><input aria-label={t('objectColor')} type="color" value={object.color ?? '#c8794a'} onChange={(event) => void updateSceneObject(object, { color: event.target.value })} /><input aria-label={t('objectOpacity')} type="range" min="0" max="1" step="0.05" value={object.opacity} onChange={(event) => void updateSceneObject(object, { opacity: Number(event.target.value) })} /><button className="quiet-button" title={t('raiseObject')} onClick={() => void updateSceneObject(object, { zIndex: object.zIndex + 1 })}>↑</button><button className="quiet-button" title={t('lowerObject')} onClick={() => void updateSceneObject(object, { zIndex: object.zIndex - 1 })}>↓</button><select aria-label={t('moveToLayer')} value={object.layerId} onChange={(event) => void updateSceneObject(object, { layerId: event.target.value })}>{layers.map((layer) => <option key={layer.id} value={layer.id} disabled={layer.locked}>{layer.name}</option>)}</select><button className="quiet-button" title={t('duplicateObject')} onClick={() => void duplicateSceneObject(object)}>⧉</button><button className="quiet-button" onClick={() => void updateSceneObject(object, { locked: !object.locked })}>{t(object.locked ? 'unlock' : 'lock')}</button><button className="quiet-button" onClick={() => void deleteSceneObject(object)}>{t('deleteObject')}</button></div>)}{objects.every((object) => object.layerId !== activeLayerId) && <span className="muted">{t('noObjects')}</span>}</div></div></div></details>}
      </div>

      {canManage&&quickNpc&&scene&&<QuickNpc ru={language==='ru'} assets={assets} close={()=>setQuickNpc(false)}
        choose={(draft,file)=>{setQuickNpc(false);setNpcPlacement({sceneId:scene.id,draft,file});}}/>}
      {npcPlacement?.sceneId===scene?.id&&npcPlacement&&<div className="npc-placement-bar" role="status">
        {language==='ru'?'Щёлкните на карте, чтобы поставить NPC':'Click the map to place the NPC'}
        {error&&npcPlacement.point&&<button type="button" onClick={()=>void placeQuickNpc(npcPlacement.point!)}>{language==='ru'?'Повторить':'Retry placement'}</button>}
        <button type="button" onClick={()=>{if(!npcSending.current)setNpcPlacement(null);}}>{language==='ru'?'Отмена':'Cancel placement'}</button>
      </div>}
      <div className={`table-content ${rightRailCollapsed ? 'rail-collapsed' : ''} ${liveLibraryOpen && canManage && !simpleTable ? 'with-library' : ''} ${simpleTable && !simpleRail ? 'first-table-no-rail' : ''}`} style={{ '--rail-width': `${rightRailWidth}px`, '--library-width': `${liveLibraryWidth}px` } as React.CSSProperties}>
        {simpleTable && canManage && <nav className="first-table-tools" aria-label={ru ? 'Инструменты стола' : 'Tabletop tools'}>
          {canManage && <>
            <button className="button secondary" onClick={() => { setGeometryMode(null); setDrawMode(false); setRulerActive(false); setPointerActive(false); setSelectionMode(false); }}>{ru ? 'Выбор и перемещение' : 'Select and move'}</button>
            {scene && <button className="button primary first-add-map" onClick={openImageDialog}><InstrumentIcon name="map" />{ru ? 'Добавить изображение' : 'Add image'}</button>}
            {scene && <button className="button secondary" aria-pressed={liveLibraryOpen}
              onClick={() => workspace.update(value => ({ liveLibraryOpen: !value.liveLibraryOpen }))}>
              {ru ? 'Материалы' : 'Live Library'}
            </button>}
            <details>
              <summary>{ru ? 'Токены' : 'Tokens'}</summary>
              <div className="first-table-popover">
                <button className="quiet-button" disabled={!scene || !connected} onClick={() => void addToken()}>{t('addToken')}</button>
                <button className="quiet-button" disabled={!scene || !connected} onClick={event => {
                  event.currentTarget.closest('details')?.removeAttribute('open');
                  setQuickNpc(true); void fetchLiveAssets();
                }}>{ru ? 'Быстрый NPC' : 'Quick NPC'}</button>
                <button className="quiet-button" disabled={!scene} onClick={() => void openTokenTrash()}>{t('tokenTrash')}</button>
                <button className="quiet-button" disabled={!scene} onClick={() => focusWorkspaceTab('objects')}>{t('tokenProperties')}</button>
              </div>
            </details>
            <details>
              <summary>{ru ? 'Поле' : 'Board tools'}</summary>
              <div className="first-table-popover">
                <button className="quiet-button" disabled={!scene || !connected} aria-pressed={drawMode} onClick={() => {
                  setGeometryMode(null); setDrawMode(value => !value); setSelectionMode(false); setRulerActive(false); setPointerActive(false);
                  const drawingLayer = layers.find(layer => layer.kind === 'OBJECTS' && !layer.locked && layer.visibleToPlayers);
                  if (drawingLayer) setActiveLayerId(drawingLayer.id);
                }}>{t(drawMode ? 'finishDrawing' : 'drawFreehand')}</button>
                <button className="quiet-button" disabled={!scene || !connected} onClick={() => geometry.mode === 'select' ? setGeometryMode(null) : openGeometry()}>{ru ? 'Препятствия' : 'Obstacles'}</button>
                <button className="quiet-button" disabled={!scene || !connected} onClick={() => {
                  if (geometry.mode === 'LIGHT') setGeometryMode(null);
                  else { openGeometry(); setGeometryMode('LIGHT'); }
                }}>{ru ? 'Свет' : 'Lighting'}</button>
                {timeControls}
                <button className="quiet-button" disabled={!geometry.editable || geometry.lightingChanged}
                  aria-pressed={geometry.visibilityPolicy?.enabled ?? false} onClick={changeFog}>{ru ? 'Туман войны' : 'Fog of war'}</button>
                {geometry.visibilityPolicy?.enabled && <button className="quiet-button" onClick={openSightSetup}>{ru ? 'Назначить источник зрения' : 'Assign a sight source'}</button>}
              </div>
            </details>
            <details className="first-table-scenes">
              <summary>{ru ? 'Сцены' : 'Scenes'}</summary>
              <div className="first-table-popover">
                <button className="quiet-button" onClick={openSceneCreator}>{t('addScene')}</button>
                <button className="quiet-button" onClick={() => void loadArchivedScenes()}>{t(showArchivedScenes ? 'hideArchived' : 'archived')}</button>
                {scenes.map(item => <article key={item.id}>
                  <span className="scene-thumbnail" style={item.backgroundAssetId ? {backgroundImage: 'url(/api/assets/' + item.backgroundAssetId + '?variant=thumbnail)'} : undefined} />
                  <div><strong>{item.title}</strong>
                    <small>{item.isActive ? (ru ? 'Назначена игрокам' : 'Assigned to players') : (ru ? 'Только ведущим' : 'GM only')}</small>
                    <button className="quiet-button" aria-pressed={scene?.id === item.id} onClick={event => {
                      event.currentTarget.closest('details')?.removeAttribute('open');
                      void openScene(item);
                    }}>{ru ? 'Открыть' : 'Open'} · {item.title}</button>
                    <details>
                      <summary>{ru ? 'Действия' : 'Actions'}</summary>
                      <button className="quiet-button" onClick={async event => {
                        event.currentTarget.closest('.first-table-scenes')?.removeAttribute('open');
                        await openScene(item);
                        setSceneTitle(item.title);
                        setSceneDialog('rename');
                      }}>{t('renameScene')}</button>
                      <button className="quiet-button" onClick={() => void duplicateScene(item)}>{t('duplicateScene')}</button>
                      <button className="quiet-button" onClick={() => archiveScene(item)}>{t('archive')}</button>
                    </details>
                  </div>
                </article>)}
                {showArchivedScenes && archivedScenes.map(item => <p key={item.id}>{item.title} <button className="quiet-button" onClick={() => void restoreScene(item)}>{t('restore')}</button></p>)}
              </div>
            </details>
            <button className="quiet-button" onClick={() => void invite()}>{t('invite')}</button>
            <button className="quiet-button" onClick={() => void openAssetLibrary()}>{ru ? 'Мои файлы' : 'Media files'}</button>
            {illustration?.sceneId === scene?.id && illustration && <button className="button secondary" disabled={!connected} onClick={() => void showIllustration()}>
              {ru ? 'Показать иллюстрацию' : 'Show illustration'}
            </button>}
          </>}
          {canManage && <button className="quiet-button" onClick={() => openCharacters()}>{ru ? 'Персонажи' : 'Characters'}</button>}
          {playControls}
          {canManage && <button className="quiet-button" aria-pressed={simpleRail && tab === 'initiative'} onClick={() => toggleSimpleRail('initiative')}>{ru ? 'Инициатива' : 'Initiative'}</button>}
        </nav>}
        {canManage && (liveLibraryOpen || libraryMountedScope === currentCharacterStudioScope) && <aside hidden={!liveLibraryOpen} className="recovery-library" aria-label={language==='ru'?'Библиотека игровой сессии':'Live session library'}>
          {simpleTable && <button className="quiet-button" onClick={() => workspace.update({ liveLibraryOpen: false })}>
            {ru ? 'Закрыть материалы' : 'Close library'}
          </button>}
          <label hidden={simpleTable} className="rail-width-control">{language==='ru'?'Ширина библиотеки':'Library width'}
            <input type="range" min={205} max={360} value={liveLibraryWidth} onChange={e=>workspace.update({ liveLibraryWidth: e.currentTarget.valueAsNumber })}/>
          </label>
          <LiveLibrary campaignId={campaign.campaign.id} {...(scene&&{sceneId:scene.id})} language={language} socket={socket}
            viewerId={user.id} active={liveLibraryOpen} onQuickNpc={()=>{setQuickNpc(true);void fetchLiveAssets();}}
            assets={assets} folders={assetFolders} tokens={tokens} onAsset={useLiveAsset}
            onManageAssets={()=>void openAssetLibrary()} onMapCreated={id=>void showLibraryMap(id)}
            onPlaced={()=>{if(scene)void reloadSceneContent(scene.id,true);}}/>
        </aside>}
        <section className="table-main">
          {!simpleTable && layout !== 'classic' && canManage && scene && <div className="r21-field-tools" role="group" aria-label={language === 'ru' ? 'Действия на карте' : 'Map actions'}>
            <button type="button" className="quiet-button" onClick={() => {setQuickNpc(true);void fetchLiveAssets();}}>
              <InstrumentIcon name="token" /> {language === 'ru' ? 'Создать NPC' : 'Create NPC'}
            </button>
            <button type="button" className="quiet-button" onClick={() => {
              if (geometry.mode !== 'LIGHT') { openGeometry(); setGeometryMode('LIGHT'); }
              else setGeometryMode(null);
            }} disabled={!connected} aria-pressed={geometry.mode === 'LIGHT'}>
              <InstrumentIcon name="lamp" /> {language === 'ru' ? 'Настроить свет' : 'Edit lighting'}
            </button>
            <button type="button" className="quiet-button" disabled={!connected || Boolean(pendingRoll)} onClick={() => rollDice()}
              aria-label={language === 'ru' ? 'Быстрый бросок d20' : 'Quick d20 roll'}><InstrumentIcon name="dice" /> d20</button>
            {!geometry.mode && geometry.error && <small role="alert">{t(`geometryError_${geometry.error}`, { defaultValue: geometry.error })}</small>}
            {!geometry.mode && geometry.retry && <button type="button" className="quiet-button" onClick={geometry.retry}>{t('geometryRetry')}</button>}
            {!geometry.mode && geometry.error && !geometry.retry && !geometry.editable && <button type="button" className="quiet-button"
              onClick={geometry.retrySnapshot}>{t('geometryReload')}</button>}
            {geometry.visibilityPolicy?.enabled && geometry.visibilityPolicy.backgroundMapPublic && <small>
              {language === 'ru' ? 'Фон доступен игрокам' : 'Background visible to players'}
            </small>}
          </div>}
      {!canManage && scene && (canDraw || objects.some((object) => object.kind === 'FREEHAND' && object.ownedByMe)) && <details className="player-drawing-disclosure table-disclosure"><summary>{t('drawFreehand')}</summary><div className="player-drawing-tools">{canDraw && <><label>{t('drawingColor')} <input aria-label={t('drawingColor')} type="color" value={drawingColor} onChange={(event) => setDrawingColor(event.target.value)} /></label><label>{t('drawingWidth')} <input aria-label={t('drawingWidth')} type="range" min="1" max="16" value={drawingWidth} onChange={(event) => setDrawingWidth(Number(event.target.value))} /></label><button className={drawMode ? 'button primary' : 'button secondary'} aria-pressed={drawMode} disabled={!drawingLayer || drawingLayer.kind !== 'OBJECTS' || drawingLayer.locked || !drawingLayer.visibleToPlayers} onClick={() => { setDrawMode((enabled) => !enabled); setRulerActive(false); setPointerActive(false); }}>{t(drawMode ? 'finishDrawing' : 'drawFreehand')}</button></>}{objects.filter((object) => object.kind === 'FREEHAND' && object.ownedByMe).map((object) => <button className="quiet-button" key={object.id} onClick={() => void deleteSceneObject(object)}>{t('deleteMyDrawing')}</button>)}<button className="quiet-button" disabled={!objects.some((object) => object.kind === 'FREEHAND' && object.ownedByMe)} onClick={() => void clearMyDrawings()}>{t('clearMyDrawings')}</button></div></details>}
           {canManage && scene && <GeometryEditor editor={geometry} sceneId={scene.id} onOpen={openGeometry} onEditMap={projectId => {
             if (!leaveWorkspace(language === 'ru')) return;
             const returnUrl = new URL(location.href);
             returnUrl.hash = 'campaigns/' + campaign.campaign.id + '/table';
             history.replaceState(null, '', returnUrl);
             location.hash = 'maps/' + projectId;
           }} onResetFog={() => {
            setConfirmText(t('fogResetConfirm'));
            setConfirmAction(() => () => { setConfirmAction(null); geometry.resetFog(); });
          }} lighting={<SceneLightingEditor editor={geometry} width={scene.width} height={scene.height} tokens={tokens}
              placement={placement} areaTools={areaTools} onPlace={kind => setLightPlacement(kind ? { sceneId: scene.id, kind } : null)} />} />}
          {!canManage && scene?.isActive && <PlayerDoorActions campaignId={campaign.campaign.id} viewerId={user.id} key={[user.id, campaign.campaign.id, scene.id].join(':')}
            sceneId={scene.id} socket={socket} connected={connected && (spatialDemo || Boolean(scene.fogEnabled))} spatial={spatialDemo} tokens={tokens} />}
          {scene && (scene.stairsEnabled || objects.some(item => item.mapAppearance?.roof)) && <div className="building-table-tools">
          {scene.stairsEnabled && <StairActions key={scene.id} sceneId={scene.id} tokens={tokens} viewerId={user.id}
            gm={canManage} connected={connected} ru={language === 'ru'} report={setError}
            onTraverse={(sceneId, tokenId) => {
              setFloorFocus({ sceneId, tokenId }); setBuildingView('auto');
              if (canManage) setSelectedTokenIds([tokenId]);
              return followFloor(sceneId).catch(error => setError(error.message));
            }} />}
          {scene && objects.some(item => item.mapAppearance?.roof) && <label className="building-view-mode">
            {language === 'ru' ? 'Показ здания' : 'Building view'} <select value={buildingView} onChange={event => setBuildingView(event.target.value as typeof buildingView)}>
              <option value="auto">{language === 'ru' ? 'Автоматически' : 'Automatic cutaway'}</option>
              <option value="interior">{language === 'ru' ? 'Активный этаж' : 'Active floor'}</option>
              <option value="whole">{language === 'ru' ? 'Целиком' : 'Whole building'}</option>
              <option value="roof-off">{language === 'ru' ? 'Скрыть крышу' : 'Hide roof'}</option>
            </select>
          </label>}
          </div>}
          {scene ? (
            <Suspense fallback={<div className="canvas-loading" role="status">{t('loading')}</div>}>
                <TableCanvas walkId={walkId} setWalkId={setWalkId} walkError={walkError} walkFeet={walkFeet} spatialCampaignId={campaign.campaign.id} combatAim={combatAim} stealthZones={connected&&stealthZones?.id===actor?.id?stealthZones?.zones:undefined} aimAt={aimAt} studioControls={studioBindings(scene)}
                  village={scene.title.startsWith('Ольховый брод · 3D · ') && scene.gridSize===32 && scene.width===1920 && scene.height===1920} changeLook={(token,marker)=>{if(canManage) void updateToken(token,{marker});}} spatialSocket={spatialDemo ? socket : undefined} rememberView cameraTools={layout !== 'classic'} buildingView={buildingView} focusFloorToken={focusFloorToken}
                  cameraTokenId={focusFloorToken ?? (canManage ? tokens.find(token => selectedTokenIds.includes(token.id)) : compactHero)?.id}
                  lockedLayerIds={new Set(layers.filter(l=>l.locked).map(l=>l.id))} selectedObjectIds={selectedObjectIds} onSelectObjects={ids=>{setSelectedObjectIds(ids);setSelectedObjectId(ids.at(-1)??'');}}
                onObjectCommand={commandForObject}
                onDropLiveMaterial={(data,x,y)=>window.dispatchEvent(new CustomEvent('everdoor-live-library-drop',{detail:{campaignId:campaign.campaign.id,sceneId:scene.id,data,x,y}}))}
                 lighting={lightingCanvas} {...(npcPlacement?.sceneId===scene.id&&geometry.mode!=='LIGHT'&&{onPlaceAt:(point:{x:number;y:number})=>void placeQuickNpc(point)})} onObjectMenu={objectId=>setExchange({scope:exchangeScope,objectId})} {...(canManage&&{saveCamera:(x:number,y:number,zoom:number)=>void patchScene({cameraX:x,cameraY:y,cameraZoom:zoom}).catch(e=>setError(e.message)),saveCameraLabel:language==='ru'?'Сохранить вид сцены':'Save scene view'})} tokenControls={(token,pickBoardTarget)=><>{canManage&&<>
                  <button type="button" onClick={()=>inspectPlacedToken(token)}>{language==='ru'?'Свойства токена':'Token properties'}</button>
                  {!token.locked&&<button type="button" onClick={()=>void deletePlacementTokens([token])}>{language==='ru'?'Удалить токен со сцены':'Remove token from scene'}</button>}
                </>}{canManage&&scene.isActive&&!token.hidden&&<button onClick={()=>void patchScene({focusCamera:true,cameraX:Math.round(token.x*scene.gridSize),cameraY:Math.round(token.y*scene.gridSize),cameraZoom:scene.cameraZoom||1}).catch(e=>setError(e.message))}>{language==='ru'?'Центрировать камеры группы':'Center party cameras'}</button>}{canManage&&scenes.length>1&&<label>{language==='ru'?'Перенести токен в сцену':'Transfer token to scene'} <select value="" onChange={e=>{const dest=scenes.find(s=>s.id===e.target.value);if(dest)void transferToken(token,dest);}}>
                  <option value="">—</option>{scenes.filter(s=>s.id!==scene.id).map(s=><option key={s.id} value={s.id}>{s.title}</option>)}</select></label>}{canManage&&<TokenAppearance key={token.id} token={token} ru={language==='ru'} scope={user.id+':'+campaign.campaign.id} save={updateToken}/>}
                {(canManage||token.ownerUserId===user.id)&&<Suspense fallback={null}><TokenCharacterActions key={token.id} initialToken={token.id} onTrade={characterId=>setExchange({scope:exchangeScope,characterId})} campaignId={campaign.campaign.id} tokens={[token]} socket={socket} connected={connected} canManage={canManage} onOpenSheet={openTokenSheet} viewerId={user.id} boardTokens={tokens} pickBoardTarget={pickBoardTarget}/></Suspense>}</>} projection={scene.projection} viewAsUserId={user.id} geometry={geometry.canvas} interactionScope={[user.id, campaign.campaign.id, role, scene.id].join(':')} connected={connected} tokens={tokens} objects={objects} canManage={canManage} selectedTokenIds={selectedTokenIds} onMoveGroup={moveTokenGroup} activeLayerId={activeLayerId} layerSortOrder={layerSortOrder} canEditObject={canEditObject} onEditObject={(id, patch) => { const object = objects.find((item) => item.id === id); if (object) void updateSceneObject(object, patch); }} gridSize={scene.gridSize} gridColor={scene.gridColor} gridOpacity={scene.gridOpacity} gridOffsetX={scene.gridOffsetX} gridOffsetY={scene.gridOffsetY} gridEnabled={scene.gridEnabled} snapToGrid={scene.snapToGrid} backgroundUrl={backgroundUrl} onBackgroundStatus={(url, state) => setBackgroundResult({ url, state })} sceneId={scene.id} sceneWidth={scene.width} sceneHeight={scene.height} cameraX={scene.cameraX} cameraY={scene.cameraY} cameraZoom={scene.cameraZoom} unitsPerCell={scene.unitsPerCell} unitLabel={scene.unitLabel} onMove={moveToken} fitLabel={t('fitScene')} rulerActive={rulerActive} rulerLabel={t(rulerActive ? 'finishRuler' : 'measureDistance')} selectionMode={canManage && selectionMode} selectionLabel={t(selectionMode ? 'finishSelection' : 'selectArea')} onSelectTokens={setSelectedTokenIds} pointerActive={pointerActive} pointerLabel={t(pointerActive ? 'stopPointer' : 'sharePointer')} onSharePointer={(x, y) => { if (scene) socket.emit('scene:pointer', { campaignId: scene.campaignId, sceneId: scene.id, x, y }); }} calibrationActive={calibrationActive} gridPreviewSize={gridPreviewSize} gridPreviewOffsetX={gridPreviewOffsetX} gridPreviewOffsetY={gridPreviewOffsetY} onCalibrationComplete={finishGridCalibration} onRendererError={() => { if (backgroundUrl) setBackgroundResult({ url: backgroundUrl, state: 'error' }); else setError(t('rendererFailed')); }} drawMode={canDraw && drawMode && drawingLayer?.kind === 'OBJECTS' && !drawingLayer.locked && drawingLayer.visibleToPlayers} onCreateDrawing={(points) => void addFreehandDrawing(points)} canEdit={(token) => canManage || token.ownerUserId === user.id} onDropTokenAsset={dropTokenAsset} />
            </Suspense>
          ) : (
            <div className="empty-table">
              <h2>{simpleTable ? sceneLoad === 'loading' ? (ru ? 'Проверяем назначенную сцену…' : 'Checking for the assigned scene…')
                : sceneLoad === 'error' ? (ru ? 'Не удалось получить сцену' : 'Could not load the scene')
                  : canManage ? (ru ? 'Начните с карты' : 'Start with a map')
                    : (ru ? 'Ведущий пока не открыл игровую карту' : 'The GM has not opened a game map yet') : t('guide')}</h2>
              <p>{simpleTable && canManage ? (ru ? 'Добавьте изображение карты или создайте пустую сцену.' : 'Add a map image or create an empty scene.')
                : canManage ? t('guideText') : experience.waitingForScene}</p>
              {simpleTable && canManage && sceneLoad !== 'loading' && <button className="button primary" onClick={openImageDialog}>{ru ? 'Добавить изображение' : 'Add image'}</button>}
              {canManage && <button className="button secondary" onClick={openSceneCreator}>{t('addScene')}</button>}
              {simpleTable && sceneLoad === 'error' && <button className="button secondary" onClick={retryScene}>{ru ? 'Повторить загрузку' : 'Retry loading'}</button>}
            </div>
          )}
          {!simpleTable && fogSceneId && connected && (displayState === 'loading' || displayState === 'error') &&
            <div className="first-board-notice" role="status">
              {displayLabel(displayState)}
              {displayState === 'error' && <button className="quiet-button" style={{ pointerEvents: 'auto' }} onClick={fog.retry}>
                {ru ? 'Повторить загрузку' : 'Retry loading'}
              </button>}
            </div>}
          {simpleTable && !spatialDemo && !canManage && scene && (displayState === 'no-sight' || displayState === 'no-map') && <div className="first-board-notice" role="status">
            {displayState === 'no-map' ? (ru ? 'Ведущий открыл сцену без изображения.' : 'The GM opened a scene without a map image.')
              : compactHero ? (ru ? 'Туман скрывает всё за пределами обзора токена. Попробуйте приблизиться к свету.' : 'Fog hides the map outside your token’s sight. Try moving closer to a light.')
                : (ru ? 'Туман закрывает карту. Попросите ведущего назначить вам токен с обзором.' : 'Fog conceals the map. Ask the GM to assign you a token with sight.')}
          </div>}
          {scene && connected && <TurnStrip view={initiative} tokens={tokens} ru={ru} manager={canManage}
            pending={initiativePending} ownTurn={ownTurn} next={()=>{
              if(canManage)void advanceInitiative();
              else if(ownTurn&&activeEntry&&initiative.tracker)void submitInitiative('end-turn',{entryId:activeEntry.id,expectedVersion:initiative.tracker.version});
            }}
            select={id=>{
              if(aimAt){aimAt(id);return}
              const token=tokens.find(t=>t.id===id&&t.sceneId===scene.id);
              if(!token)return;
              if(canManage||token.ownerUserId===user.id)setSelectedTokenIds([id]);
              window.dispatchEvent(new CustomEvent('nri-focus-camera',{detail:{
                id:scene.id,cameraX:token.x*scene.gridSize,cameraY:token.y*scene.gridSize,cameraZoom:scene.cameraZoom||1
              }}));
            }}/>}
          {scene && actor && connected && actor.sceneId===scene.id && <Suspense fallback={null}>
            <TokenCharacterActions key={scene.id+actor.id+role} initialToken={actor.id} campaignId={campaign.campaign.id}
              tokens={[actor]} socket={socket} connected={connected} canManage={canManage} viewerId={user.id}
              boardTokens={tokens} onOpenSheet={openTokenSheet} hud={{
                ...(walkId!==null && { walk:{
                  active:walkId===actor.id,
                  budget:setWalkFeet,
                  locked:actor.locked,
                  toggle:()=>{
                    const cancel=walkId===actor.id;
                    setWalkError('');
                    setSelectedObjectIds([]);
                    setSelectedTokenIds(cancel?[]:[actor.id]);
                    setWalkId(cancel?'':actor.id);
                  },
                }}),
                spatial:spatialDemo,showZones:setStealthZones,turnVersion:initiative.tracker?.active&&initiative.entries.some(e=>e.tokenId===actor.id)?initiative.tracker.version:0,
                preview:setCombatAim,aim:armHotbar,rollPending:Boolean(pendingRoll),dice:()=>{rollDice();window.dispatchEvent(new Event('everdoor:show-roll'))},
                sheet:()=>{openCharacters();setPortraitToken(actor.id)},
                inventory:()=>{openCharacters('characters','inventory');setPortraitToken(actor.id)}
              }}/>
          </Suspense>}
          {!simpleTable && !canManage && scene && <PlayerActionDock onSheet={() => openCharacters()} onInspect={focusWorkspaceTab} />}
          {!canManage && (simpleTable ? Boolean(compactHero) : layout === 'compact') && scene && <PlayerHeroCard hero={compactHero} ru={language === 'ru'}
            collapsed={workspace.heroCollapsed} disabled={!connected || Boolean(pendingRoll)}
            onToggle={() => workspace.update(value => ({ heroCollapsed: !value.heroCollapsed }))}
            onRoll={() => { if (rightRailCollapsed) focusWorkspaceTab('roll'); rollDice(); }}
            onSheet={() => { openCharacters(); setPortraitToken(compactHero?.id ?? null); }}
            onInventory={() => { openCharacters('characters', 'inventory'); setPortraitToken(compactHero?.id ?? null); }}/>}
          <div className="canvas-toolbar" hidden={simpleTable && !calibrationActive}>
            <span key={scene?.id}>{scene?.title ?? t('mapLabel')}</span>
            {calibrationActive || layout === 'classic' ? <span className="zoom-hint">{t(calibrationActive ? 'calibrationPrompt' : 'canvasHelp')}</span>
              : <details className="r21-board-help"><summary>{language === 'ru' ? 'Управление картой' : 'Map controls'}</summary><p>{t('canvasHelp')}</p></details>}
            {calibrationActive && <button className="quiet-button calibration-cancel" onClick={() => setCalibrationActive(false)}>{t('cancel')}</button>}
          </div>
        </section><aside ref={rightRail} hidden={simpleTable && !simpleRail} className={`right-rail ${rightRailCollapsed ? 'collapsed' : ''}`}><div className="rail-header"><span className="online-dot" /><span className="rail-title">{canManage ? experience.gmScreen : experience.playerTable}</span>{!rightRailCollapsed && <span className="role-badge">{role}</span>}<button className="quiet-button rail-toggle" aria-label={t(rightRailCollapsed ? 'expandPanel' : 'collapsePanel')} title={t(rightRailCollapsed ? 'expandPanel' : 'collapsePanel')} onClick={() => workspace.update(value => ({ rightRailCollapsed: !value.rightRailCollapsed }))}>{rightRailCollapsed ? '‹' : '›'}</button>
          {layout !== 'classic' && !rightRailCollapsed && <button type="button" className="quiet-button r2-pin-panel"
            aria-label={language === 'ru' ? 'Закрепить панель' : 'Pin panel'} aria-pressed={workspace.panelPinned}
            onClick={() => workspace.update(value => ({ panelPinned: !value.panelPinned }))}>◆</button>}
          </div><div className="r2-rail-content" hidden={rightRailCollapsed}>
          {!simpleTable && layout !== 'classic' && <WorkspaceTabs value={tab} manage={canManage} ru={language === 'ru'} onChange={focusWorkspaceTab} />}
          <label className="rail-width-control">{t('panelWidth')}<input type="range" min="220" max="480" step="10" value={rightRailWidth} onChange={(event) => workspace.update({ rightRailWidth: Number(event.target.value) })} /></label>{canManage && <section className="rail-section token-owners"><div className="section-title">♙ {t('tokenProperties')}</div><div className="token-group-tools"><span>{t('selectedTokens', { count: selectedTokenIds.length })}</span><button className="quiet-button" onClick={() => setSelectedTokenIds(tokens.slice(0, 50).map((token) => token.id))}>{t('selectAllTokens')}</button><button className="quiet-button" onClick={() => setSelectedTokenIds([])}>{t('clearTokenSelection')}</button><button className="quiet-button" disabled={selectedTokenIds.length === 0} onClick={() => { const selected = tokens.filter((item) => selectedTokenIds.includes(item.id)); if (selected.length) { setTokenClipboard(selected); setObjectClipboard([]); } }}>{t('copyToken')}</button><button className="quiet-button" disabled={tokenClipboard.length === 0} onClick={() => void pasteToken()}>{t('pasteToken')}</button><button className="quiet-button" disabled={selectedTokenIds.length < 2} onClick={() => void updateTokenGroup({ locked: true })}>{t('groupLock')}</button><button className="quiet-button" disabled={selectedTokenIds.length < 2} onClick={() => void updateTokenGroup({ locked: false })}>{t('groupUnlock')}</button><button className="quiet-button" disabled={selectedTokenIds.length < 2} onClick={() => void updateTokenGroup({ hidden: true })}>{t('groupHide')}</button><button className="quiet-button" disabled={selectedTokenIds.length < 2} onClick={() => void updateTokenGroup({ hidden: false })}>{t('groupShow')}</button></div>{tokens.map((token) => <TokenPropertyDetails key={`${token.id}-${token.version}`} tokenId={token.id} editing={editingTokenId===token.id} summary={<summary><input type="checkbox" checked={selectedTokenIds.includes(token.id)} aria-label={t('selectToken', { name: token.name })} onClick={(event) => event.stopPropagation()} onChange={(event) => setSelectedTokenIds((ids) => event.target.checked ? ids.length >= 50 ? ids : [...ids, token.id] : ids.filter((id) => id !== token.id))} /><span>{token.name}</span></summary>}>{() => <><label>{t('tokenName')}<input defaultValue={token.name} maxLength={48} onBlur={(event) => { if (event.target.value.trim() && event.target.value !== token.name) void updateToken(token, { name: event.target.value }); }} /></label><label>{t('tokenColor')}<input type="color" defaultValue={token.color} onBlur={(event) => { if (event.target.value !== token.color) void updateToken(token, { color: event.target.value }); }} /></label><label>{t('tokenImage')}<select value={token.imageAssetId ?? ''} onChange={(event) => void updateToken(token, { imageAssetId: event.target.value || null })}><option value="">{t('noTokenImage')}</option>{assets.filter((asset) => asset.category === 'TOKEN').map((asset) => <option key={asset.id} value={asset.id}>{asset.name}</option>)}</select></label><label>{t('tokenBorder')}<input type="color" defaultValue={token.borderColor} onBlur={(event) => { if (event.target.value !== token.borderColor) void updateToken(token, { borderColor: event.target.value }); }} /></label><div className="token-size-fields"><label>{t('tokenWidth')}<input type="number" min="0.25" max="100" step="0.25" defaultValue={token.width} onBlur={(event) => { const value = Number(event.target.value); if (Number.isFinite(value) && value !== token.width) void updateToken(token, { width: value }); }} /></label><label>{t('tokenHeight')}<input type="number" min="0.25" max="100" step="0.25" defaultValue={token.height} onBlur={(event) => { const value = Number(event.target.value); if (Number.isFinite(value) && value !== token.height) void updateToken(token, { height: value }); }} /></label></div><label>{t('tokenRotation')}<input type="number" min="-360000" max="360000" step="15" defaultValue={token.rotation} onBlur={(event) => { const value = Number(event.target.value); if (Number.isFinite(value) && value !== token.rotation) void updateToken(token, { rotation: value }); }} /></label><label>{t('tokenOpacity')}<input type="range" min="0" max="1" step="0.05" defaultValue={token.opacity} onBlur={(event) => { const value = Number(event.target.value); if (value !== token.opacity) void updateToken(token, { opacity: value }); }} /></label><label>{t('visionRadius')}<input type='number' min='0' max='64' step='1' defaultValue={token.visionRadius ?? 0} onBlur={(event) => { const value = Number(event.target.value); if (Number.isFinite(value) && value !== (token.visionRadius ?? 0)) void updateToken(token, { visionRadius: value }); }} /></label><label>{t('tokenOrder')}<input type="number" min="-100000" max="100000" defaultValue={token.zIndex} onBlur={(event) => { const value = Number(event.target.value); if (Number.isInteger(value) && value !== token.zIndex) void updateToken(token, { zIndex: value }); }} /></label><label><input type="checkbox" checked={token.showName} onChange={(event) => void updateToken(token, { showName: event.target.checked })} />{t('showTokenName')}</label><label><input type="checkbox" checked={token.locked} onChange={(event) => void updateToken(token, { locked: event.target.checked })} />{t(token.locked ? 'unlock' : 'lock')}</label><label><input type="checkbox" checked={Boolean(token.hidden)} onChange={(event) => void updateToken(token, { hidden: event.target.checked })} />{t('hideToken')}</label><label>{t('tokenOwner')}<select aria-label={`${t('tokenOwner')} ${token.name}`} value={token.ownerUserId ?? ''} onChange={(event) => void assignToken(token, event.target.value)}><option value="">GM controlled</option>{members.filter((member) => member.role === 'PLAYER').map((member) => <option value={member.userId} key={member.userId}>{member.displayName}</option>)}</select></label><button className="quiet-button token-delete-button" onClick={() => requestDeleteToken(token)}>{t('deleteToken')}</button><label>{t('gmNote')}<textarea maxLength={4000} defaultValue={token.gmNote ?? ''} onBlur={(event) => { if (event.target.value !== token.gmNote) void updateToken(token, { gmNote: event.target.value }); }} /></label><label>{t('ownerNote')}<textarea maxLength={4000} defaultValue={token.ownerNote ?? ''} onBlur={(event) => { if (event.target.value !== token.ownerNote) void updateToken(token, { ownerNote: event.target.value }); }} /></label>{token.resources.map((resource, index) => resource && <fieldset className="token-resource-editor" key={index}><legend>{t('resource')} {index + 1}</legend><label>{t('resourceName')}<input defaultValue={resource?.label ?? `${t('resource')} ${index + 1}`} maxLength={24} onBlur={(event) => { if (event.target.value.trim() && event.target.value !== resource?.label) void updateTokenResource(token, index as 0 | 1, { label: event.target.value }); }} /></label><div className="token-size-fields"><label>{t('currentValue')}<input type="number" min="0" max="9999" step="1" defaultValue={resource?.current ?? 0} onBlur={(event) => { const value = Number(event.target.value); if (Number.isInteger(value) && value !== resource?.current) void updateTokenResource(token, index as 0 | 1, { current: value }); }} /></label><label>{t('maximumValue')}<input type="number" min="0" max="9999" step="1" defaultValue={resource?.maximum ?? 0} onBlur={(event) => { const value = Number(event.target.value); if (Number.isInteger(value) && value !== resource?.maximum) void updateTokenResource(token, index as 0 | 1, { maximum: value }); }} /></label></div><label><input type="checkbox" checked={Boolean(resource?.visible)} onChange={(event) => void updateTokenResource(token, index as 0 | 1, { visible: event.target.checked })} />{t('visibleForPlayers')}</label><div className="token-resource-quick"><button className="quiet-button" disabled={!resource || resource.current <= 0} onClick={() => void adjustTokenResource(token, index as 0 | 1, -1)}>−</button><span>{resource?.current ?? 0} / {resource?.maximum ?? 0}</span><button className="quiet-button" disabled={!resource || resource.current >= resource.maximum} onClick={() => void adjustTokenResource(token, index as 0 | 1, 1)}>＋</button></div></fieldset>)}</>}</TokenPropertyDetails>)}</section>}{!canManage && tokens.some((token) => token.ownerUserId === user.id && token.ownerNote) && <section className="rail-section token-owner-notes"><div className="section-title">{t('tokenNotes')}</div>{tokens.filter((token) => token.ownerUserId === user.id && token.ownerNote).map((token) => <article key={token.id}><strong>{token.name}</strong><p>{token.ownerNote}</p></article>)}</section>}{tokens.some((token) => canManage || token.ownerUserId === user.id) && <section className="rail-section token-resource-controls"><div className="section-title">{t('resourceTracks')}</div> {scene && <Suspense fallback={null}><TokenCharacterActions key={currentCharacterStudioScope + ':' + scene.id} campaignId={campaign.campaign.id} tokens={tokens.filter((token) => canManage || token.ownerUserId === user.id)} socket={socket} connected={connected} canManage={canManage} onOpenSheet={openTokenSheet} viewerId={user.id} boardTokens={tokens} /></Suspense>}{tokens.filter((token) => canManage || token.ownerUserId === user.id).map((token) => <div className="owned-token-resources" key={token.id}><strong>{token.name}</strong>{token.resources.map((resource, index) => resource && <div className="token-resource-quick" key={index}><span>{resource.label}</span><button className="quiet-button" disabled={resource.current <= 0} onClick={() => void adjustTokenResource(token, index as 0 | 1, -1)}>−</button><output className="live-resource-value" key={resource.current}>{resource.current} / {resource.maximum}</output><button className="quiet-button" disabled={resource.current >= resource.maximum} onClick={() => void adjustTokenResource(token, index as 0 | 1, 1)}>＋</button></div>)}</div>)}</section>}{scene && <section className="rail-section initiative-section"><div className="section-title">⚑ {t('initiative')}</div>{initiative.tracker?.active ? <><p className="guide-copy">{t('initiativeRound', { round: initiative.tracker.round })}</p><div className="initiative-list">{initiative.entries.map((entry) => <div className={initiative.tracker?.currentEntryId === entry.id ? "initiative-row active" : "initiative-row"} key={entry.id}><span>{entry.label}</span><strong>{entry.score}</strong></div>)}</div>{canManage && <div className="initiative-actions"><button className="button secondary" disabled={initiativePending} onClick={() => void advanceInitiative()}>{t('initiativeNext')} ↗</button><button className="quiet-button" disabled={initiativePending} onClick={() => void stopInitiative()}>{t('initiativeStop')}</button></div>}
        {canManage && layout !== 'classic' && <InitiativeEditor key={initiative.tracker.id} view={initiative} tokens={tokens}
          disabled={initiativePending || !connected} ru={language === 'ru'} edit={editInitiative}/>}</> : canManage ? <><p className="guide-copy">{t('initiativeHint')}</p>{tokens.map((token) => <label className="initiative-score" key={token.id}>{token.name}<input type="number" min="-9999" max="9999" value={initiativeScores[token.id] ?? "0"} onChange={(event) => setInitiativeScores((scores) => ({ ...scores, [token.id]: event.target.value }))} /></label>)}<button className="button secondary" disabled={initiativePending || !tokens.length} onClick={() => void startInitiative()}>{t('initiativeStart')}</button></> : <p className="guide-copy">{t('initiativeInactive')}</p>}</section>}<section className="rail-section roll-section"><div className="section-title"><InstrumentIcon name="dice" /> {i18n.language.startsWith('ru') ? 'Броски' : 'Dice'}</div>{canManage && <label className="secret-roll-toggle"><input type="checkbox" aria-label={t('secretRoll')} checked={hiddenRoll}
          onChange={event => { setHiddenRoll(event.target.checked); if (event.target.checked) setPrivateRoll(false); }} />{t('secretRoll')}</label>}
        {layout !== 'classic' && <label className="secret-roll-toggle"><input type="checkbox" checked={privateRoll}
          aria-label={language === 'ru' ? 'Личный бросок' : 'Personal roll'}
          onChange={event => { setPrivateRoll(event.target.checked); if (event.target.checked) setHiddenRoll(false); }} />
          {language === 'ru' ? 'Личный бросок · только мне' : 'Personal roll · only me'}
        </label>}
        {pendingRoll?.state === 'unknown' && <p role="status">{language === 'ru'
          ? 'Нет подтверждения. Повтор проверит прежний бросок ' + pendingRoll.expression + ' без дубля.'
          : 'No confirmation. Retry checks the original ' + pendingRoll.expression + ' roll without duplicating it.'}</p>}
        <button className="roll-button" onClick={()=>rollDice()} disabled={!connected || pendingRoll?.state === 'sending'} title={pendingRoll?.state === 'unknown' ? (i18n.language === 'ru' ? 'Повторить тот же запрос' : 'Retry the same request') : undefined}>{pendingRoll?.state === 'unknown' && pendingRoll.expression !== '1d20' ? pendingRoll.expression : 'd20'} <span>{pendingRoll?.state === 'unknown' ? (i18n.language === 'ru' ? 'Повторить' : 'Retry') : t('roll')} ↗</span></button><details className="manual-roll">
          <summary>{language==='ru'?'Свободный бросок':'Custom roll'}</summary>
          <form onSubmit={event=>{
            event.preventDefault();
            const data=new FormData(event.currentTarget),modifier=Number(data.get('modifier'));
            rollDice(String(data.get('diceCount'))+'d'+String(data.get('diceSides'))+(modifier?(modifier>0?'+':'')+modifier:''));
          }}>
            <label>{language==='ru'?'Кубиков':'Dice count'}<input name="diceCount" type="number" min={1} max={20} required defaultValue={1}/></label>
            <label htmlFor="manual-dice-sides">{language==='ru'?'Тип кубика':'Die type'}
              <select id="manual-dice-sides" name="diceSides" defaultValue="6">{[4,6,8,10,12,20,100].map(sides=><option key={sides} value={sides}>d{sides}</option>)}</select>
            </label>
            <label>{language==='ru'?'Модификатор':'Modifier'}<input name="modifier" type="number" min={-1000} max={1000} required defaultValue={0}/></label>
            <button type="submit" className="quiet-button" disabled={!connected || Boolean(pendingRoll)}>{language==='ru'?'Бросить кубики':'Roll selected dice'}</button>
          </form>
        </details>{rolls.slice(-4).reverse().map((roll, i) => <div className="roll-row" key={roll.id ?? i}><span>{roll.displayName} · {roll.expression}
            <small className="r2-roll-breakdown">{roll.rolls.join(' + ')}
              {roll.modifier ? (roll.modifier > 0 ? ' + ' : ' − ') + Math.abs(roll.modifier) : ''}
              {' · '}{roll.privateRoll ? (language === 'ru' ? 'Только мне' : 'Only me') : roll.hidden ? t('secretRoll') : t('chatEveryone')}</small></span><strong>{roll.result}</strong></div>)}</section>{campaignChat}
          {canManage && layout !== 'classic' && (tab === 'participants' || layout === 'console' && tab === 'all') &&
            <section className="rail-section r2-participants"><div className="section-title">{t('players')}</div>
              <ul>{members.map(member => <li key={member.userId}>{member.displayName}</li>)}</ul>
            </section>}
          {!canManage && (layout === 'expanded' || embeddedScope === currentCharacterStudioScope) &&
            <div className="r2-hero-sheet" hidden={layout !== 'expanded' || tab !== 'hero'}>
              <Suspense fallback={<p role="status">{t('loading')}</p>}>
                <CharacterStudio key={currentCharacterStudioScope} campaignId={campaign.campaign.id} connected={connected} socket={socket}
                  members={members} compact embedded initialCharacterId={null} initialSection="characters" portraitAssetId={null}
                  viewerId={user.id} placementTokenId={compactHero?.id} board={characterBoard}
                  onOpenFull={characterId => openTokenSheet(characterId, compactHero?.id ?? '')}
                  onClose={() => focusWorkspaceTab('all')}/>
              </Suspense>
            </div>}
          </div></aside></div>
      {canManage && imageDialogScope === currentCharacterStudioScope && <AddTableImage ru={ru}
        {...(scene && { sceneTitle: scene.title, board: scene, activeScene: scene.isActive })}
        close={() => setImageDialogScope('')} upload={uploadTableImage} place={placeTableImage} />}
      {canManage && scene && sightSetup?.sceneId === scene.id && <div className="modal-backdrop">
        <form className="dialog-card" onSubmit={assignSightSource}>
          <h2>{ru ? 'Назначить источник зрения' : 'Assign a sight source'}</h2>
          <p>{ru ? 'Для динамической видимости каждому игроку нужен видимый токен со зрением.' : 'Dynamic vision requires a visible token with sight for each player.'}</p>
          <label>{ru ? 'Игрок' : 'Player'}<select name="player" required defaultValue=""><option value="" disabled>{ru ? 'Выберите игрока' : 'Choose a player'}</option>
            {members.filter(item => item.role === 'PLAYER').map(item => <option key={item.userId} value={item.userId}>{item.displayName}</option>)}
          </select></label>
          <label>{ru ? 'Токен' : 'Token'}<select name="token" required defaultValue=""><option value="" disabled>{ru ? 'Выберите токен' : 'Choose a token'}</option>
            {tokens.filter(item => !item.hidden).map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
          </select></label>
          {!tokens.some(item => !item.hidden) && <button type="button" className="quiet-button" onClick={() => void addToken()}>{t('addToken')}</button>}
          <label>{ru ? 'Дальность зрения в клетках' : 'Sight radius in cells'}<input name="radius" type="number" min={1} max={64} defaultValue={6} required /></label>
          {sightSetup.error && <p role="alert">{ru ? 'Изменение не сохранено. Выберите токен и повторите.' : 'The change was not saved. Select a token and retry.'}</p>}
          <div className="dialog-actions">
            <button type="button" className="button secondary" disabled={sightSetup.pending} onClick={() => setSightSetup(undefined)}>{t('cancel')}</button>
            <button className="button primary" disabled={sightSetup.pending}>{ru ? 'Назначить' : 'Assign'}</button>
          </div>
        </form>
      </div>}
      {tokenTrashOpen && <div className="modal-backdrop" onClick={() => setTokenTrashOpen(false)}><section className="dialog-card" onClick={(event) => event.stopPropagation()}><header><div><p className="eyebrow">{t('tokenTrash')}</p><h2>{campaign.campaign.title}</h2></div><button className="quiet-button" onClick={() => setTokenTrashOpen(false)}>×</button></header><div className="token-trash-list">{deletedTokens.map((item) => <article key={item.id}><div><strong>{item.name}</strong><small>{item.sceneTitle}</small></div><button className="button secondary" disabled={Boolean(item.sceneArchivedAt)} onClick={() => void restoreToken(item)}>{t('restoreToken')}</button></article>)}{deletedTokens.length === 0 && <p className="empty-state">{t('tokenTrashEmpty')}</p>}</div></section></div>}
      {assetLibraryOpen && <div className="modal-backdrop" onClick={() => setAssetLibraryOpen(false)} onDragOver={(event) => { if (event.dataTransfer.types.includes('application/x-nri-token-asset')) event.preventDefault(); }} onDrop={dropAssets}><section className="dialog-card asset-library-dialog" onClick={(event) => event.stopPropagation()}><header><div><p className="eyebrow">{t('assetLibrary')}</p><h2>{campaign.campaign.title}</h2></div><button className="quiet-button" onClick={() => setAssetLibraryOpen(false)}>×</button></header><div className="asset-library-tools"><p className="asset-storage-summary">{t('assetStorage')}: {(assetStorageBytes / 1024 / 1024).toFixed(2)} MB · {assets.length}</p><input aria-label={t('assetSearch')} placeholder={t('assetSearch')} value={assetSearch} onChange={(event) => setAssetSearch(event.target.value)} /><select aria-label={t('assetCategory')} value={assetCategoryFilter} onChange={(event) => setAssetCategoryFilter(event.target.value)}><option value="ALL">{t('allCategories')}</option><option value="MAP">{t('assetMap')}</option><option value="TOKEN">{t('assetToken')}</option><option value="DECORATION">{t('assetDecoration')}</option><option value="PORTRAIT">{t('assetPortrait')}</option><option value="OTHER">{t('assetOther')}</option></select><select aria-label={t('assetSort')} value={assetSort} onChange={(event) => setAssetSort(event.target.value as 'NAME' | 'SIZE')}><option value="NAME">{t('sortByName')}</option><option value="SIZE">{t('sortBySize')}</option></select><select aria-label={t('uploadCategory')} value={assetUploadCategory} onChange={(event) => setAssetUploadCategory(event.target.value as CampaignAsset['category'])}><option value="MAP">{t('assetMap')}</option><option value="TOKEN">{t('assetToken')}</option><option value="DECORATION">{t('assetDecoration')}</option><option value="PORTRAIT">{t('assetPortrait')}</option><option value="OTHER">{t('assetOther')}</option></select><input ref={assetInput} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={uploadAssets} /><button className="button primary" onClick={() => assetInput.current?.click()}>{t('uploadAssets')}</button></div><div className="asset-folder-toolbar"><select aria-label={t('assetFolderFilter')} value={assetFolderFilter} onChange={(event) => setAssetFolderFilter(event.target.value)}><option value="ALL">{t('allFolders')}</option><option value="ROOT">{t('folderRoot')}</option>{assetFolders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}</select><input aria-label={t('newAssetFolder')} placeholder={t('newAssetFolder')} value={newAssetFolderName} maxLength={48} onChange={(event) => setNewAssetFolderName(event.target.value)} /><button type="button" className="button secondary" disabled={!newAssetFolderName.trim()} onClick={() => void createAssetFolder()}>{t('createAssetFolder')}</button>{assetFolders.find((folder) => folder.id === assetFolderFilter) && <><button type="button" className="quiet-button" onClick={() => void renameAssetFolder(assetFolders.find((folder) => folder.id === assetFolderFilter)!)}>{t('renameAssetFolder')}</button><button type="button" className="quiet-button" onClick={() => void deleteAssetFolder(assetFolders.find((folder) => folder.id === assetFolderFilter)!)}>{t('deleteAssetFolder')}</button></>}</div><div className={`asset-drop-zone${assetDropActive ? ' active' : ''}`} data-testid="asset-drop-zone" onDragOver={(event) => { event.preventDefault(); setAssetDropActive(true); }} onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setAssetDropActive(false); }} onDrop={dropAssets}><span>{t('uploadAssets')}</span></div><div className="asset-library-grid">{visibleAssets.map((asset) => <article className="asset-card" key={asset.id} draggable={canManage && asset.category === 'TOKEN'} onDragStart={(event) => { if (asset.category !== 'TOKEN') return; event.dataTransfer.setData('application/x-nri-token-asset', asset.id); event.dataTransfer.effectAllowed = 'copy'; }} title={asset.category === 'TOKEN' ? t('dragTokenToTable') : undefined}><a className="asset-preview-link" href={`/api/assets/${asset.id}`} target="_blank" rel="noreferrer"><img src={`/api/assets/${asset.id}?variant=thumbnail`} alt={asset.name} loading="lazy" /></a><label>{t('assetName')}<input defaultValue={asset.name} maxLength={120} onBlur={(event) => { if (event.target.value.trim() && event.target.value !== asset.name) void updateAsset(asset, { name: event.target.value }); }} /></label><label>{t('assetCategory')}<select value={asset.category} onChange={(event) => void updateAsset(asset, { category: event.target.value as CampaignAsset['category'] })}><option value="MAP">{t('assetMap')}</option><option value="TOKEN">{t('assetToken')}</option><option value="DECORATION">{t('assetDecoration')}</option><option value="PORTRAIT">{t('assetPortrait')}</option><option value="OTHER">{t('assetOther')}</option></select></label><label>{t('assetFolder')}<select aria-label={`${t('assetFolder')}: ${asset.name}`} value={asset.folderId ?? ''} onChange={(event) => void updateAsset(asset, { folderId: event.target.value || null })}><option value="">{t('folderRoot')}</option>{assetFolders.map((folder) => <option key={folder.id} value={folder.id}>{folder.name}</option>)}</select></label><small>{(asset.size / 1024 / 1024).toFixed(2)} MB · {t('assetUsage', { count: asset.usageCount })}</small>{canManage && <button className="quiet-button" disabled={!scene || !activeLayerId || layers.find((layer) => layer.id === activeLayerId)?.locked || layers.find((layer) => layer.id === activeLayerId)?.kind === 'BACKGROUND'} onClick={() => void addSceneObject('IMAGE', asset.id)}>{t('addToScene')}</button>}{asset.usageCount === 0 && <button className="quiet-button" onClick={() => void deleteAsset(asset)}>{t('deleteUnusedAsset')}</button>}</article>)}</div>{visibleAssets.length === 0 && <p className="empty-state">{t('noAssets')}</p>}</section></div>}
      {sceneDialog === 'create' && <div className="modal-backdrop"><form className="dialog-card" onSubmit={(event) => { event.preventDefault(); void addScene(); }}><p className="eyebrow">{t('newLocation')}</p><h2>{t('addScene')}</h2><label>{t('sceneName')}<input autoFocus value={sceneTitle} onChange={(event) => setSceneTitle(event.target.value)} maxLength={80} required /></label><div className="dialog-actions"><button type="button" className="button secondary" onClick={() => { setSceneTitle(''); setSceneDialog(null); }}>{t('cancel')}</button><button className="button primary">{t('create')}</button></div></form></div>}
      {sceneDialog === 'rename' && <div className="modal-backdrop"><form className="dialog-card" onSubmit={(event) => { event.preventDefault(); void renameScene(); }}><p className="eyebrow">SCENE</p><h2>{t('renameScene')} {t('scene').toLowerCase()}</h2><label>{t('sceneName')}<input autoFocus value={sceneTitle} onChange={(event) => setSceneTitle(event.target.value)} maxLength={80} required /></label><div className="dialog-actions"><button type="button" className="button secondary" onClick={() => setSceneDialog(null)}>{t('cancel')}</button><button className="button primary">{t('save')}</button></div></form></div>}
      {sceneDialog === 'grid' && scene && <div className="modal-backdrop"><form className="dialog-card settings-dialog" onSubmit={(event) => void saveGridSettings(event)}><p className="eyebrow">{t('sceneSettings')}</p><h2>{t('gridSettings')}</h2><div className="settings-grid"><label>{t('cellSize')}<input name="gridSize" type="number" min="8" max="256" defaultValue={scene.gridSize} required /></label><label>{t('gridColor')}<input name="gridColor" type="color" defaultValue={scene.gridColor} /></label><label>{t('opacity')}<input name="gridOpacity" type="number" min="0" max="1" step="any" defaultValue={scene.gridOpacity} required /></label><label>{t('offsetX')}<input name="gridOffsetX" type="number" step="0.5" defaultValue={scene.gridOffsetX} required /></label><label>{t('offsetY')}<input name="gridOffsetY" type="number" step="0.5" defaultValue={scene.gridOffsetY} required /></label><label>{t('sceneWidth')}<input name="width" type="number" min="256" max="16384" step="1" defaultValue={scene.width} required /></label><label>{t('sceneHeight')}<input name="height" type="number" min="256" max="16384" step="1" defaultValue={scene.height} required /></label><label>{t('distancePerCell')}<input name="unitsPerCell" type="number" min="0.01" max="100000" step="any" defaultValue={scene.unitsPerCell} required /></label><label>{t('unitLabel')}<input name="unitLabel" maxLength={24} defaultValue={scene.unitLabel} required /></label><label>{t('cameraCenterX')}<input name="cameraX" type="number" min="-32768" max="32768" step="1" defaultValue={scene.cameraX} required /></label><label>{t('cameraCenterY')}<input name="cameraY" type="number" min="-32768" max="32768" step="1" defaultValue={scene.cameraY} required /></label><label>{t('cameraZoom')}<input name="cameraZoom" type="number" min="0.25" max="4" step="0.05" defaultValue={scene.cameraZoom} required /></label><label className="check-setting"><input name="gridEnabled" type="checkbox" defaultChecked={scene.gridEnabled} /> {t('showGrid')}</label><label className="check-setting"><input name="snapToGrid" type="checkbox" defaultChecked={scene.snapToGrid} /> {t('snapGrid')}</label></div><button type="button" className="button secondary calibration-start" disabled={!scene.backgroundAssetId} onClick={startGridCalibration}>{t('calibrateGrid')}</button><div className="dialog-actions"><button type="button" className="button secondary" onClick={() => setSceneDialog(null)}>{t('cancel')}</button><button className="button primary">{t('saveSettings')}</button></div></form></div>}
      {calibrationDialog && calibrationDistance !== null && <div className="modal-backdrop"><div className="dialog-card calibration-dialog"><p className="eyebrow">{t('sceneSettings')}</p><h2>{t('calibrateGrid')}</h2><p>{t('calibrationMeasure')}</p><label>{t('calibrationDistance')}<output>{Math.round(calibrationDistance)} px</output></label><label>{t('calibrationCells')}<input type="number" min="1" max="100" step="1" value={calibrationCellCount} onChange={(event) => setCalibrationCellCount(event.target.value)} /></label><p className="calibration-preview">{gridPreviewSize === null ? t('calibrationOutOfRange') : `${t('previewCellSize')}: ${gridPreviewSize}px`}</p><div className="settings-grid calibration-offsets"><label>{t('offsetX')}<input type="number" step="0.5" value={gridPreviewOffsetX ?? 0} onChange={(event) => setGridPreviewOffsetX(Number(event.target.value))} /></label><label>{t('offsetY')}<input type="number" step="0.5" value={gridPreviewOffsetY ?? 0} onChange={(event) => setGridPreviewOffsetY(Number(event.target.value))} /></label></div><div className="dialog-actions"><button className="button secondary" onClick={() => { setCalibrationDialog(false); setCalibrationDistance(null); setGridPreviewSize(null); setGridPreviewOffsetX(null); setGridPreviewOffsetY(null); }}>{t('cancel')}</button><button className="button primary" disabled={gridPreviewSize === null} onClick={() => void saveCalibratedGrid()}>{t('saveSettings')}</button></div></div></div>}
      {confirmAction && <div className="modal-backdrop"><div className="dialog-card"><p className="eyebrow">{t('confirmChange')}</p><h2>{confirmText}</h2><div className="dialog-actions"><button className="button secondary" onClick={() => setConfirmAction(null)}>{t('cancel')}</button><button className="button primary" onClick={() => confirmAction()}>{t('confirm')}</button></div></div></div>}
      {sceneMenu && <div className="scene-context-backdrop" onClick={() => setSceneMenu(null)} onContextMenu={(event) => { event.preventDefault(); setSceneMenu(null); }}><div className="scene-context-menu" style={{ left: Math.min(sceneMenu.x, window.innerWidth - 190), top: Math.min(sceneMenu.y, window.innerHeight - 250) }} onClick={(event) => event.stopPropagation()}><button onClick={() => { setSceneTitle(sceneMenu.scene.title); setSceneDialog('rename'); setSceneMenu(null); }}>{t('renameScene')}</button><button onClick={() => { void duplicateScene(sceneMenu.scene); setSceneMenu(null); }}>{t('duplicateAsDraft')}</button><button onClick={() => { const target = sceneMenu.scene; setSceneMenu(null); if (scene?.id === target.id) setSceneDialog('grid'); else void openScene(target).then(() => setSceneDialog('grid')); }}>{t('gridSettings')}</button><button disabled={sceneMenu.scene.isActive || sceneMenu.scene.interiorFloor} onClick={() => { activateScene(sceneMenu.scene); setSceneMenu(null); }}>{t('makeActive')}</button><button onClick={() => { void archiveScene(sceneMenu.scene); setSceneMenu(null); }}>{t('archive')}</button></div></div>}
    </section>}
    {campaign && atTable && scene && exchange?.scope===exchangeScope && <ExchangeDialog close={()=>setExchange(null)} ru={language==='ru'}>
      <Suspense fallback={<p role="status">{t('loading')}</p>}><ItemExchange campaignId={campaign.campaign.id} sceneId={scene.id}
        {...(exchange.objectId && {objectId:exchange.objectId})} {...(exchange.characterId && {characterId:exchange.characterId})}
        mapPlacements={objects.map(object=>object.id).sort().join(',')} canManage={canManage}/></Suspense>
    </ExchangeDialog>}
    {campaign && characterStudioScope === currentCharacterStudioScope && <Suspense fallback={<p role="status">{t('loading')}</p>}>
      <CharacterStudio key={currentCharacterStudioScope} campaignId={campaign.campaign.id} connected={connected}
        canManage={canManage} owner={campaign.role === 'OWNER'} socket={socket} members={members} compact={false} initialSection={studioSection} initialTab={studioTab} initialCharacterId={characterStudioSheet} viewerId={user.id}
        placementTokenId={atTable && !canManage ? compactHero?.id : undefined} board={characterBoard}
        portraitAssetId={tokens.find((token) => token.id === portraitToken && (canManage || token.ownerUserId === user.id))?.imageAssetId ?? null} onClose={() => setCharacterStudioScope('')} />
    </Suspense>}
    {canManage && manualInvite && manualInvite.campaignId === campaign?.campaign.id && <div className="manual-invitation">
      <label>{experience.inviteManual}<input readOnly value={manualInvite.link} onFocus={(event) => event.currentTarget.select()} /></label>
      <button className="quiet-button" onClick={() => setManualInvite(null)}>{t('cancel')}</button>
    </div>}
    {notice && <div className="toast-notice"><span role="status">{notice}</span>
      {!atTable && <button type="button" className="toast-dismiss" aria-label={language === 'ru' ? 'Закрыть уведомление' : 'Dismiss notification'} onClick={() => setNotice('')}>×</button>}</div>}
    {error && <div className="toast-error" role="alert">
      <span>{error === 'OUTCOME_UNKNOWN' ? t('outcomeUnknown') : error === 'RESULT_UNAVAILABLE' ? (language === 'ru' ? 'Результат операции больше недоступен. Проверьте текущее состояние стола.' : 'The saved result is no longer available. Check the current table state.') : error}</span>
      {!atTable && <button type="button" className="toast-dismiss" aria-label={language === 'ru' ? 'Закрыть сообщение об ошибке' : 'Dismiss error'} onClick={() => setError('')}>×</button>}
    </div>}
  </main>;
}
