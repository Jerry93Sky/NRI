import type {Socket} from 'socket.io-client';
import {SpatialSwitch} from './spatial/SpatialSwitch';
import { InstrumentIcon } from '../features/experience/InstrumentIcon';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import {TokenHud,type TokenPick,type BoardProjection} from '../features/tabletop/TokenHud';
import { ObjectHud, type ObjectCommand, type ObjectPick } from '../features/tabletop/ObjectHud';
import '../features/tabletop/tokenHud.css';
import { Application, Assets, Container, Ellipse, Graphics, Matrix, Rectangle, Sprite, Text } from 'pixi.js';
import type { FederatedPointerEvent, Texture } from 'pixi.js';
import { isGeometryArtwork, type PublicSceneObject, type PublicToken } from '@nri/contracts';
import { isDegenerateSegment, normalizeScenePoint, planWallGroupMove, pointAlongSegment, projectOntoSegment, reshapeConnectedOpening, sameScenePoint, segmentFitsScene,
  type MovedWallSegment, type SceneLight, type SceneObstacle, type ScenePoint, type SceneSegment } from '@nri/contracts/geometry';
import { mapProjectPoint, projectedMapBounds, type MapProjection } from '@nri/contracts/map-studio';
import { mapDecorationImage, mapImageFrame, mapPropArtwork, mapRoofArtwork } from '@nri/contracts/map-art';
import { decorationOpacity, occupiedRoofs } from '../features/map-studio/sceneArt';
import type { GeometryCanvasControls, LightingCanvasControls } from '../features/tabletop/useSceneGeometry';
import { reportFogPhase } from '../features/tabletop/fogTiming';
import { measureSceneDistance, zoomToPointer } from './canvasMath';
import { drawObstacles, obstacleColor, obstaclesAt, pickObstacle } from './geometryOverlay';

export type TableCanvasProps = {
  stealthZones?:import('@nri/contracts/rule-http').StealthView['observers']|undefined;
  aimAt?: ((id:string)=>void)|null;
  walkId?:string|null;
  setWalkId?:(value:string|null)=>void;
  walkError?:string;
  walkFeet?:number|undefined;
  combatAim?:import('@nri/contracts/spatial').CombatPreview|null;
  combatCue?:import('@nri/contracts/spatial').CombatCue|undefined;
  combatFocus?:boolean;
  spatialSocket?: Socket | undefined;
  village?: boolean;
  studioMode?:boolean;studioPlay?:boolean;
  studioControls?: {
    title:string; active:boolean; sources:{id:string;title:string}[]; newMap:(title:string)=>Promise<void>; show:()=>Promise<boolean>;
    initiative:import('../features/tabletop/models').InitiativeView;
    roll:()=>void; lastRoll:string; next:()=>void; stop:()=>void;
    start:(entries:{tokenId:string;label:string;score:number}[],studio:import("@nri/contracts/spatial").StudioStart)=>Promise<void>;
    sync:(tokens:PublicToken[])=>void;
  };
  changeLook?: (token: PublicToken, marker:string)=>void;
  saveCamera?:(x:number,y:number,zoom:number)=>void; saveCameraLabel?:string;
  rememberView?: boolean;
  cameraTools?: boolean;
  cameraTokenId?: string | undefined;
  focusFloorToken?: string | undefined;
  buildingView?: 'auto' | 'interior' | 'whole' | 'roof-off';
  tokenControls?: (token: PublicToken, pickTarget: (select: (id: string) => void) => void)=>ReactNode;
  selectedObjectIds?: string[];
  onSelectObjects?: (ids:string[])=>void;
  onObjectCommand?: (id:string,action:ObjectCommand)=>void;
  lockedLayerIds?: ReadonlySet<string>;
  onPlaceAt?: (point:ScenePoint)=>void;
  onDropLiveMaterial?: (data:string,x:number,y:number)=>void;
  projection?: MapProjection | undefined;
  viewAsUserId?: string | undefined;
  geometry: GeometryCanvasControls | null;
  lighting?: LightingCanvasControls | undefined;
  interactionScope: string; spatialCampaignId?: string; connected: boolean;
  tokens: PublicToken[]; objects: PublicSceneObject[]; canManage: boolean; activeLayerId: string; layerSortOrder: Record<string, number>; canEditObject: (object: TableCanvasProps['objects'][number]) => boolean; onEditObject: (id: string, patch: Partial<Pick<PublicSceneObject, 'x' | 'y' | 'width' | 'height' | 'points'>>) => void; gridSize: number; gridColor: string; gridOpacity: number; gridOffsetX: number; gridOffsetY: number; gridEnabled: boolean; snapToGrid: boolean;
  onObjectMenu?: (id:string)=>void;
  previewOnly?: boolean;
  assetBase?: string;
  backgroundUrl?: string | undefined;
  onBackgroundStatus?: (url: string, state: 'rendered' | 'error') => void;
  sceneId: string; sceneWidth: number; sceneHeight: number; cameraX: number; cameraY: number; cameraZoom: number; unitsPerCell: number; unitLabel: string;
  onMove: (token: PublicToken, x: number, y: number, via?:ScenePoint[]) => unknown; onMoveGroup: (tokenIds: string[], deltaX: number, deltaY: number) => void; selectedTokenIds: string[]; canEdit: (token: PublicToken) => boolean; onDropTokenAsset: (assetId: string, x: number, y: number) => void; fitLabel: string; rulerActive: boolean; rulerLabel: string; selectionMode: boolean; selectionLabel: string; onSelectTokens: (ids: string[]) => void; pointerActive: boolean; pointerLabel: string; onSharePointer: (x: number, y: number) => void; drawMode: boolean; onCreateDrawing: (points: Array<{ x: number; y: number }>) => void;
  calibrationActive: boolean; gridPreviewSize: number | null; gridPreviewOffsetX: number | null; gridPreviewOffsetY: number | null; onCalibrationComplete: (start: { x: number; y: number }, end: { x: number; y: number }) => void;
  onRendererError: () => void;
};
type Props = TableCanvasProps;
const materialMime = 'application/x-everdoor-live-material';
type CameraAction = 'fill' | 'token' | 'restore';
type RememberedView = { reference: string } & ({ mode: 'fill' } | { mode: 'manual'; x: number; y: number; zoom: number });
const viewMemory = new Map<string, RememberedView>();
const inEditableControl = (target: EventTarget | null) => target instanceof HTMLElement &&
  Boolean(target.closest('input, textarea, select, [contenteditable=true], dialog[open]'));

function isAdditive(event: FederatedPointerEvent | PointerEvent) {
  return event.shiftKey || event.ctrlKey || event.metaKey;
}

function includesObjectPoint(object: PublicSceneObject, point: ScenePoint) {
  const dx = point.x - object.x - object.width / 2;
  const dy = point.y - object.y - object.height / 2;
  const angle = -object.rotation * Math.PI / 180;
  return Math.abs(dx * Math.cos(angle) - dy * Math.sin(angle)) <= object.width / 2 &&
    Math.abs(dx * Math.sin(angle) + dy * Math.cos(angle)) <= object.height / 2;
}

export function TableCanvas(props: Props) {
  if (!props.spatialSocket || props.previewOnly || props.backgroundUrl) return <ClassicBoard {...props} />;
  return <SpatialSwitch key={props.interactionScope} socket={props.spatialSocket} board={props}><ClassicBoard {...props} /></SpatialSwitch>;
}

function ClassicBoard(props: Props) {
  const { i18n } = useTranslation();
  const { tokens, gridSize, gridColor, gridOpacity, gridOffsetX, gridOffsetY, gridEnabled, snapToGrid, backgroundUrl, sceneId, sceneWidth, sceneHeight, cameraX, cameraY, cameraZoom, onMove, canEdit } = props;
  const host = useRef<HTMLDivElement>(null);
  const [pick,setPick]=useState<TokenPick|null>(null);
  const [objectPick,setObjectPick]=useState<ObjectPick|null>(null);
  const [underToken,setUnderToken]=useState<ObjectPick|null>(null);
  const captureCamera=useRef<()=>void>(()=>{});
  const runCameraAction = useRef<(action: CameraAction) => void>(() => {});
  const cameraMenu = useRef<HTMLDetailsElement>(null);
  const placeByDrop=useRef<(data:string,x:number,y:number)=>void>(()=>{});
  const projection=useRef<BoardProjection|null>(null);
  const latest = useRef(props);
  const focusedFloor = useRef('');
  latest.current = props;

  useEffect(() => {
    if (pick && (pick.scope !== props.interactionScope || !tokens.some(token => pick.ids.includes(token.id)))) {
      setPick(null); setUnderToken(null);
    }
    if (objectPick && (objectPick.scope !== props.interactionScope || !props.objects.some(object => object.id === objectPick.active))) {
      setObjectPick(null);
    }
  }, [pick, objectPick, props.interactionScope, props.objects, tokens]);

  useEffect(() => {
    let cancelled = false;
    let initialized = false;
    let destroyed = false;
    let canvas: HTMLCanvasElement | undefined;
    let previousSceneId = '';
    const app = new Application();
    const camera = new Container();
    const world = new Container();
    const base = new Graphics().rect(-20000, -20000, 40000, 40000).fill({ color: 0x222421 });
    const mapLayer = new Container();
    const grid = new Graphics();
    const rulerDisplay = new Container();
    const selectionDisplay = new Graphics();
    const objectsDisplay = new Container();
    const cones = new Graphics({eventMode:"none"});
    const pieces = new Container();
    const pointerDisplay = new Container();
    const obstacleDisplay = new Graphics();
    const obstacleHandles = new Graphics();
    const obstaclePreview = new Graphics();
    const lightDisplay = new Graphics({ eventMode: 'none' });
    const decorations = new Map<string, { graphic: Container; artwork: Container; key: string; image?: string | undefined }>();
    const tokenTextures = new Map<string, Texture>();
    const tokenNodes = new Map<string, { node: Container; halo: Graphics; captions: Container; captionSize: number; key: string; texture: Texture | undefined }>();
    const pendingTokenTextures = new Set<string>();
    const objectTextures = new Map<string, Texture>();
    const pendingObjectTextures = new Set<string>();
    const trackedAssetUrls = new Set<string>();
    const pendingAssetLoads = new Map<string, number>();
    const unloadingAssetUrls = new Map<string, Promise<void>>();
    let priorProps: Props | undefined;
    let backgroundRevision = 0;
    let fogReadyForFrame: number | undefined;
    let objectTexturesChanged = false;
    let deferredObjectTexture = false;
    let tokenTexturesChanged = false;
    let refresh = () => {};
    let update = () => {};
    let pendingFrame = 0;
    let pendingMap: { revision: number; url: string } | undefined;
    let captionZoom = 0;
    function sizeTokenCaption(captions: Container, fontSize: number) {
      captions.scale.set(Math.max(1, Math.min(3, 10 / (fontSize * camera.scale.x))));
    }
    const requestFrame = () => {
      if (cancelled || pendingFrame) return;
      pendingFrame = requestAnimationFrame(() => {
        pendingFrame = 0;
        if (cancelled) return;
        if (captionZoom !== camera.scale.x) {
          captionZoom = camera.scale.x;
          for (const { captions, captionSize } of tokenNodes.values()) sizeTokenCaption(captions, captionSize);
        }
        app.render();
        if (pendingMap && pendingMap.revision === backgroundRevision) {
          latest.current.onBackgroundStatus?.(pendingMap.url, 'rendered');
          pendingMap = undefined;
        }
        if (fogReadyForFrame !== undefined && fogReadyForFrame === backgroundRevision) {
          const renderedRevision = fogReadyForFrame;
          fogReadyForFrame = undefined;
          reportFogPhase('pixi-rendered');
          requestAnimationFrame(() => {
            if (!cancelled && renderedRevision === backgroundRevision) reportFogPhase('next-frame');
          });
        }
      });
    };
    type Gesture = { kind: 'object' | 'token' | 'drawing' | 'selection' | 'geometry' | 'light'; pointer: number; valid: () => boolean; cancel: () => void; capturedIds: ReadonlySet<string> | undefined };
    let gesture: Gesture | undefined;
    let geometryAnchor: { point: ScenePoint; mode: 'WALL' | 'DOOR' | 'WINDOW'; scope: string } | undefined;
    const clearGeometryAnchor = () => {
      if (!geometryAnchor) return;
      geometryAnchor = undefined;
      obstaclePreview.clear();
      requestFrame();
    };
    const cancelGesture = () => gesture?.cancel();
    const onPointerInterrupted = (event: PointerEvent) => {
      if (gesture?.pointer === event.pointerId) cancelGesture();
    };
    const onPointerReleasedOutside = (event: PointerEvent) => {
      if (gesture?.pointer !== event.pointerId) return;
      const bounds = app.canvas.getBoundingClientRect();
      if (event.clientX < bounds.left || event.clientX >= bounds.right || event.clientY < bounds.top || event.clientY >= bounds.bottom) cancelGesture();
    };
    const onGestureKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if ((gesture?.kind === 'geometry' || gesture?.kind === 'light' || geometryAnchor) && !inEditableControl(event.target) && !document.querySelector('dialog[open]')) {
        event.preventDefault();
      }
      cancelGesture();
      clearGeometryAnchor();
      if (!inEditableControl(event.target) && !document.querySelector('dialog[open]') && !latest.current.previewOnly) {
        setObjectPick(null); setPick(null); setUnderToken(null);
        const state = latest.current;
        if (state.selectedTokenIds.length) state.onSelectTokens([]);
        if (state.selectedObjectIds?.length) state.onSelectObjects?.([]);
      }
    };
    const startGesture = (
      event: FederatedPointerEvent, kind: Gesture['kind'], valid: () => boolean,
      move: (event: FederatedPointerEvent) => void, commit: (event: FederatedPointerEvent) => void, reset: () => void, capturedIds?: ReadonlySet<string>,
    ) => {
      cancelGesture();
      const scope = latest.current.interactionScope;
      const allowed = () => latest.current.connected && latest.current.interactionScope === scope && valid();
      if (event.button !== 0 || !allowed()) { reset(); return; }
      const pointer = event.pointerId;
      const clear = () => {
        gesture = undefined;
        app.stage.off('globalpointermove', onMove);
        app.stage.off('pointerup', onUp);
        app.stage.off('pointerupoutside', onOutside);
        if (kind === 'object' && deferredObjectTexture) {
          deferredObjectTexture = false;
          queueMicrotask(() => { if (!cancelled) { redrawObjects(); requestFrame(); } });
        }
      };
      const cancel = () => { clear(); reset(); requestFrame(); };
      const onMove = (update: FederatedPointerEvent) => {
        if (update.pointerId !== pointer) return;
        if (allowed()) { move(update); requestFrame(); } else cancel();
      };
      const onUp = (update: FederatedPointerEvent) => {
        if (update.pointerId !== pointer) return;
        clear();
        try { if (allowed()) commit(update); }
        finally { reset(); requestFrame(); }
      };
      const onOutside = (update: FederatedPointerEvent) => { if (update.pointerId === pointer) cancel(); };
      gesture = { kind, pointer, valid: allowed, cancel, capturedIds };
      app.stage.on('globalpointermove', onMove);
      app.stage.on('pointerup', onUp);
      app.stage.on('pointerupoutside', onOutside);
    };
    const loadTexture = async (url: string) => {
      await unloadingAssetUrls.get(url);
      trackedAssetUrls.add(url);
      pendingAssetLoads.set(url, (pendingAssetLoads.get(url) ?? 0) + 1);
      try {
        return await Assets.load({ src: url, parser: 'texture' });
      } finally {
        const pending = pendingAssetLoads.get(url) ?? 0;
        if (pending <= 1) pendingAssetLoads.delete(url);
        else pendingAssetLoads.set(url, pending - 1);
      }
    };
    const releaseUnusedAssetTextures = () => {
      const usedUrls = new Set<string>();
      if (!cancelled && latest.current.backgroundUrl) usedUrls.add(latest.current.backgroundUrl);
      if (!cancelled) {
        for (const token of latest.current.tokens) if (token.imageAssetId) usedUrls.add(`${latest.current.assetBase ?? '/api/assets'}/${token.imageAssetId}`);
        for (const object of latest.current.objects) {
          if (object.assetId && (object.visible || latest.current.canManage)) usedUrls.add(`${latest.current.assetBase ?? '/api/assets'}/${object.assetId}`);
          const art = object.mapAppearance;
          if (art && (object.visible || latest.current.canManage)) {
            const image = art.image ?? mapDecorationImage(art.asset, art.finish, latest.current.projection ?? 'TOP_DOWN');
            if (image) usedUrls.add(image);
          }
        }
      }
      for (const assetId of tokenTextures.keys()) if (!usedUrls.has(`${latest.current.assetBase ?? '/api/assets'}/${assetId}`)) tokenTextures.delete(assetId);
      for (const assetId of objectTextures.keys()) if (!usedUrls.has(`${latest.current.assetBase ?? '/api/assets'}/${assetId}`)) objectTextures.delete(assetId);
      for (const url of trackedAssetUrls) {
        if (usedUrls.has(url) || pendingAssetLoads.has(url)) continue;
        trackedAssetUrls.delete(url);
        const unloading = Assets.unload(url).catch(() => {}).finally(() => unloadingAssetUrls.delete(url));
        unloadingAssetUrls.set(url, unloading);
      }
    };
    world.addChild(base, mapLayer, grid, rulerDisplay, objectsDisplay, cones, pieces, selectionDisplay, pointerDisplay,
      obstacleDisplay, obstacleHandles, obstaclePreview, lightDisplay);
    camera.addChild(world);
    app.stage.addChild(camera);
    app.stage.eventMode = 'static';

    let frameMode: 'fit' | 'fill' | null = 'fit';
    function setFrameMode(mode: typeof frameMode) {
      frameMode = mode;
      if (host.current) host.current.dataset.cameraMode = mode ?? 'manual';
    }
    let viewportObserver: ResizeObserver | undefined;
    let endPan: (() => void) | undefined;
    const fitScene = (mode: 'fit' | 'fill' = 'fit') => {
      setFrameMode(mode);
      const { sceneWidth, sceneHeight, projection } = latest.current;
      const bounds = projectedMapBounds(sceneWidth, sceneHeight, projection ?? 'TOP_DOWN');
      const horizontal = app.screen.width / bounds.width;
      const vertical = app.screen.height / bounds.height;
      const scale = Math.max(0.1, Math.min(4, mode === 'fill' ? Math.max(horizontal, vertical) : Math.min(horizontal, vertical) * 0.9));
      camera.scale.set(scale);
      camera.position.set((app.screen.width - bounds.width * scale) / 2 - bounds.x * scale,
        (app.screen.height - bounds.height * scale) / 2 - bounds.y * scale);
    };
    const restoreCamera = (target:Pick<Props,'cameraX'|'cameraY'|'cameraZoom'>=latest.current) => {
      const {cameraX:x,cameraY:y,cameraZoom:zoom}=target;
      const {sceneWidth:width,sceneHeight:height}=latest.current;
      if (x === 0 && y === 0) { fitScene(); return; }
      setFrameMode(null);
      const scale = Math.max(0.25, Math.min(4, zoom));
      const center = mapProjectPoint({ x, y }, latest.current.projection ?? 'TOP_DOWN');
      camera.scale.set(scale);
      camera.position.set(app.screen.width / 2 - center.x * scale, app.screen.height / 2 - center.y * scale);
      if (!Number.isFinite(width + height)) fitScene();
    };
    const rememberCamera = () => {
      const { rememberView, interactionScope, cameraX, cameraY, cameraZoom } = latest.current;
      if (!rememberView) return;
      if (frameMode === 'fit') { viewMemory.delete(interactionScope); return; }
      const reference = [cameraX, cameraY, cameraZoom].join('/');
      const center = world.toLocal({ x: app.screen.width / 2, y: app.screen.height / 2 });
      viewMemory.delete(interactionScope);
      viewMemory.set(interactionScope, frameMode === 'fill' ? { mode: 'fill', reference }
        : { mode: 'manual', x: center.x, y: center.y, zoom: camera.scale.x, reference });
      if (viewMemory.size > 80) viewMemory.delete(viewMemory.keys().next().value!);
    };
    const recalledCamera = () => {
      const state = latest.current;
      const remembered = state.rememberView && viewMemory.get(state.interactionScope);
      if (!remembered) return false;
      if (remembered.reference !== [state.cameraX,state.cameraY,state.cameraZoom].join('/')) {
        viewMemory.delete(state.interactionScope);
        return false;
      }
      if (remembered.mode === 'fill') { fitScene('fill'); return true; }
      setFrameMode(null);
      const center = mapProjectPoint(remembered, state.projection ?? 'TOP_DOWN');
      camera.scale.set(remembered.zoom);
      camera.position.set(app.screen.width / 2 - center.x * remembered.zoom, app.screen.height / 2 - center.y * remembered.zoom);
      return true;
    };
    const redrawObstacleHandles = () => {
      obstacleHandles.clear();
      const geometry = latest.current.geometry;
      if (!geometry) return;
      const selected = geometry.obstacles.find(({ id }) => id === geometry.selectedId);
      if (!selected) return;
      const scale = camera.scale.x;
      obstacleHandles.moveTo(selected.start.x, selected.start.y).lineTo(selected.end.x, selected.end.y)
        .stroke({ color: 0x342a24, width: 6 / scale });
      obstacleHandles.moveTo(selected.start.x, selected.start.y).lineTo(selected.end.x, selected.end.y)
        .stroke({ color: 0xf8bf78, width: 2 / scale });
      for (const endpoint of [selected.start, selected.end]) {
        obstacleHandles.circle(endpoint.x, endpoint.y, 6 / scale).fill({ color: 0xf8bf78 })
          .stroke({ color: 0x342a24, width: 2 / scale });
      }
    };
    const redrawGrid = () => {
      grid.clear();
      const { gridSize: size, gridColor: color, gridOpacity: opacity, gridOffsetX: offsetX, gridOffsetY: offsetY, gridEnabled: enabled } = latest.current;
      if (!enabled) return;
      const gridCellSize = latest.current.gridPreviewSize ?? size;
      const gridX = latest.current.gridPreviewOffsetX ?? offsetX;
      const gridY = latest.current.gridPreviewOffsetY ?? offsetY;
      const { sceneWidth: width, sceneHeight: height } = latest.current;
      const ox = ((gridX % gridCellSize) + gridCellSize) % gridCellSize;
      const oy = ((gridY % gridCellSize) + gridCellSize) % gridCellSize;
      const startX = ox === 0 ? 0 : ox - gridCellSize; const startY = oy === 0 ? 0 : oy - gridCellSize;
      for (let x = startX; x <= width; x += gridCellSize) grid.moveTo(x, 0).lineTo(x, height);
      for (let y = startY; y <= height; y += gridCellSize) grid.moveTo(0, y).lineTo(width, y);
      grid.stroke({ color: Number.parseInt(color.slice(1), 16) || 0x44453e, alpha: opacity, width: 1 });
    };
    const selectObject = (id: string, additive: boolean) => {
      const state = latest.current;
      if (!state.canManage || !state.onSelectObjects) return;
      const selected = state.selectedObjectIds ?? [];
      if (additive) state.onSelectObjects(selected.includes(id) ? selected.filter(value => value !== id) : [...selected, id].slice(-50));
      else {
        state.onSelectTokens([]);
        state.onSelectObjects([id]);
      }
    };
    const toolsIdle = () => {
      const state = latest.current;
      return !state.previewOnly && !state.pointerActive && !state.geometry && !state.calibrationActive &&
        !state.rulerActive && !state.drawMode && !state.selectionMode && !state.onPlaceAt;
    };
    const objectGestures = new WeakMap<Container, (event: FederatedPointerEvent, inside: boolean) => void>();
    const bindObjectInteraction = (item: PublicSceneObject, shape: Container, resizeSpace = shape) => {
      const state = latest.current;
      const canMove = () => toolsIdle() && latest.current.objects.some((current) =>
        current.id === item.id && current.version === item.version && (current.visible || latest.current.canManage) &&
        latest.current.canEditObject(current) && !isGeometryArtwork(current));
      const editable = state.canEditObject(item) && !isGeometryArtwork(item);
      if (!state.canManage && !editable) return false;
      shape.eventMode = 'static';
      shape.cursor = editable ? 'grab' : 'default';
      if (state.selectedObjectIds?.includes(item.id)) {
        const outline = new Graphics().rect(-item.width / 2, -item.height / 2, item.width, item.height)
          .stroke({ color: item.locked ? 0x9ca5a5 : 0xf3c78b, width: 3 });
        outline.eventMode = 'none';
        resizeSpace.addChild(outline);
      }
      const startMove = (event: FederatedPointerEvent) => {
        if (event.button !== 0 || !toolsIdle()) return;
        event.stopPropagation();
        const additive = isAdditive(event);
        if (!editable || additive) { selectObject(item.id, additive); return; }
        const start = world.toLocal(event.global);
        const origin = shape.position.clone();
        const move = (incoming: FederatedPointerEvent) => {
          const point = world.toLocal(incoming.global);
          shape.position.set(origin.x + point.x - start.x, origin.y + point.y - start.y);
        };
        const finish = (incoming: FederatedPointerEvent) => {
          move(incoming);
          const x = Math.round(shape.x - item.width / 2);
          const y = Math.round(shape.y - item.height / 2);
          if (x !== item.x || y !== item.y) latest.current.onEditObject(item.id, { x, y });
          selectObject(item.id, false);
        };
        shape.cursor = 'grabbing';
        startGesture(event, 'object', canMove, move, finish, () => {
          shape.position.copyFrom(origin); shape.cursor = 'grab';
        }, new Set([item.id]));
      };
      shape.on('pointerdown', startMove);
      if (!editable) return true;
      const resize = new Graphics().rect(-6, -6, 12, 12).fill({ color: 0xf3c78b })
        .stroke({ color: 0x342a24, width: 1 });
      resize.position.set(item.width / 2, item.height / 2);
      resize.eventMode = 'static';
      resize.cursor = 'nwse-resize';
      resize.hitArea = { contains(x, y) {
        const radius = Math.max(6, 10 / camera.scale.x);
        return Math.abs(x) <= Math.min(radius, Math.max(6, item.width / 4)) &&
          Math.abs(y) <= Math.min(radius, Math.max(6, item.height / 4));
      } };
      const startResize = (event: FederatedPointerEvent) => {
        if (event.button !== 0 || !toolsIdle()) return;
        event.stopPropagation();
        const move = (incoming: FederatedPointerEvent) => {
          const point = resizeSpace.toLocal(incoming.global);
          resize.position.set(Math.max(4, point.x), Math.max(4, point.y));
        };
        const finish = (incoming: FederatedPointerEvent) => {
          const point = resizeSpace.toLocal(incoming.global);
          const width = Math.max(8, Math.min(16384, Math.round(point.x * 2)));
          const height = Math.max(8, Math.min(16384, Math.round(point.y * 2)));
          if (width === item.width && height === item.height) return;
          const x = Math.round(shape.x - width / 2);
          const y = Math.round(shape.y - height / 2);
          const points = (item.kind === 'LINE' || item.kind === 'FREEHAND') && item.points
            ? item.points.map((point) => ({ x: point.x * width / item.width, y: point.y * height / item.height }))
            : undefined;
          latest.current.onEditObject(item.id, { x, y, width, height, ...(points ? { points } : {}) });
          selectObject(item.id, false);
        };
        const origin = resize.position.clone();
        startGesture(event, 'object', canMove, move, finish, () => resize.position.copyFrom(origin), new Set([item.id]));
      };
      resize.on('pointerdown', startResize);
      objectGestures.set(shape, (event, inside) => {
        const point = resize.toLocal(event.global);
        if (resize.hitArea?.contains(point.x, point.y)) startResize(event);
        else if (inside) startMove(event);
      });
      resizeSpace.addChild(resize);
      return true;
    };
    const onSelectedObjectDown = (event: FederatedPointerEvent) => {
      // Keep direct manipulation on the object chosen underneath another placement.
      const state = latest.current;
      if (event.button !== 0 || !state.canManage || !toolsIdle() || isAdditive(event) || state.selectedObjectIds?.length !== 1) return;
      const id = state.selectedObjectIds[0];
      const item = state.objects.find(object => object.id === id);
      if (!item || !state.canEditObject(item)) return;
      const shape = decorations.get(item.id)?.graphic ?? objectsDisplay.children.find(child => child.label === item.id);
      if (!shape || event.composedPath().includes(shape)) return;
      const inside = includesObjectPoint(item, world.toLocal(event.global));
      objectGestures.get(shape)?.(event, inside);
    };
    const redrawObjects = () => {
      const captured = gesture?.kind === 'object' ? objectsDisplay.children.find(child => gesture?.capturedIds?.has(child.label)) : undefined;
      if (captured && objectTexturesChanged) deferredObjectTexture = true;
      for (const child of [...objectsDisplay.children]) if (child !== captured) child.destroy({ children: true });
      const colorOf = (value: string | null) => Number.parseInt((value ?? '#c8794a').slice(1), 16) || 0xc8794a;
      for (const item of latest.current.objects.toSorted((a, b) => (latest.current.layerSortOrder[a.layerId] ?? 0) - (latest.current.layerSortOrder[b.layerId] ?? 0) || a.zIndex - b.zIndex || a.y - b.y || a.x - b.x)) {
        if (item.mapAppearance || !item.visible && !latest.current.canManage) continue;
        if (captured?.label === item.id) {
          objectsDisplay.setChildIndex(captured, objectsDisplay.children.length - 1);
          continue;
        }
        const alpha = item.opacity * (item.visible ? 1 : 0.35);
        const color = colorOf(item.color);
        const shape = new Graphics(); shape.label = item.id; shape.position.set(item.x + item.width / 2, item.y + item.height / 2); shape.rotation = item.rotation * Math.PI / 180; shape.alpha = alpha;
        if (item.kind.startsWith('AREA_')) {
          const w=item.width/2,h=item.height/2,r=Math.min(w,h);
          if(item.kind==='AREA_CIRCLE')shape.circle(0,0,r);
          else if(item.kind==='AREA_CONE')shape.poly([-w,0,w,-h,w,h]);
          else if(item.kind==='AREA_SQUARE')shape.rect(-r,-r,2*r,2*r);
          else shape.rect(-w,-h,2*w,2*h);
          shape.fill({color,alpha:.22}).stroke({color,width:2});
        } else if (item.kind === 'RECTANGLE') shape.rect(-item.width / 2, -item.height / 2, item.width, item.height).fill({ color }).stroke({ color, alpha: Math.min(alpha + 0.2, 1), width: item.strokeWidth ?? 1 });
        else if (item.kind === 'ELLIPSE') shape.ellipse(0, 0, item.width / 2, item.height / 2).fill({ color }).stroke({ color, alpha: Math.min(alpha + 0.2, 1), width: item.strokeWidth ?? 1 });
        else if ((item.kind === 'LINE' || item.kind === 'FREEHAND') && item.points?.length) {
          shape.moveTo(item.points[0]!.x - item.width / 2, item.points[0]!.y - item.height / 2);
          for (const point of item.points.slice(1)) shape.lineTo(point.x - item.width / 2, point.y - item.height / 2);
          shape.stroke({ color, alpha: 1, width: item.strokeWidth ?? 2 });
        } else if (item.kind === 'IMAGE' && item.assetId) {
          const texture = objectTextures.get(item.assetId);
          if (texture) {
            const image = new Sprite(texture); image.anchor.set(0.5); image.width = item.width; image.height = item.height; shape.addChild(image);
          } else {
            shape.rect(-item.width / 2, -item.height / 2, item.width, item.height).fill({ color, alpha: 0.22 }).stroke({ color, alpha: 1, width: 1 });
            if (!pendingObjectTextures.has(item.assetId)) {
              pendingObjectTextures.add(item.assetId);
              const assetId = item.assetId;
              void loadTexture(`${latest.current.assetBase ?? '/api/assets'}/${assetId}`).then((texture) => {
                if (cancelled || !latest.current.objects.some((current) => current.id === item.id && current.assetId === assetId && (current.visible || latest.current.canManage))) {
                  pendingObjectTextures.delete(assetId);
                  releaseUnusedAssetTextures();
                  return;
                }
                objectTextures.set(assetId, texture);
                pendingObjectTextures.delete(assetId);
                objectTexturesChanged = true;
                update();
              }).catch(() => { pendingObjectTextures.delete(assetId); releaseUnusedAssetTextures(); });
            }
          }
        } else if (item.kind === 'TEXT' && item.text) {
          const label = new Text({ text: item.text, style: { fontFamily: 'Arial', fontSize: Math.min(48, Math.max(12, item.height * 0.42)), fill: color, align: 'center', wordWrap: true, wordWrapWidth: Math.max(8, item.width - 12) } });
          label.anchor.set(0.5); shape.addChild(label);
        }
        else continue;
        bindObjectInteraction(item, shape);
        objectsDisplay.addChild(shape);
      }
    };
    const redrawMap = async () => {
      const revision = ++backgroundRevision;
      pendingMap = undefined;
      mapLayer.removeChildren().forEach((child) => child.destroy({ children: true }));
      const sourceUrl = latest.current.backgroundUrl;
      if (!sourceUrl) return;
      try {
        const texture = await loadTexture(sourceUrl);
        if (cancelled || revision !== backgroundRevision) { releaseUnusedAssetTextures(); return; }
        const image = new Sprite(texture); image.width = latest.current.sceneWidth; image.height = latest.current.sceneHeight;
        mapLayer.addChild(image);
        pendingMap = { revision, url: sourceUrl };
        if (sourceUrl.startsWith('blob:') && window.__everdoorFogTiming) {
          fogReadyForFrame = revision;
          reportFogPhase('texture-ready');
        }
        requestFrame();
      } catch {
        if (!cancelled && revision === backgroundRevision) latest.current.onBackgroundStatus?.(sourceUrl, 'error');
        releaseUnusedAssetTextures();
      }
    };
    const redrawDecoration = () => {
      const { projection = 'TOP_DOWN', buildingView = 'auto', viewAsUserId, canManage, selectedTokenIds, tokens, gridSize, objects } = latest.current;
      const depth = projection === 'DIMETRIC';
      const focus = tokens.filter(token => canManage ? selectedTokenIds.includes(token.id) : token.ownerUserId === viewAsUserId)
        .map(token => ({ x: token.x * gridSize, y: token.y * gridSize }));
      const items = objects.filter(item => item.mapAppearance && (item.visible || canManage));
      const roofs = buildingView === 'whole' ? [] : occupiedRoofs(items, focus);
      const ids = new Set(items.map(item => item.id));
      for (const [id, entry] of decorations) {
        if (ids.has(id)) continue;
        entry.graphic.destroy({ children: true, context: true });
        decorations.delete(id);
      }
      let visibleRoofs = 0;
      for (const item of items) {
        const art = item.mapAppearance!;
        const key = JSON.stringify([projection, art.asset, art.finish, art.elevation, art.flipX, art.flipY, art.anchorX, art.anchorY,
          item.width, item.height, item.rotation, item.version, art.roof, canManage, latest.current.canEditObject(item), latest.current.selectedObjectIds?.includes(item.id)]);
        const image = art.roof ? undefined : art.image ?? mapDecorationImage(art.asset, art.finish, projection);
        let entry = decorations.get(item.id);
        if (entry && gesture?.kind === 'object' && gesture.capturedIds?.has(item.id)) continue;
        if (entry?.key !== key || entry.image !== image) {
          entry?.graphic.destroy({ children: true, context: true });
          const graphic = new Container();
          graphic.label = item.id;
          const artwork = new Container({ eventMode: 'none' });
          const hitSpace = new Container();
          hitSpace.rotation = item.rotation * Math.PI / 180;
          graphic.addChild(artwork, hitSpace);
          if (art.roof) {
            const cx = item.x + item.width / 2, cy = item.y + item.height / 2;
            const shift = (p: ScenePoint) => ({ x: p.x - cx, y: p.y - cy });
            const shifted = { ...art.roof, contour: art.roof.contour.map(shift),
              ...(art.roof.walls && { walls: art.roof.walls.map(wall => ({ ...wall, contour: wall.contour.map(shift) })) }) };
            artwork.addChild(new Graphics().svg('<svg xmlns="http://www.w3.org/2000/svg">' + mapRoofArtwork(shifted, projection) + '</svg>'));
          } else if (image) {
            const frame = mapImageFrame(projection, item.width, item.height, art.elevation, item.rotation, art);
            void loadTexture(image).then((texture: Texture) => {
              if (cancelled || graphic.destroyed || decorations.get(item.id)?.graphic !== graphic) return;
              const sprite = new Sprite(texture);
              sprite.anchor.set(frame.anchorX, frame.anchorY);
              sprite.width = frame.width;
              sprite.height = frame.height;
              sprite.scale.x *= art.flipX ? -1 : 1;
              sprite.scale.y *= art.flipY ? -1 : 1;
              sprite.angle = frame.rotation;
              sprite.y = frame.centerY;
              artwork.addChild(sprite);
              requestFrame();
            }).catch(() => {}).finally(releaseUnusedAssetTextures);
          } else {
            artwork.addChild(new Graphics().svg(mapPropArtwork(art.asset, projection, item.width, item.height, art.elevation, item.rotation, art)));
          }
          graphic.eventMode = 'none';
          if (depth) artwork.setFromMatrix(new Matrix(.5, -.5, 1, 1, 0, 0));
          if (bindObjectInteraction(item, graphic, hitSpace)) {
            const footprint = new Rectangle(-item.width / 2, -item.height / 2, item.width, item.height);
            graphic.hitArea = { contains(x, y) {
              const screen = graphic.toGlobal({ x, y });
              const point = hitSpace.toLocal(screen);
              if (footprint.contains(point.x, point.y)) return true;
              if (!artwork.children.length) return false;
              const bounds = artwork.getBounds();
              return screen.x >= bounds.minX && screen.x <= bounds.maxX && screen.y >= bounds.minY && screen.y <= bounds.maxY;
            } };
          }
          pieces.addChild(graphic);
          entry = { graphic, artwork, key, image };
          decorations.set(item.id, entry);
        }
        const centerX = item.x + item.width / 2, centerY = item.y + item.height / 2;
        const graphic = entry.graphic;
        graphic.position.set(centerX, centerY);
        graphic.zIndex = depth ? centerX + centerY + item.zIndex : -5000 + item.zIndex;
        const hideRoof = (buildingView === 'interior' || buildingView === 'roof-off') && art.asset === 'roof';
        const opacity = hideRoof ? 0 : buildingView === 'whole' || buildingView === 'roof-off' ? 1 : decorationOpacity(item, focus, projection, roofs);
        graphic.alpha = opacity * item.opacity * (item.visible ? 1 : .35);
        graphic.visible = graphic.alpha > 0;
        if (graphic.visible && art.roof) visibleRoofs++;
      }
      if (host.current) host.current.dataset.visibleRoofs = String(visibleRoofs);
      pieces.sortableChildren = depth || items.length > 0;
    };
    const redrawTokens = () => {
      const { tokens, gridSize: size } = latest.current;
      const present = new Set(tokens.map(({ id }) => id));
      for (const [id, { node }] of tokenNodes) {
        if (present.has(id)) continue;
        node.destroy({ children: true });
        tokenNodes.delete(id);
      }
      tokens.toSorted((a, b) => a.zIndex - b.zIndex || a.y - b.y || a.x - b.x).forEach((token, index) => {
        const tokenId = token.id;
        const dimetric = latest.current.projection === 'DIMETRIC';
        const key = JSON.stringify([dimetric, size, token.width, token.height, token.color, token.borderColor, token.imageAssetId, token.showName, token.name, token.resources,token.marker,token.auraRadius]);
        const currentTexture = token.imageAssetId ? tokenTextures.get(token.imageAssetId) : undefined;
        const entry = tokenNodes.get(tokenId);
        if (entry?.key === key && entry.texture === currentTexture) {
          const { node } = entry;
          entry.halo.visible = latest.current.selectedTokenIds.includes(tokenId);
          const dragging = (gesture?.kind === 'token' && gesture.capturedIds?.has(tokenId));
          if (!dragging) node.position.set(token.x * size, token.y * size);
          node.rotation = token.rotation * Math.PI / 180;
          node.alpha = token.opacity;
          node.zIndex = latest.current.projection === 'DIMETRIC' ? node.x + node.y + token.zIndex : index;
          if (!dragging) node.cursor = latest.current.canEdit(token) && !token.locked ? 'grab' : 'default';
          if (!pieces.sortableChildren && pieces.children[index] !== node) pieces.setChildIndex(node, index);
          return;
        }
        // A refresh may replace the array with an identical server projection mid-drag.
        // Cancel only if a captured display node must actually be replaced.
        if (entry && (gesture?.kind === 'token' && gesture.capturedIds?.has(tokenId))) cancelGesture();
        entry?.node.destroy({ children: true });
        const node = new Container(); node.position.set(token.x * size, token.y * size); node.rotation = token.rotation * Math.PI / 180; node.alpha = token.opacity;
        node.zIndex = latest.current.projection === 'DIMETRIC' ? node.x + node.y + token.zIndex : index;
        const width = size * token.width; const height = size * token.height;
        if(token.auraRadius){
          const radius=token.auraRadius*size;
          const aura=new Graphics().circle(0,0,radius).fill({color:token.color,alpha:.09}).stroke({color:token.color,alpha:.55,width:1});
          aura.eventMode='none';node.addChild(aura);
          node.hitArea=new Ellipse(0,0,width/2,height/2);
        }
        if(token.marker){
          const badge=new Text({text:token.marker,style:{fontFamily:'Arial',fontSize:Math.max(11,size*.22),fill:0xffe6ae,stroke:{color:0x241d19,width:3}}});
          badge.anchor.set(.5,1);badge.y=-height*.47;node.addChild(badge);
        }
        const halo = new Graphics().ellipse(0, 0, width * .50, height * .50)
          .stroke({ color: 0x23170e, alpha: .9, width: Math.max(3, size * .08) })
          .ellipse(0, 0, width * .50, height * .50).stroke({ color: 0xffdd94, width: Math.max(1.5, size * .035) });
        halo.visible = latest.current.selectedTokenIds.includes(tokenId);
        node.addChild(halo);
        node.addChild(new Graphics({ eventMode: 'none' }).ellipse(0, 0, width * .43, height * .43)
          .stroke({ color: 0x121a19, alpha: .9, width: Math.max(2, size * .065) }));
        const disc = new Graphics().ellipse(0, 0, width * 0.42, height * 0.42).fill(token.color).stroke({ color: Number.parseInt(token.borderColor.slice(1), 16), alpha: 0.9, width: Math.max(1, size * 0.04) });
        node.addChild(disc);
        if (token.imageAssetId) {
          const imageUrl = `${latest.current.assetBase ?? '/api/assets'}/${token.imageAssetId}`;
          const texture = tokenTextures.get(token.imageAssetId);
          if (texture) {
            const mask = new Graphics().ellipse(0, 0, width * 0.42, height * 0.42).fill({ color: 0xffffff });
            const portrait = new Sprite(texture); portrait.anchor.set(0.5); portrait.width = width * 0.84; portrait.height = height * 0.84; portrait.mask = mask; node.addChild(portrait, mask);
          } else if (!pendingTokenTextures.has(token.imageAssetId)) {
            pendingTokenTextures.add(token.imageAssetId);
            void loadTexture(imageUrl).then((loaded) => {
              if (cancelled || !latest.current.tokens.some((current) => current.imageAssetId === token.imageAssetId)) {
                pendingTokenTextures.delete(token.imageAssetId!);
                releaseUnusedAssetTextures();
                return;
              }
              tokenTextures.set(token.imageAssetId!, loaded);
              pendingTokenTextures.delete(token.imageAssetId!);
              tokenTexturesChanged = true;
              update();
            }).catch(() => { pendingTokenTextures.delete(token.imageAssetId!); releaseUnusedAssetTextures(); });
          }
        }
        const border = new Graphics().ellipse(0, 0, width * 0.42, height * 0.42).stroke({ color: Number.parseInt(token.borderColor.slice(1), 16), alpha: 0.9, width: Math.max(1, size * 0.04) }); node.addChild(border);
        const captionAnchor = new Container({ eventMode: 'none' });
        if (dimetric) captionAnchor.setFromMatrix(new Matrix(.5, -.5, 1, 1, 0, 0));
        captionAnchor.y = height * .45;
        const captions = new Container({ eventMode: 'none' });
        const captionSize = Math.max(11, size * 0.25);
        sizeTokenCaption(captions, captionSize);
        captionAnchor.addChild(captions);
        node.addChild(captionAnchor);
        if (token.showName) {
          const label = new Text({ text: token.name, style: { fontFamily: 'Arial', fontSize: captionSize, fill: 0xfff3d9, stroke: { color: 0x211c18, width: 3 }, align: 'center' } });
          label.anchor.set(0.5, 0); captions.addChild(label);
        }
        const resourceText = token.resources.flatMap(resource => resource && resource.maximum > 0
          ? [`${resource.label} ${resource.current}/${resource.maximum}`] : []).join(' · ');
        if (resourceText) {
          const resourceLabel = new Text({ text: resourceText, style: { fontFamily: 'Arial', fontSize: Math.max(8, size * 0.16), fill: 0xffe6bc, stroke: { color: 0x211c18, width: 2 }, align: 'center' } });
          resourceLabel.anchor.set(0.5, 0); resourceLabel.y = Math.max(10, size * 0.24); captions.addChild(resourceLabel);
        }
        node.eventMode = 'static'; node.cursor = latest.current.canEdit(token) && !token.locked ? 'grab' : 'default';
        node.on('pointerdown', (event) => {
          if (event.button !== 0 || !toolsIdle()) return;
          const token = latest.current.tokens.find((item) => item.id === tokenId);
          if (!token) return;
          const state = latest.current;
          if (state.aimAt) { event.stopPropagation(); state.aimAt(token.id); return; }
          if (state.canManage && isAdditive(event)) {
            event.stopPropagation();
            state.onSelectTokens(state.selectedTokenIds.includes(token.id)
              ? state.selectedTokenIds.filter(id => id !== token.id) : [...state.selectedTokenIds, token.id].slice(-50));
            return;
          }
          if (!state.canEdit(token) || token.locked) {
            if (state.canManage) { event.stopPropagation(); state.onSelectObjects?.([]); state.onSelectTokens([token.id]); }
            return;
          }
          event.stopPropagation(); node.cursor = 'grabbing';
          const start = world.toLocal(event.global); const origin = node.position.clone();
          const groupTokens = latest.current.canManage && latest.current.selectedTokenIds.includes(token.id) ? latest.current.tokens.filter((item) => latest.current.selectedTokenIds.includes(item.id) && latest.current.canEdit(item) && !item.locked) : [];
          const groupNodes = groupTokens.length > 1 ? [...pieces.children].filter((child) => groupTokens.some((item) => item.id === (child as Container).label)) as Container[] : [];
          const groupOrigins = groupNodes.map((child) => child.position.clone());
          const movable = () => (groupNodes.length > 1 ? groupTokens : [token]).every((original) =>
            latest.current.tokens.some((current) => current.id === original.id && current.version === original.version
              && !current.locked && latest.current.canEdit(current))) && !latest.current.pointerActive && !latest.current.geometry;
          const move = (moveEvent: typeof event) => { const point = world.toLocal(moveEvent.global); const dx = point.x - start.x; const dy = point.y - start.y; node.position.set(origin.x + dx, origin.y + dy); groupNodes.forEach((child, index) => child.position.set(groupOrigins[index]!.x + dx, groupOrigins[index]!.y + dy)); };
          const up = (finishEvent: typeof event) => {
            move(finishEvent);
            const { gridSize: cellSize, snapToGrid: snap } = latest.current;
            const x = node.x / cellSize; const y = node.y / cellSize;
            const nextX = snap ? Math.round(x) : Number(x.toFixed(2)); const nextY = snap ? Math.round(y) : Number(y.toFixed(2));
            if (groupTokens.length > 1) { const deltaX = (snap ? Math.round(nextX - token.x) : Number((nextX - token.x).toFixed(2))); const deltaY = (snap ? Math.round(nextY - token.y) : Number((nextY - token.y).toFixed(2))); if (deltaX || deltaY) latest.current.onMoveGroup(groupTokens.map((item) => item.id), deltaX, deltaY); }
            else if (nextX !== token.x || nextY !== token.y) latest.current.onMove(token, nextX, nextY);
            if (groupTokens.length < 2) {
              latest.current.onSelectObjects?.([]);
              latest.current.onSelectTokens([token.id]);
            }
          };
          startGesture(event, 'token', movable, move, up, () => {
            node.cursor = 'grab'; node.position.copyFrom(origin);
            groupNodes.forEach((child, index) => child.position.copyFrom(groupOrigins[index]!));
          }, new Set(groupTokens.length > 1 ? groupTokens.map(item => item.id) : [token.id]));
        });
        node.label = token.id;
        if (pieces.sortableChildren) pieces.addChild(node);
        else pieces.addChildAt(node, index);
        tokenNodes.set(tokenId, { node, halo, captions, captionSize, key, texture: currentTexture });
      });
    };
    const rulerPoints: Array<{ x: number; y: number }> = [];
    type SharedPointer = { pointerId: string; sceneId: string; displayName: string; x: number; y: number };
    const remotePointers = new Map<string, SharedPointer>();
    const pointerTimers = new Map<string, ReturnType<typeof setTimeout>>();
    const clearRemotePointers = () => {
      for (const timer of pointerTimers.values()) clearTimeout(timer);
      pointerTimers.clear(); remotePointers.clear(); pointerDisplay.removeChildren().forEach((child) => child.destroy({ children: true }));
    };
    const redrawPointers = () => {
      pointerDisplay.removeChildren().forEach((child) => child.destroy({ children: true }));
      for (const pointer of remotePointers.values()) {
        const marker = new Container(); marker.position.set(pointer.x, pointer.y);
        const crosshair = new Graphics().circle(0, 0, 9).stroke({ color: 0xf3c78b, width: 2 }).moveTo(-13, 0).lineTo(13, 0).moveTo(0, -13).lineTo(0, 13).stroke({ color: 0xf3c78b, width: 2 });
        const label = new Text({ text: pointer.displayName, style: { fontFamily: 'Arial', fontSize: 12, fill: 0xf3c78b, stroke: { color: 0x222421, width: 3 } } });
        label.position.set(12, -8); marker.addChild(crosshair, label); pointerDisplay.addChild(marker);
      }
      requestFrame();
    };
    const receiveSharedPointer = (event: Event) => {
      const pointer = (event as CustomEvent<SharedPointer>).detail;
      if (!pointer || pointer.sceneId !== latest.current.sceneId) return;
      remotePointers.set(pointer.pointerId, pointer);
      const previous = pointerTimers.get(pointer.pointerId); if (previous) clearTimeout(previous);
      pointerTimers.set(pointer.pointerId, setTimeout(() => { pointerTimers.delete(pointer.pointerId); remotePointers.delete(pointer.pointerId); redrawPointers(); }, 1600));
      redrawPointers();
    };
    const clearSelectionBox = () => { selectionDisplay.clear(); };
    const redrawRuler = () => {
      rulerDisplay.removeChildren().forEach((child) => child.destroy({ children: true }));
      if (!latest.current.rulerActive || rulerPoints.length === 0) return;
      const line = new Graphics().moveTo(rulerPoints[0]!.x, rulerPoints[0]!.y);
      for (const point of rulerPoints.slice(1)) line.lineTo(point.x, point.y);
      line.stroke({ color: 0xf3c78b, width: 2 / camera.scale.x });
      rulerDisplay.addChild(line);
      const last = rulerPoints[rulerPoints.length - 1]!;
      const distance = measureSceneDistance(rulerPoints, latest.current.gridSize, latest.current.unitsPerCell);
      const label = new Text({ text: `${distance.toFixed(1)} ${latest.current.unitLabel}`, style: { fontFamily: 'Arial', fontSize: 16 / camera.scale.x, fill: 0xf3c78b, stroke: { color: 0x222421, width: 4 / camera.scale.x } } });
      label.anchor.set(0.5, 1);
      label.position.set(last.x, last.y - 8 / camera.scale.x);
      rulerDisplay.addChild(label);
    };
    refresh = () => {
      const props = latest.current;
      const prior = priorProps;
      const sceneChanged = props.sceneId !== previousSceneId;
      if (gesture && (!gesture.valid() || sceneChanged || props.projection !== prior?.projection || props.gridSize !== prior?.gridSize)) cancelGesture();
      if (sceneChanged) {
        previousSceneId = props.sceneId;
        rulerPoints.length = 0;
        clearSelectionBox();
        clearRemotePointers();
        for (const { node } of tokenNodes.values()) node.destroy({ children: true });
        tokenNodes.clear();
      }
      if(sceneChanged||props.tokens!==prior?.tokens||props.stealthZones!==prior?.stealthZones){
        cones.clear();
        for(const guard of props.stealthZones??[]){
          if(!props.tokens.some(t=>t.id===guard.id))continue;
          if(guard.outer.length>5)cones.poly(guard.outer).fill({color:0xff9d36,alpha:.24}).stroke({color:0xffbf63,alpha:.9,width:2});
          if(guard.inner.length>5)cones.poly(guard.inner).fill({color:0xff303c,alpha:.42}).stroke({color:0xff5d47,alpha:.85,width:2});
        }
        requestFrame();
      }
      const projectionChanged = sceneChanged || props.projection !== prior?.projection;
      if (projectionChanged) world.setFromMatrix(props.projection === 'DIMETRIC' ? new Matrix(1, .5, -1, .5, 0, 0) : Matrix.IDENTITY);
      if (projectionChanged || props.objects !== prior?.objects || props.tokens !== prior?.tokens || props.gridSize !== prior?.gridSize ||
        props.selectedObjectIds !== prior?.selectedObjectIds || props.canEditObject !== prior?.canEditObject ||
        props.selectedTokenIds !== prior?.selectedTokenIds || props.viewAsUserId !== prior?.viewAsUserId || props.canManage !== prior?.canManage || props.buildingView !== prior?.buildingView) redrawDecoration();
      const floorKey = props.sceneId + ':' + props.focusFloorToken;
      if (props.focusFloorToken && floorKey !== focusedFloor.current && props.tokens.some(token => token.id === props.focusFloorToken)) {
        focusedFloor.current = floorKey;
        runCameraAction.current('token');
      }
      const cameraChanged = projectionChanged || props.cameraX !== prior?.cameraX || props.cameraY !== prior?.cameraY || props.cameraZoom !== prior?.cameraZoom;
      const scopeChanged = props.interactionScope !== prior?.interactionScope;
      if ((scopeChanged || cameraChanged) && !(scopeChanged && recalledCamera())) restoreCamera();
      if (props.geometry?.mode !== prior?.geometry?.mode) obstaclePreview.clear();
      if (props.geometry?.groupPreview !== prior?.geometry?.groupPreview) drawWallGroup(props.geometry?.groupPreview ?? []);
      if (sceneChanged || props.geometry?.obstacles !== prior?.geometry?.obstacles) {
        drawObstacles(obstacleDisplay, props.geometry?.obstacles ?? []);
      }
      if (cameraChanged || props.geometry?.selectedId !== prior?.geometry?.selectedId || props.geometry?.obstacles !== prior?.geometry?.obstacles) {
        redrawObstacleHandles();
      }
      if (cameraChanged || props.lighting !== prior?.lighting || (props.lighting && props.tokens !== prior?.tokens)) redrawLights();
      if (!props.rulerActive) rulerPoints.length = 0;
      if (!props.selectionMode) clearSelectionBox();

      const sizeChanged = props.sceneWidth !== prior?.sceneWidth || props.sceneHeight !== prior?.sceneHeight;
      const gridChanged = sceneChanged || sizeChanged || props.gridSize !== prior?.gridSize
        || props.gridColor !== prior?.gridColor || props.gridOpacity !== prior?.gridOpacity || props.gridEnabled !== prior?.gridEnabled
        || props.gridOffsetX !== prior?.gridOffsetX || props.gridOffsetY !== prior?.gridOffsetY
        || props.gridPreviewSize !== prior?.gridPreviewSize || props.gridPreviewOffsetX !== prior?.gridPreviewOffsetX
        || props.gridPreviewOffsetY !== prior?.gridPreviewOffsetY;
      if (gridChanged) redrawGrid();
      if (gridChanged || props.rulerActive !== prior?.rulerActive || props.unitsPerCell !== prior?.unitsPerCell || props.unitLabel !== prior?.unitLabel) redrawRuler();
      if (props.objects !== prior?.objects || props.selectedObjectIds !== prior?.selectedObjectIds || props.canEditObject !== prior?.canEditObject || props.layerSortOrder !== prior?.layerSortOrder
        || props.canManage !== prior?.canManage || objectTexturesChanged || sceneChanged) {
        redrawObjects();
      }
      if (projectionChanged || props.tokens !== prior?.tokens || props.canManage !== prior?.canManage || props.canEdit !== prior?.canEdit
        || props.selectedTokenIds !== prior?.selectedTokenIds || props.gridSize !== prior?.gridSize || tokenTexturesChanged || sceneChanged) {
        redrawTokens();
      }
      if (sceneChanged || props.backgroundUrl !== prior?.backgroundUrl || sizeChanged) void redrawMap();
      objectTexturesChanged = false;
      tokenTexturesChanged = false;
      priorProps = props;
      releaseUnusedAssetTextures();
    };
    const focusCamera=(e:Event)=>{const s=(e as CustomEvent).detail;if(s?.id===latest.current.sceneId){restoreCamera(s);rememberCamera();redrawObstacleHandles();redrawLights();requestFrame();}};
    const fit = () => {
      if (host.current && (app.screen.width !== host.current.clientWidth || app.screen.height !== host.current.clientHeight)) app.resize();
      fitScene(); rememberCamera(); redrawObstacleHandles(); redrawLights(); requestFrame();
    };
    const lightGrip = ({ position, radius }: SceneLight) => ({ x: position.x + radius, y: position.y });
    const usableLight = (light: SceneLight) => Number.isFinite(light.position.x + light.position.y + light.radius) && light.radius >= 16;
    function displayLight(light: SceneLight) {
      if (!light.tokenId) return light;
      const { tokens, gridSize } = latest.current;
      const token = tokens.find(({ id }) => id === light.tokenId);
      return token ? { ...light, position: { x: token.x * gridSize, y: token.y * gridSize } } : light;
    }
    function redrawLights(preview?: SceneLight) {
      lightDisplay.clear();
      const { lighting, canManage } = latest.current;
      if (!canManage || !lighting) return;
      const unit = 1 / camera.scale.x;
      for (const zone of lighting.vision?.zones ?? []) {
        const color = zone.effect === 'MAGICAL_DARKNESS' ? 0xb68aea : 0x7d9de0;
        lightDisplay.circle(zone.position.x, zone.position.y, zone.radius).fill({ color, alpha: .14 })
          .stroke({ color, width: (zone.id === lighting.selectedAreaId ? 3 : 1.5) * unit });
      }
      for (const area of lighting.vision?.fogAreas ?? []) {
        const color = area.effect === 'HIDE' ? 0x97a7d1 : 0x89d7aa;
        lightDisplay.rect(area.position.x, area.position.y, area.width, area.height).fill({ color, alpha: .12 })
          .stroke({ color, width: (area.id === lighting.selectedAreaId ? 3 : 1.5) * unit });
      }
      if (lighting.areaAnchor) {
        lightDisplay.circle(lighting.areaAnchor.x, lighting.areaAnchor.y, 6 * unit).fill({ color: 0xf3cb83 })
          .stroke({ color: 0x24251e, width: 2 * unit });
      }
      for (const original of lighting.lights) {
        const light = preview?.id === original.id ? preview : displayLight(original);
        if (!usableLight(light)) continue;
        const { position: { x, y }, radius, enabled, tint, intensity, id } = light;
        const color = enabled === false ? 0x92978e : Number.parseInt(tint.slice(1), 16);
        const selected = id === (preview?.id ?? lighting.selectedId) || id === lighting.selectedAreaId;
        if (selected) {
          if (light.cone) {
            const start = (light.cone.heading - light.cone.spread / 2) * Math.PI / 180;
            const end = (light.cone.heading + light.cone.spread / 2) * Math.PI / 180;
            lightDisplay.moveTo(x, y).arc(x, y, radius, start, end).closePath();
          } else lightDisplay.circle(x, y, radius);
          lightDisplay.fill({ color, alpha: enabled === false ? .04 : .06 + .12 * intensity }).stroke({ color, width: 2 * unit });
          const grip = lightGrip(light);
          lightDisplay.moveTo(x, y).lineTo(grip.x, grip.y).stroke({ color, width: unit, alpha: .8 })
            .circle(grip.x, grip.y, 6 * unit).fill({ color }).stroke({ color: 0x23201c, width: 2 * unit });
        }
        lightDisplay.circle(x, y, 7 * unit).fill({ color }).stroke({ color: selected ? 0xffffff : 0x23201c, width: 2 * unit });
      }
    }
    const onLightPress = (event: FederatedPointerEvent) => {
      const { lighting, canManage, sceneWidth, sceneHeight } = latest.current;
      if (!canManage || !lighting || event.button !== 0) return;
      const raw = world.toLocal(event.global);
      const position = (point: ScenePoint) => normalizeScenePoint({
        x: Math.max(0, Math.min(sceneWidth, point.x)), y: Math.max(0, Math.min(sceneHeight, point.y)),
      });
      if (lighting.placeArea) {
        if (lighting.editable && raw.x >= 0 && raw.x <= sceneWidth && raw.y >= 0 && raw.y <= sceneHeight) lighting.placeArea(position(raw));
        return;
      }
      if (lighting.placement) {
        if (lighting.editable && raw.x >= 0 && raw.x <= sceneWidth && raw.y >= 0 && raw.y <= sceneHeight) lighting.place(position(raw));
        return;
      }
      const tolerance = 11 / camera.scale.x;
      const distance = (point: ScenePoint) => Math.hypot(raw.x - point.x, raw.y - point.y);
      const visibleLights = lighting.lights.map(displayLight).filter(usableLight);
      const selected = visibleLights.find(light => light.id === lighting.selectedId);
      const resize = Boolean(selected && distance(lightGrip(selected)) < tolerance);
      const light = resize ? selected : visibleLights.filter(light => distance(light.position) < tolerance)
        .sort((a, b) => distance(a.position) - distance(b.position))[0];
      lighting.select(light?.id ?? '');
      if (!light || !lighting.editable || (light.tokenId && !resize)) return;
      const next = (incoming: FederatedPointerEvent): SceneLight => {
        const point = world.toLocal(incoming.global);
        if (resize) {
          const radius = Math.max(16, Math.min(2048, Math.round(Math.hypot(point.x - light.position.x, point.y - light.position.y))));
          return { ...light, radius };
        }
        return { ...light, position: position({ x: light.position.x + point.x - raw.x, y: light.position.y + point.y - raw.y }) };
      };
      const valid = () => {
        const current = latest.current.lighting;
        return Boolean(latest.current.canManage && current?.editable && !current.placement && current.revision === lighting.revision &&
          current.lights.map(displayLight).some(item => item.id === light.id && item.radius === light.radius && sameScenePoint(item.position, light.position)));
      };
      const screenStart = { x: event.global.x, y: event.global.y };
      startGesture(event, 'light', valid, (update) => redrawLights(next(update)), (update) => {
        if (Math.hypot(update.global.x - screenStart.x, update.global.y - screenStart.y) < 3) return;
        const changed = next(update);
        latest.current.lighting?.edit(light.id, resize ? { radius: changed.radius,
          ...(light.brightRadius !== undefined && { brightRadius: Math.min(light.brightRadius, changed.radius) }) } : { position: changed.position });
      }, () => redrawLights());
    };
    const geometryPoint = (point: ScenePoint) => {
      const { gridEnabled, snapToGrid, gridSize, gridOffsetX, gridOffsetY, sceneWidth, sceneHeight } = latest.current;
      const snap = (value: number, offset: number) => gridEnabled && snapToGrid ? Math.round((value - offset) / gridSize) * gridSize + offset : value;
      return { x: Math.max(0, Math.min(sceneWidth, snap(point.x, gridOffsetX))), y: Math.max(0, Math.min(sceneHeight, snap(point.y, gridOffsetY))) };
    };
    const drawGeometryPreview = (segment: SceneSegment, mode: 'WALL' | 'DOOR' | 'WINDOW') => {
      const { start, end } = segment;
      const unit = 1 / camera.scale.x;
      const color = obstacleColor({ kind: mode, visibility: 'STANDARD', doorState: mode === 'DOOR' ? 'CLOSED' : null });
      obstaclePreview.clear().moveTo(start.x, start.y).lineTo(end.x, end.y)
        .stroke({ color: 0x251f1a, width: 7 * unit, cap: 'round' })
        .moveTo(start.x, start.y).lineTo(end.x, end.y).stroke({ color, width: 3 * unit, cap: 'round' });
      obstaclePreview.circle(start.x, start.y, 5 * unit).fill({ color })
        .circle(end.x, end.y, 4 * unit).stroke({ color, width: 2 * unit });
    };
    function drawWallGroup(segments: MovedWallSegment[]) {
      obstaclePreview.clear();
      const unit = 1 / camera.scale.x;
      for (const { start, end, kind } of segments) {
        const color = obstacleColor({ kind, visibility: 'STANDARD', doorState: kind === 'DOOR' ? 'CLOSED' : null });
        obstaclePreview.moveTo(start.x, start.y).lineTo(end.x, end.y)
          .stroke({ color: 0x251f1a, width: 9 * unit, cap: 'round', alpha: 0.8 })
          .moveTo(start.x, start.y).lineTo(end.x, end.y).stroke({ color, width: 5 * unit, cap: 'round', alpha: 0.85 });
      }
    }
    const activeGeometryAnchor = () => {
      const { geometry, interactionScope } = latest.current;
      if (geometryAnchor && geometry?.editable && geometry.mode === geometryAnchor.mode && geometryAnchor.scope === interactionScope) return geometryAnchor;
      clearGeometryAnchor();
    };
    const openingWallAt = (point: ScenePoint) => {
      const { geometry } = latest.current;
      if (!geometry?.editable || (geometry.mode !== 'DOOR' && geometry.mode !== 'WINDOW')) return;
      const wall = pickObstacle(point, geometry.obstacles, 10 / camera.scale.x);
      if (wall?.kind !== 'WALL') return;
      const { fraction } = projectOntoSegment(point, wall);
      const screenLength = Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y) * camera.scale.x;
      // The joint remains available for starting a standalone opening in an existing gap.
      if (Math.min(fraction, 1 - fraction) * screenLength > Math.min(3, screenLength * 0.15)) return wall;
    };
    const standardOpening = (wall: SceneObstacle, point: ScenePoint) => {
      const length = Math.hypot(wall.end.x - wall.start.x, wall.end.y - wall.start.y);
      const half = Math.min(0.4, latest.current.gridSize * 0.375 / length);
      const center = Math.max(half, Math.min(1 - half, projectOntoSegment(point, wall).fraction));
      return { from: Math.max(0, center - half), to: Math.min(1, center + half) };
    };
    const openingSegment = (wall: SceneObstacle, { from, to }: { from: number; to: number }): SceneSegment =>
      ({ start: pointAlongSegment(wall, from), end: pointAlongSegment(wall, to) });
    const clearHover = () => {
      if (gesture || geometryAnchor || latest.current.geometry?.groupPreview) return;
      obstaclePreview.clear();
      requestFrame();
    };
    const onGeometryHover = (event: FederatedPointerEvent) => {
      if (gesture) return;
      const raw = world.toLocal(event.global);
      const anchor = activeGeometryAnchor();
      if (anchor) drawGeometryPreview({ start: anchor.point, end: geometryPoint(raw) }, anchor.mode);
      else {
        const mode = latest.current.geometry?.mode;
        if (mode !== 'DOOR' && mode !== 'WINDOW') return;
        const wall = openingWallAt(raw);
        if (wall) drawGeometryPreview(openingSegment(wall, standardOpening(wall, raw)), mode);
        else obstaclePreview.clear();
      }
      requestFrame();
    };
    const onGeometryStart = (event: FederatedPointerEvent) => {
      const { geometry, sceneWidth, sceneHeight } = latest.current;
      if (!geometry?.editable || event.button !== 0 || latest.current.onPlaceAt) return;
      const raw = world.toLocal(event.global);
      const tolerance = 10 / camera.scale.x;
      const selected = geometry.obstacles.find(({ id }) => id === geometry.selectedId);
      const handleRadius = selected ? Math.min(8 / camera.scale.x,
        Math.hypot(selected.start.x - selected.end.x, selected.start.y - selected.end.y) / 3) : 0;
      const endpoint = geometry.mode === 'select' && selected
        ? (['start', 'end'] as const).find((key) => Math.hypot(raw.x - selected[key].x, raw.y - selected[key].y) < handleRadius) : undefined;
      const hits = geometry.mode === 'select' ? obstaclesAt(raw, geometry.obstacles, tolerance) : [];
      const selectNext = () => geometry.select(hits.length ? hits[(hits.findIndex(hit => hit.id === selected?.id) + 1) % hits.length]!.id : '');
      const dragTarget = geometry.mode === 'select' && selected && (endpoint || hits.some(hit => hit.id === selected.id)) ? selected : undefined;
      if (geometry.mode === 'select' && (!dragTarget || !geometry.editable)) { selectNext(); return; }
      if (!geometry.editable || !endpoint && (raw.x < 0 || raw.x > sceneWidth || raw.y < 0 || raw.y > sceneHeight)) return;
      const initial = geometryPoint(raw);
      const anchor = activeGeometryAnchor();
      const wall = anchor ? undefined : openingWallAt(raw);
      const from = wall ? projectOntoSegment(initial, wall).fraction : 0;
      const edited = wall ?? dragTarget;
      const screenStart = { x: event.global.x, y: event.global.y };
      const getOffset = (point: ScenePoint) => ({ x: point.x - initial.x, y: point.y - initial.y });
      const groupAt = (point: ScenePoint) => dragTarget?.kind === 'WALL' && !endpoint
        ? planWallGroupMove(dragTarget, geometry.obstacles, getOffset(point), sceneWidth, sceneHeight) : undefined;
      const getSegment = (point: ScenePoint): SceneSegment => {
        if (!dragTarget) return { start: anchor?.point ?? initial, end: point };
        if (endpoint) return { start: dragTarget.start, end: dragTarget.end, [endpoint]: point };
        const translate = (at: ScenePoint) => ({ x: at.x + point.x - initial.x, y: at.y + point.y - initial.y });
        return { start: translate(dragTarget.start), end: translate(dragTarget.end) };
      };
      const valid = () => {
        const current = latest.current.geometry;
        return Boolean(current?.editable && current.mode === geometry.mode && current.revision === geometry.revision &&
          (!edited || current.obstacles.some(({ id, version }) => id === edited.id && version === edited.version)));
      };
      startGesture(event, 'geometry', valid, (update) => {
        const point = geometryPoint(world.toLocal(update.global));
        const segment = wall ? openingSegment(wall, { from, to: projectOntoSegment(point, wall).fraction }) : getSegment(point);
        const group = groupAt(point);
        if (group && group.kind !== 'standalone') drawWallGroup(group.kind === 'ready' ? group.segments : []);
        else if (dragTarget && dragTarget.kind !== 'WALL') {
          const plan = reshapeConnectedOpening(dragTarget, segment, geometry.obstacles);
          if (plan) drawGeometryPreview(plan.segment, dragTarget.kind);
          else obstaclePreview.clear();
        } else drawGeometryPreview(segment, dragTarget?.kind ?? (geometry.mode === 'select' ? 'WALL' : geometry.mode));
      }, (update) => {
        const point = geometryPoint(world.toLocal(update.global));
        const segment = getSegment(point);
        if (dragTarget) {
          if (Math.hypot(update.global.x - screenStart.x, update.global.y - screenStart.y) < 4) { selectNext(); return; }
          const group = groupAt(point);
          if (group && group.kind !== 'standalone') {
            const offset = getOffset(point);
            if (!offset.x && !offset.y) return;
            if (group.kind === 'ready') geometry.previewGroup(dragTarget, offset, group.segments);
            else geometry.reportError(group.kind === 'bounds' ? 'GEOMETRY_OUT_OF_BOUNDS' : 'GEOMETRY_GROUP_JUNCTION');
            return;
          }
          if (isDegenerateSegment(segment) || !segmentFitsScene(segment, sceneWidth, sceneHeight)) return;
          if (!sameScenePoint(segment.start, dragTarget.start) || !sameScenePoint(segment.end, dragTarget.end)) latest.current.geometry?.move(dragTarget, segment);
        } else if (geometry.mode !== 'select') {
          const travel = Math.hypot(update.global.x - screenStart.x, update.global.y - screenStart.y);
          if (wall && (geometry.mode === 'DOOR' || geometry.mode === 'WINDOW')) {
            const range = travel < 4 ? standardOpening(wall, raw) : { from, to: projectOntoSegment(point, wall).fraction };
            if (!isDegenerateSegment(openingSegment(wall, range))) {
              latest.current.geometry?.cutOpening(wall, geometry.mode, range.from, range.to);
            }
          } else if (!anchor && travel < 4) {
            geometryAnchor = { point: initial, mode: geometry.mode, scope: latest.current.interactionScope };
          } else if (!isDegenerateSegment(segment)) {
            clearGeometryAnchor();
            latest.current.geometry?.create(geometry.mode, segment);
          }
        }
      }, () => {
        const current = activeGeometryAnchor();
        if (current) drawGeometryPreview({ start: current.point, end: current.point }, current.mode);
        else obstaclePreview.clear();
      });
    };
    const calibrationPoints: Array<{ x: number; y: number }> = [];
    const onCalibrationClick = (event: FederatedPointerEvent) => {
      if (event.button !== 0 || !latest.current.calibrationActive || latest.current.pointerActive || latest.current.geometry || latest.current.onPlaceAt) { calibrationPoints.length = 0; return; }
      const point = world.toLocal(event.global);
      calibrationPoints.push({ x: point.x, y: point.y });
      if (calibrationPoints.length === 2) {
        latest.current.onCalibrationComplete(calibrationPoints[0]!, calibrationPoints[1]!);
        calibrationPoints.length = 0;
      }
    };
    const onRulerClick = (event: FederatedPointerEvent) => {
      if (event.button !== 0 || !latest.current.rulerActive || latest.current.calibrationActive || latest.current.pointerActive || latest.current.geometry || latest.current.onPlaceAt) return;
      rulerPoints.push(world.toLocal(event.global));
      redrawRuler();
      requestFrame();
    };
    const onSelectionStart = (event: FederatedPointerEvent) => {
      if (event.button !== 0 || !latest.current.canManage || !latest.current.selectionMode || latest.current.calibrationActive ||
          latest.current.pointerActive || latest.current.geometry || latest.current.onPlaceAt) return;
      event.stopPropagation();
      const { x, y } = event.global;
      function bounds(point: ScenePoint) {
        return { left: Math.min(x, point.x), top: Math.min(y, point.y), right: Math.max(x, point.x), bottom: Math.max(y, point.y) };
      }
      const move = ({ global }: FederatedPointerEvent) => {
        const { left, top, right, bottom } = bounds(global);
        const corners = [{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }]
          .flatMap(point => { const p = world.toLocal(point); return [p.x, p.y]; });
        selectionDisplay.clear().poly(corners).fill({ color: 0xf3c78b, alpha: 0.14 }).stroke({ color: 0xf3c78b, alpha: 0.9, width: 1.5 / camera.scale.x });
      };
      const finish = ({ global }: FederatedPointerEvent) => {
        const { left, top, right, bottom } = bounds(global);
        if (right - left + bottom - top < 4) return;
        const state = latest.current;
        const includes = (x: number, y: number, width: number, height: number, rotation: number) => {
          const angle = rotation * Math.PI / 180;
          const cos = Math.cos(angle), sin = Math.sin(angle);
          const corners = [[-1,-1],[-1,1],[1,1],[1,-1]].map(([u, v]) => {
            const dx = u! * width / 2, dy = v! * height / 2;
            return world.toGlobal({ x: x + dx * cos - dy * sin, y: y + dx * sin + dy * cos });
          });
          return Math.max(...corners.map(p => p.x)) >= left && Math.min(...corners.map(p => p.x)) <= right &&
            Math.max(...corners.map(p => p.y)) >= top && Math.min(...corners.map(p => p.y)) <= bottom;
        };
        const { gridSize } = state;
        const tokens = state.tokens.filter(t => includes(t.x * gridSize, t.y * gridSize, t.width * gridSize, t.height * gridSize, t.rotation)).map(({ id }) => id);
        const objects = state.objects.filter(o => includes(o.x + o.width / 2, o.y + o.height / 2, o.width, o.height, o.rotation)).map(({ id }) => id);
        const combine = (previous: string[], selected: string[]) => [...new Set(isAdditive(event) ? [...previous, ...selected] : selected)].slice(-50);
        state.onSelectTokens(combine(state.selectedTokenIds, tokens));
        state.onSelectObjects?.(combine(state.selectedObjectIds ?? [], objects));
      };
      startGesture(event, 'selection', () => latest.current.canManage && latest.current.selectionMode && !latest.current.pointerActive, move, finish, clearSelectionBox);
    };
    const onDrawStart = (event: FederatedPointerEvent) => {
      if (event.button !== 0 || !latest.current.drawMode || latest.current.calibrationActive || latest.current.pointerActive ||
          latest.current.geometry || latest.current.onPlaceAt) return;
      event.stopPropagation();
      const points = [world.toLocal(event.global)];
      const preview = new Graphics(); world.addChild(preview);
      const redraw = () => { preview.clear().moveTo(points[0]!.x, points[0]!.y); for (const point of points.slice(1)) preview.lineTo(point.x, point.y); preview.stroke({ color: 0xf3c78b, width: 3 }); };
      const move = (moveEvent: { global: { x: number; y: number } }) => { const point = world.toLocal(moveEvent.global); const previous = points[points.length - 1]!; if (Math.hypot(point.x - previous.x, point.y - previous.y) >= 2) { points.push(point); redraw(); } };
      const finish = () => {
        if (points.length > 1) latest.current.onCreateDrawing(points.map(({ x, y }) => ({ x, y })));
      };
      startGesture(event, 'drawing', () => latest.current.drawMode && !latest.current.pointerActive, move, finish, () => preview.destroy());
    };
    let lastPointerSent = 0;
    const onPointerMove = (event: PointerEvent) => {
      if (!latest.current.pointerActive || latest.current.geometry) return;
      const now = performance.now(); if (now - lastPointerSent < 80) return;
      const bounds = app.canvas.getBoundingClientRect();
      const point = world.toLocal({ x: event.clientX - bounds.left, y: event.clientY - bounds.top });
      if (point.x < 0 || point.y < 0 || point.x > latest.current.sceneWidth || point.y > latest.current.sceneHeight) return;
      lastPointerSent = now; latest.current.onSharePointer(point.x, point.y);
    };
    const onDropTokenAsset = (event: Event) => {
      const detail = (event as CustomEvent<{ assetId: string; clientX: number; clientY: number }>).detail;
      const bounds = host.current?.getBoundingClientRect();
      if (latest.current.geometry || !detail || !bounds || detail.clientX < bounds.left || detail.clientX > bounds.right || detail.clientY < bounds.top || detail.clientY > bounds.bottom) return;
      const canvasBounds = app.canvas.getBoundingClientRect();
      const point = world.toLocal({ x: detail.clientX - canvasBounds.left, y: detail.clientY - canvasBounds.top });
      if (point.x >= 0 && point.y >= 0 && point.x <= latest.current.sceneWidth && point.y <= latest.current.sceneHeight) latest.current.onDropTokenAsset(detail.assetId, point.x, point.y);
    };
    const onEmptyPress = (event: FederatedPointerEvent) => {
      const state = latest.current;
      if (event.button !== 0 || state.previewOnly || !state.connected) return;
      if (state.onPlaceAt && state.canManage) {
        const worldPoint = world.toLocal(event.global);
        if (worldPoint.x >= 0 && worldPoint.x <= state.sceneWidth && worldPoint.y >= 0 && worldPoint.y <= state.sceneHeight) {
          state.onPlaceAt({ x: worldPoint.x, y: worldPoint.y });
        }
      } else if (toolsIdle() && !isAdditive(event)) {
        if (state.selectedTokenIds.length) state.onSelectTokens([]);
        if (state.selectedObjectIds?.length) state.onSelectObjects?.([]);
      }
    };
    const start = async () => {
      await app.init({ resizeTo: host.current!, background: '#222421', backgroundAlpha: 0, antialias: true, resolution: Math.min(window.devicePixelRatio || 1, 2), autoDensity: true, autoStart: false });
      initialized = true;
      canvas = app.canvas;
      if (cancelled || !host.current) { if (!destroyed) { destroyed = true; app.destroy(true, { children: true }); } return; }
      app.stage.hitArea = app.screen;
      app.stage.on('pointerdowncapture', onSelectedObjectDown);
      app.stage.on('pointerdown', onCalibrationClick);
      app.stage.on('pointerdown', onRulerClick);
      app.stage.on('pointerdown', onDrawStart);
      app.stage.on('pointerdown', onSelectionStart);
      app.stage.on('pointerdown', onGeometryStart);
      app.stage.on('pointerdown', onLightPress);
      app.stage.on('globalpointermove', onGeometryHover);
      app.stage.on('pointerdown', onEmptyPress);
      app.canvas.tabIndex = -1;
      host.current.appendChild(app.canvas);
      update = () => {
        refresh();
        activeGeometryAnchor();
        requestFrame();
      };
      update();
      let viewportWidth = app.screen.width;
      let viewportHeight = app.screen.height;
      viewportObserver = new ResizeObserver(() => {
        if (cancelled || !host.current?.clientWidth || !host.current.clientHeight) return;
        if (app.screen.width !== host.current.clientWidth || app.screen.height !== host.current.clientHeight) app.resize();
        const { width, height } = app.screen;
        if (frameMode) {
          fitScene(frameMode);
          redrawObstacleHandles();
          redrawLights();
          requestFrame();
        } else {
          camera.x += (width - viewportWidth) / 2;
          camera.y += (height - viewportHeight) / 2;
          rememberCamera();
          requestFrame();
        }
        viewportWidth = width;
        viewportHeight = height;
      });
      viewportObserver.observe(host.current);
      app.canvas.addEventListener('nri-refresh', update);
      app.canvas.addEventListener('webglcontextrestored', requestFrame);
      app.canvas.addEventListener('pointermove', onPointerMove);
      app.canvas.addEventListener('pointerleave', clearHover);
      app.canvas.addEventListener('pointercancel', onPointerInterrupted);
      app.canvas.addEventListener('lostpointercapture', onPointerInterrupted);
      window.addEventListener('pointerup', onPointerReleasedOutside, true);
      window.addEventListener('keydown', onGestureKey, true);
      window.addEventListener('blur', cancelGesture);
      app.canvas.addEventListener('nri-fit-preview', fit);
      if (!latest.current.previewOnly) {
        window.addEventListener('nri-shared-pointer', receiveSharedPointer);
        window.addEventListener('nri-drop-token-asset', onDropTokenAsset);
        window.addEventListener('nri-fit-scene', fit);
        window.addEventListener('nri-focus-camera',focusCamera);
        captureCamera.current=()=>{const p=world.toLocal({x:app.screen.width/2,y:app.screen.height/2});
          latest.current.saveCamera?.(Math.round(p.x),Math.round(p.y),Math.max(.25,Math.min(4,camera.scale.x)));};
        runCameraAction.current = action => {
          const state = latest.current;
          if (action === 'fill') fitScene('fill');
          if (action === 'restore') restoreCamera();
          if (action === 'token') {
            const token = state.tokens.find(item => item.id === state.cameraTokenId);
            if (!token) return;
            const point = mapProjectPoint({ x: token.x * state.gridSize, y: token.y * state.gridSize }, state.projection ?? 'TOP_DOWN');
            setFrameMode(null);
            camera.position.set(app.screen.width / 2 - point.x * camera.scale.x, app.screen.height / 2 - point.y * camera.scale.y);
          }
          rememberCamera();
          redrawObstacleHandles();
          redrawLights();
          requestFrame();
        };
      }
      app.canvas.addEventListener('wheel', (event) => {
        event.preventDefault(); const bounds = app.canvas.getBoundingClientRect();
        const px = event.clientX - bounds.left; const py = event.clientY - bounds.top;
        const zoomed = zoomToPointer({ scale: camera.scale.x, x: camera.x, y: camera.y }, { x: px, y: py }, Math.exp(-event.deltaY * 0.001));
        setFrameMode(null);
        camera.scale.set(zoomed.scale); camera.position.set(zoomed.x, zoomed.y);
        rememberCamera();
        redrawObstacleHandles();
        redrawLights();
        requestFrame();
      }, { passive: false });
      projection.current={world:p=>world.toLocal(p),screen:p=>world.toGlobal(p)};
      placeByDrop.current = (data, x, y) => {
        const state = latest.current;
        if (!state.canManage || !state.connected || !state.onDropLiveMaterial || state.previewOnly) return;
        const bounds = app.canvas.getBoundingClientRect();
        const point = world.toLocal({ x: x - bounds.left, y: y - bounds.top });
        if (point.x >= 0 && point.y >= 0 && point.x <= state.sceneWidth && point.y <= state.sceneHeight) state.onDropLiveMaterial(data, point.x, point.y);
      };
      let contextStart:ScenePoint|null=null;
      app.canvas.addEventListener('pointerdown', (event) => {
        setPick(null); setObjectPick(null); setUnderToken(null);
        if (event.button === 0) app.canvas.focus({ preventScroll: true });
        contextStart=event.button===2?{x:event.clientX,y:event.clientY}:null;
        if (event.button !== 1 && event.button !== 2) return;
        endPan?.();
        const startX = event.clientX, startY = event.clientY;
        const ox = startX - camera.x, oy = startY - camera.y;
        let moved = false;
        const move = (e: PointerEvent) => {
          if (e.pointerId !== event.pointerId || (!moved && Math.hypot(e.clientX - startX, e.clientY - startY) <= 5)) return;
          moved = true;
          setFrameMode(null);
          contextStart = null;
          camera.position.set(e.clientX - ox, e.clientY - oy); requestFrame();
        };
        const up = () => {
          window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
          window.removeEventListener('blur', up);
          if (moved) rememberCamera();
          endPan = undefined;
        };
        endPan = up;
        window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
        window.addEventListener('blur', up);
      });
      app.canvas.addEventListener('contextmenu',event=>event.preventDefault());
      app.canvas.addEventListener('pointerup',event=>{
        const state=latest.current;
        const start = contextStart;
        contextStart = null;
        if(event.button!==2||!start||Math.hypot(start.x-event.clientX,start.y-event.clientY)>5||state.previewOnly||!state.connected||state.onPlaceAt)return;
        const bounds=app.canvas.getBoundingClientRect(),x=event.clientX-bounds.left,y=event.clientY-bounds.top;
        const point=world.toLocal({x,y});
        const hits=[...state.tokens].sort((a,b)=>b.zIndex-a.zIndex).filter(token=>{
          const dx=point.x/state.gridSize-token.x,dy=point.y/state.gridSize-token.y,r=-token.rotation*Math.PI/180;
          const localX=dx*Math.cos(r)-dy*Math.sin(r),localY=dx*Math.sin(r)+dy*Math.cos(r);
          return (localX/(token.width*.5))**2+(localY/(token.height*.5))**2<=1;
        });
        const under = state.objects.filter((object) => {
          if (!object.visible && !state.canManage) return false;
          if (includesObjectPoint(object, point)) return true;
          const art = decorations.get(object.id)?.artwork;
          if (!state.canManage || !art?.children.length) return false;
          const b = art.getBounds();
          return x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY;
        }).sort((a,b) => (state.layerSortOrder[b.layerId]??0)-(state.layerSortOrder[a.layerId]??0)||b.zIndex-a.zIndex||b.y-a.y||b.x-a.x);
        const origin = { scope:state.interactionScope,x:Math.max(4,Math.min(x+8,bounds.width-244)),y:Math.max(4,Math.min(y+8,bounds.height-300)) };
        const first = under[0];
        if (first && state.canManage && state.onObjectCommand) {
          const objects = { ...origin, y: Math.min(origin.y, Math.max(4, bounds.height - 366)), ids: under.map(({ id }) => id), active: first.id };
          if (hits.length) setUnderToken(objects);
          else {
            if (!state.selectedObjectIds?.includes(first.id)) selectObject(first.id, false);
            setObjectPick(objects);
          }
        } else if (first && !hits.length) {
          state.onObjectMenu?.(first.id);
        }
        if (hits.length) {
          if (state.canManage && !state.selectedTokenIds.includes(hits[0]!.id)) {
            state.onSelectObjects?.([]);
            state.onSelectTokens([hits[0]!.id]);
          }
          setPick({ ...origin, ids:hits.map(t=>t.id) });
        }
      });
    };
    void start().catch(() => { if (!cancelled) latest.current.onRendererError(); });
    return () => {
      cancelled = true;
      cancelAnimationFrame(pendingFrame);
      viewportObserver?.disconnect();
      cancelGesture();
      endPan?.();
      window.removeEventListener('pointerup', onPointerReleasedOutside, true);
      window.removeEventListener('keydown', onGestureKey, true);
      window.removeEventListener('blur', cancelGesture);
      window.removeEventListener('nri-fit-scene', fit);
      window.removeEventListener('nri-focus-camera',focusCamera);
      window.removeEventListener('nri-shared-pointer', receiveSharedPointer);
      window.removeEventListener('nri-drop-token-asset', onDropTokenAsset);
      canvas?.removeEventListener('nri-refresh', update);
      canvas?.removeEventListener('webglcontextrestored', requestFrame);
      clearRemotePointers();
      for (const entry of decorations.values()) entry.graphic.destroy({ children: true, context: true });
      decorations.clear();
      if (initialized && !destroyed) { destroyed = true; app.destroy(true, { children: true }); }
      tokenTextures.clear(); objectTextures.clear();
      releaseUnusedAssetTextures();
    };
  }, []);

  useEffect(() => {
    const canvas = host.current?.querySelector('canvas');
    if (canvas) canvas.dispatchEvent(new Event('nri-refresh'));
  }, [tokens, props.stealthZones, props.selectedTokenIds, props.selectedObjectIds, props.objects, props.canManage, props.canEditObject, props.activeLayerId, props.layerSortOrder, gridSize, gridColor, gridOpacity, gridOffsetX, gridOffsetY, gridEnabled, snapToGrid, backgroundUrl, sceneId, sceneWidth, sceneHeight, cameraX, cameraY, cameraZoom, props.calibrationActive, props.gridPreviewSize, props.gridPreviewOffsetX, props.gridPreviewOffsetY, props.rulerActive, props.unitsPerCell, props.unitLabel, props.selectionMode, props.pointerActive, props.connected, props.projection, props.viewAsUserId, props.interactionScope, props.drawMode, props.buildingView, props.focusFloorToken, props.lighting, props.geometry?.mode, props.geometry?.obstacles, props.geometry?.selectedId, props.geometry?.editable]);

  const contextual = props.connected && !props.previewOnly && !props.onPlaceAt;
  const ru = i18n.language.startsWith('ru');
  const selectObjectFromMenu = (id: string) => {
    props.onSelectTokens([]);
    props.onSelectObjects?.([id]);
    setObjectPick(current => current ? { ...current, active: id } : null);
  };
  const chooseCameraAction = (action: CameraAction) => {
    runCameraAction.current(action);
    if (!cameraMenu.current) return;
    cameraMenu.current.open = false;
    cameraMenu.current.querySelector('summary')?.focus();
  };
  return <div className={`table-canvas${props.pointerActive ? ' pointer-active' : ''}${props.onPlaceAt || props.lighting?.placement || props.lighting?.placeArea ? ' placement-active' : ''}`}
    ref={host} onDragOver={event => {
      if (props.onDropLiveMaterial && event.dataTransfer.types.includes(materialMime)) {
        event.preventDefault();
        event.dataTransfer.dropEffect = 'copy';
      }
    }} onDrop={event => {
      const data = event.dataTransfer.getData(materialMime);
      if (props.onDropLiveMaterial && data) {
        event.preventDefault();
        event.stopPropagation();
        placeByDrop.current(data, event.clientX, event.clientY);
      }
    }}>
    {contextual && pick?.scope === props.interactionScope && projection.current && <TokenHud
      key={pick.scope + pick.ids.join(',')} pick={pick} tokens={tokens} grid={gridSize} snap={snapToGrid} units={props.unitsPerCell}
      label={props.unitLabel} projection={projection.current} editable={canEdit} manage={props.canManage} move={onMove}
      close={() => { setPick(null); setUnderToken(null); }}
      choose={id => { if (props.canManage) { props.onSelectObjects?.([]); props.onSelectTokens([id]); } }}
      controls={(token, pickTarget) => <>
        {underToken?.scope === props.interactionScope && <button type="button" onClick={() => {
          setPick(null); setObjectPick(underToken); setUnderToken(null);
          props.onSelectTokens([]); props.onSelectObjects?.([underToken.active]);
        }}>{ru ? 'Объекты в этой точке' : 'Objects at this point'}</button>}
        {props.tokenControls?.(token, pickTarget)}
      </>} />}
    {contextual && props.canManage && objectPick?.scope === props.interactionScope && props.onObjectCommand && <ObjectHud
      pick={objectPick} objects={props.objects} canEdit={props.canEditObject}
      layerLocked={id => props.lockedLayerIds?.has(id) ?? false} choose={selectObjectFromMenu}
      close={() => { setObjectPick(null); host.current?.querySelector('canvas')?.focus({ preventScroll: true }); }}
      command={props.onObjectCommand} />}
    <div className="canvas-controls">
      {props.saveCamera && <button title={props.saveCameraLabel} aria-label={props.saveCameraLabel} onClick={() => captureCamera.current()}><InstrumentIcon name="compass" /></button>}
      {!props.previewOnly && <>
        {props.canManage && <button title={props.selectionLabel} aria-label={props.selectionLabel} aria-pressed={props.selectionMode}
          onClick={() => window.dispatchEvent(new Event('nri-toggle-selection'))}><InstrumentIcon name="layout" /></button>}
        <button title={props.pointerLabel} aria-label={props.pointerLabel} aria-pressed={props.pointerActive}
          onClick={() => window.dispatchEvent(new Event('nri-toggle-pointer'))}><InstrumentIcon name="hand" /></button>
        <button title={props.rulerLabel} aria-label={props.rulerLabel} aria-pressed={props.rulerActive}
          onClick={() => window.dispatchEvent(new Event('nri-toggle-ruler'))}><InstrumentIcon name="map" /></button>
      </>}
      <button aria-label={props.fitLabel} title={props.fitLabel}
        onClick={() => props.previewOnly ? host.current?.querySelector('canvas')?.dispatchEvent(new Event('nri-fit-preview')) : window.dispatchEvent(new Event('nri-fit-scene'))}>
        <InstrumentIcon name="expand" />
      </button>
      {props.cameraTools && !props.previewOnly && <details className="r21-camera-menu" ref={cameraMenu}>
        <summary aria-label={ru ? 'Настроить камеру' : 'Camera options'} title={ru ? 'Настроить камеру' : 'Camera options'}>
          <InstrumentIcon name="camera" />
        </summary>
        <div className="r21-camera-actions">
          <button type="button" onClick={() => chooseCameraAction('fill')}>{ru ? 'Заполнить картой' : 'Fill with map'}</button>
          <button type="button" disabled={!props.cameraTokenId} onClick={() => chooseCameraAction('token')}>{ru ? 'К выбранному токену' : 'Center on token'}</button>
          <button type="button" onClick={() => chooseCameraAction('restore')}>{ru ? 'Вернуть вид сцены' : 'Restore scene view'}</button>
        </div>
      </details>}
    </div>
    {(props.rulerActive || props.selectionMode || props.pointerActive) && <span className="ruler-hint">
      {props.pointerActive ? props.pointerLabel : props.selectionMode ? props.selectionLabel : props.rulerLabel}
    </span>}
  </div>;
}
