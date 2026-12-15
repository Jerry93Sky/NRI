import { Architect, Buildings } from './Buildings';
import { Thumbnail, FurnitureTray, furnitureLabels } from './Furniture';
import { furnitureBounds } from '@nri/contracts/spatial';
import { Glyph } from '../../features/tabletop/regalia/Glyph';
import '../../features/tabletop/regalia/table.css';
import { useEffect, useRef, useState } from 'react';
import { type Atmosphere, spatialSceneSchema, studioSchema, type Studio, type Prop } from '@nri/contracts/spatial';
import type { PublicToken } from '@nri/contracts';
import { api } from '../../services/api';
import SpatialBoard, { type Props } from './SpatialBoard';
import { beasts, startVillage } from './village-runtime.js';
import { labels, pieces, clearing, transform, center, singles, type Point } from './kits';
import './studio.css';
import './season.css';

function Art({ i }: { i: number }) {
  return (
    <span
      className="kit-art"
      style={{ backgroundPosition: ((i % 4) * 100) / 3 + '% ' + (Math.floor(i / 4) * 100) / 3 + '%' }}
    />
  );
}
function Portrait({ marker }: { marker: string | undefined }) {
  const i = ['ford:mira', 'ford:yan', 'ford:ruta', ...beasts.map((b) => b.marker)].indexOf(marker ?? '');
  return marker==='ford:raider' || i < 0 ? (
    <span>♟</span>
  ) : (
    <span
      className="ws-portrait"
      style={{ backgroundPosition: (i % 3) * 50 + '% ' + Math.floor(i / 3) * 50 + '%' }}
    />
  );
}
const times = {dawn:'Рассвет', day:'День', sunset:'Закат', night:'Ночь'};
const skies = {clearing:'После дождя',clear:'Ясно',rain:'Дождь',snow:'Снег',mist:'Туман',wind:'Ветер',storm:'Гроза'};
const detailLevels = {low:'Low',balanced:'Medium',high:'High',ultra:'Ultra'};
const tabs = ['Строить', 'Встреча', 'Игра'];
const tools = ['Рельеф', 'Здания', 'Природа', 'Свет', 'Существа', 'Наборы'];
const uid = () => crypto.randomUUID();
const steps = [0, 1, 2, 3, 4, 5];
const home = { x: 875, y: 1214 };
type Panel =
  | 'wheel'
  | 'interior'
  | 'library'
  | 'objects'
  | 'houses'
  | 'shops'
  | 'nature'
  | 'spawn'
  | 'ground'
  | 'world'
  | 'save'
  | 'light'
  | 'party'
  | 'roll'
  | '';
export default function Village(props: Props) {
  const { board, scene } = props;
  const ctl = board.studioControls!;
  const gm = board.canManage && !!scene.studio?.private;
  const [follow,setFollow]=useState(()=>localStorage.getItem('everdoor.camera.follow')!=='off');
  const [photo, setPhoto]=useState(false);
  const [full, setFull] = useState(!!props.enterStudio);
  const [mode, setMode] = useState(gm && !ctl.initiative.tracker?.active ? 0 : 2);
  const [panel, setPanel] = useState<Panel>('');
  useEffect(() => {
    if (!full || mode !== 2) return;
    const reveal = () => setPanel('roll');
    window.addEventListener('everdoor:show-roll', reveal);
    return () => window.removeEventListener('everdoor:show-roll', reveal);
  }, [full, mode]);
  const [local, setLocal] = useState<Studio>();
  const doc = local && local.revision >= (scene.studio?.revision ?? 0) ? local : scene.studio!;
  const secret = doc.private;
  const [trial, setTrial] = useState<{revision:number; value:Atmosphere}>();
  const live:Atmosphere=doc.atmosphere??{time:doc.dusk?'sunset':'day',weather:'clearing',intensity:2};
  const testing=gm && panel==='light' && trial?.revision===doc.revision;
  const sky=testing ? trial.value : live;
  const adjust=(patch:Partial<Atmosphere>)=>setTrial({revision:doc.revision,value:{...sky,...patch}});
  useEffect(()=>{ if(panel!=='light')setTrial(undefined) },[panel]);
  const [selected, select] = useState<Prop[]>([]);
  const [single, setSingle] = useState(false);
  const [snap, setSnap] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, msg] = useState('');
  useEffect(()=>{
    const failed=()=>msg('Не удалось загрузить модули. Проверьте подключение и откройте карту снова.');
    document.addEventListener('kit-error',failed);
    return ()=>document.removeEventListener('kit-error',failed);
  },[]);
  const [imported, loadKits] = useState<NonNullable<Studio['private']>['kits']>();
  const [search, query] = useState('');
  const [favorites, fav] = useState(false);
  const [visitors, invite] = useState<PublicToken[]>([]);
  const [source, bring] = useState<PublicToken>();
  const [spawn, pick] = useState<number>();
  const [zone, mark] = useState(false);
  const [name, rename] = useState('');
  const [draft, setDraft] = useState<{ base: string; scores: Record<string,number>; note: string }>();
  const scores = draft?.scores ?? secret?.scores ?? {};
  const note = draft?.note ?? secret?.note ?? '';
  const snapshot = JSON.stringify([secret?.note ?? '', secret?.scores ?? {}]);
  const draftBase = draft?.base ?? snapshot;
  const conflict = draftBase !== snapshot;
  const [preview, view] = useState(false);
  const past = useRef<Studio[]>([]),
    future = useRef<Studio[]>([]);
  const last = useRef({ id: '', time: 0 });
  const [base, setBase] = useState(0);
  const path = '/api/scenes/' + board.sceneId + '/spatial';
  const lock = useRef(false);
  const selectedToken = board.tokens.find((t) => t.id === board.selectedTokenIds[0]);
  const editing = full && mode === 0 && gm;
  const tokenList = board.tokens.filter((t) => t.sceneId === board.sceneId);
  const tracked = tokenList.filter((t) => secret?.enemies.includes(t.id));
  const armed = secret?.zone;
  const trigger =
    armed &&
    tokenList.some(
      (t) => t.ownerUserId && !t.hidden && Math.hypot(t.x * 32 - armed.x, t.y * 32 - armed.y) <= armed.radius,
    );
  const targets = tokenList.filter((t) => !t.hidden || secret?.enemies.includes(t.id));
  const prop = selected[0];
  const ids = new Set(selected.map((s) => s.id));
  const persisted = doc.props.some((p) => ids.has(p.id));
  const rest = doc.props.filter((p) => !ids.has(p.id));
  const visible = editing && prop ? [...rest, ...selected] : doc.props;
  const shown = {
    ...scene,
    studio: {
      ...doc,
      atmosphere:sky,
      dusk:sky.time==='night'||sky.time==='sunset',
      props: visible,
      highlight: editing ? selected.map((p) => p.id) : [],
      area: mode === 1 && full && !preview ? armed : null,
    },
  };
  const tracker = ctl.initiative.tracker;
  const screenBoard = preview
    ? { ...board, tokens: tokenList.filter((t) => !t.hidden), canEdit: () => false }
    : board;
  useEffect(() => {
    if (full) {
      document.body.classList.add('studio-open');
      return () => document.body.classList.remove('studio-open');
    }
  }, [full]);
  useEffect(() => {
    if (scene.studio && scene.studio.revision > (local?.revision ?? 0)) {
      past.current = [];
      future.current = [];
    }
  }, [scene.studio?.revision, local?.revision]);
  function clear() {
    loadKits(undefined);
    bring(undefined);
    select([]);
    setSingle(false);
    pick(undefined);
    mark(false);
    msg('');
    setPanel('');
    view(false);
  }
  function change(i: number) {
    if (busy) return;
    clear();
    setMode(i);
    board.onSelectTokens([]);
  }
  function choose(parts: Prop[], detail = false) {
    select(parts);
    setBase(doc.revision);
    setSingle(detail);
    setPanel('');
    msg('');
  }
  async function action(run: () => Promise<unknown>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    msg('');
    try {
      await run();
    } catch (e) {
      msg(
        (e as Error).message === 'CONFLICT'
          ? 'Карта изменилась. Выберите объекты заново.'
          : 'Действие не завершено · ' + (e as Error).message,
      );
      try {
        setLocal(spatialSceneSchema.parse(await api(path)).studio);
      } catch {
        msg('Проверьте подключение и откройте карту снова');
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function write(next: Studio, history = 'edit') {
    if (!gm || !secret) return;
    const data = studioSchema.safeParse({ ...next, revision: doc.revision });
    if (!data.success) throw Error('Проверьте границы карты, название, лимит 256 объектов и 640 деталей зданий');
    const saved = spatialSceneSchema.parse(
      await api(path, { method: 'PUT', body: JSON.stringify(data.data) }),
    ).studio!;
    if (history === 'undo') {
      past.current.pop();
      future.current.push(doc);
    } else if (history === 'redo') {
      future.current.pop();
      past.current.push(doc);
    } else {
      past.current = [...past.current.slice(-24), doc];
      future.current = [];
    }
    setLocal(saved);
    clear();
    return saved;
  }
  function commit(parts: Prop[]) {
    void action(async () => {
      if (base !== doc.revision) throw Error('CONFLICT');
      await write({ ...doc, props: [...rest, ...parts] });
    });
  }
  function privateEdit(patch: Partial<NonNullable<Studio['private']>>) {
    if (secret) void action(() => write({ ...doc, private: { ...secret, ...patch } }));
  }
  async function patch(t: PublicToken, fields: Partial<PublicToken>) {
    const { token } = await api<{ token: PublicToken }>('/api/tokens/' + t.id, {
      method: 'PATCH',
      body: JSON.stringify({ expectedVersion: t.version, ...fields }),
    });
    ctl.sync([token]);
    return token;
  }
  function addEnemy(i: number, p: Point) {
    const b = beasts[i]!;
    void action(async () => {
      if (!secret || secret.enemies.length >= 24) throw Error('Встреча заполнена');
      const { token } = await api<{ token: PublicToken }>('/api/tokens', {
        method: 'POST',
        recoverable: 'scene',
        body: JSON.stringify({
          sceneId: board.sceneId,
          name: b.name,
          marker: b.marker,
          studioRevision: doc.revision,
          gmNote: b.gmNote,
          x: Math.round(p.x / 32),
          y: Math.round(p.y / 32),
          hidden: true,
          resources: [
            { label: 'HP', current: b.hp, maximum: b.hp, visible: true },
            { label: b.ability.slice(0, 24), current: b.uses, maximum: b.uses, visible: false },
          ],
        }),
      });
      ctl.sync([token]);
      pick(undefined);
      past.current = [];
      future.current = [];
      setLocal(spatialSceneSchema.parse(await api(path)).studio);
    });
  }
  function place(p: Point, add: boolean) {
    if (busy || preview) return;
    if (source) {
      void action(async () => {
        const { token } = await api<{ token: PublicToken }>('/api/tokens/' + source.id + '/transfer', {
          method: 'POST',
          body: JSON.stringify({
            sourceSceneId: source.sceneId,
            destinationSceneId: board.sceneId,
            x: Math.round(p.x / 32),
            y: Math.round(p.y / 32),
            expectedVersion: source.version,
          }),
        });
        ctl.sync([token]);
        clear();
      });
      return;
    }
    if (spawn !== undefined) {
      addEnemy(spawn, p);
      return;
    }
    if (zone) {
      privateEdit({ zone: { ...p, radius: 112 } });
      return;
    }
    if (!editing) return;
    if(prop?.house&&selected.length===1){select(transform(selected,p));return}
    if (snap) p = { x: Math.round(p.x / 16) * 16, y: Math.round(p.y / 16) * 16 };
    const hit = visible.map((o) => ({ o, d: Math.hypot(o.x - p.x, o.y - p.y) })).sort((a, b) => a.d - b.d)[0];
    if(!prop){
      const built=visible.find(o=>o.house&&Math.hypot(o.x-p.x,o.y-p.y)<38);
      if(built){choose([built],true);return}
    }
    if (add && hit && hit.d < 38 && persisted) {
      const parts = ids.has(hit.o.id) ? selected.filter((s) => s.id !== hit.o.id) : [...selected, hit.o];
      choose(parts);
      return;
    }
    if (hit && hit.d < 38 && (!prop || selected.some((s) => s.id === hit.o.id))) {
      const now = performance.now(),
        detail = last.current.id === hit.o.id && now - last.current.time < 550;
      last.current = { id: hit.o.id, time: now };
      if (detail && persisted) choose([hit.o], true);
      else if (!prop) choose(visible.filter((s) => s.group === hit.o.group));
      else if (!persisted) select(transform(selected, p));
    } else if (prop) select(transform(selected, p));
    else setPanel('');
  }
  function kit(i: number) {
    choose(pieces(i, scene.segments.length ? home : { x: 990, y: 980 }), i >= 6);
  }
  function tool(i: number) {
    clear();
    if (i === 5) {
      setPanel('wheel');
      setBase(doc.revision);
      select(pieces(0, scene.segments.length ? home : { x: 990, y: 980 }));
      return;
    }
    if (i === 4) {
      setMode(1);
      setPanel('spawn');
    } else setPanel((['ground', 'houses', 'nature', 'light', 'spawn', 'wheel'] as const)[i]!);
  }
  async function savePreparation() {
    if (!secret || conflict) throw Error('CONFLICT');
    if (!draft) return doc;
    const saved = await write({ ...doc, private: { ...secret, scores, note } });
    if (!saved) throw Error('CONFLICT');
    setDraft(undefined);
    return saved;
  }
  function start() {
    void action(async () => {
      if (!ctl.active) throw Error('Сначала покажите карту игрокам');
      const saved = await savePreparation();
      if (!tracker?.active && targets.length)
        await ctl.start(targets.map(t => ({ tokenId:t.id, label:t.name, score:scores[t.id] ?? 0 })), {
          revision:saved.revision,
          reveal:tracked.filter(t => t.hidden).map(t => ({id:t.id, expectedVersion:t.version})),
        });
      change(2);
    });
  }
  useEffect(() => {
    if (!full) return;
    function cancel(e: KeyboardEvent) {
      if(document.querySelector('dialog[open],.modal-backdrop')||e.target instanceof Element&&e.target.closest('input,textarea,select,[contenteditable=true]'))return;
      if(e.code==='KeyH' && mode===2 && !e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.repeat){
        e.preventDefault();e.stopImmediatePropagation();setPhoto(v=>!v);
      }else if(photo&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!/^F\d+$/.test(e.key)&&e.key!=='Tab'){
        if(e.key==='Escape')setPhoto(false);
        e.preventDefault();e.stopImmediatePropagation();
      }else if(e.key==='Escape'&&!lock.current)clear();
    }
    window.addEventListener('keydown', cancel,true);
    return () => window.removeEventListener('keydown', cancel,true);
  }, [full,mode,photo]);
  const artButton = (i: number) => (
    <button
      key={i}
      onPointerEnter={() => {
        if (panel === 'wheel' && !busy) {
          setBase(doc.revision);
          select(pieces(i, scene.segments.length ? home : { x: 990, y: 980 }));
        }
      }}
      title={labels[i]}
      onClick={() => kit(i)}
    >
      <Art i={i} />
      <span>{labels[i]}</span>
    </button>
  );
  const dock = (items: string[], fn: (i: number) => void) => (
    <nav className="ws-dock">
      {items.map((s, i) => (
        <button key={s} onClick={() => fn(i)}>
          <b>{mode === 2 ? <Glyph id={i===0?'dice':i===1?'knight':'sun'}/> :
            (items === tools ? ['⛰', '⌂', '♣', '☀', '♞', '❖'] : ['⚄', '♞', '◎', '☀', '▤'])[i]}</b>
          {s}
        </button>
      ))}
    </nav>
  );
  const banner = busy
    ? 'Сохранение…'
    : status ||
      (preview
        ? 'Обзор открытых фигур · скрытые NPC убраны'
        : source
          ? 'Перенести ' + source.name + ' · укажите место на карте'
          : spawn !== undefined
            ? beasts[spawn]!.name + ' · укажите место на карте'
            : zone
              ? 'Укажите центр засады'
              : prop && editing
                ? prop.house ? '' : persisted
                  ? 'Щелчок — перенос · Shift — выбор нескольких · Двойной — свойства'
                  : 'Щёлкните на карте, чтобы переместить'
                : trigger && mode === 1
                  ? 'Герой вошёл в область засады'
                  : '');
  const building=editing&&selected.length===1&&prop?.house;
  const controls = (
    <div className="ws" data-photo={photo} data-mode={mode} data-revision={doc.revision}>
      {photo&&<button className="ed-return" onClick={()=>setPhoto(false)}>Вернуть интерфейс · H</button>}
      <header>
        <strong>EVERDOOR</strong>
        <button
          onClick={() => {
            rename('');
            setPanel('world');
          }}
          disabled={!gm}
        >
          {ctl.title.split(' · ').pop() === 'Деревня' ? 'Ольховый брод' : ctl.title.split(' · ').pop()} ▾
        </button>
        {tabs.map(
          (s, i) =>
            (gm || i === 2) && (
              <button key={s} aria-pressed={mode === i} onClick={() => change(i)}>
                <Glyph id={i===2?'combat':i===1?'knight':'world'}/> {s}
              </button>
            ),
        )}
        <div className="ws-space" />
        {ctl.active && <a className="ed-hero-link" href={`/hero.html?campaign=${board.spatialCampaignId}&scene=${board.sceneId}`} target="_blank" rel="noopener noreferrer" title="Выбрать героя или создать фигуру на активной карте">Облик героя ↗</a>}
        {mode===2&&<button title="Скрыть интерфейс · H. Вернуть · H или Esc" aria-label="Скрыть интерфейс" onClick={()=>setPhoto(true)}>
          <svg width="20" height="18" viewBox="0 0 24 20" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
            <path d="M2 5h5l2-3h6l2 3h5v13H2z"/><circle cx="12" cy="11" r="4"/>
          </svg></button>}
        <span className="ed-season" title={times[sky.time]+' · '+skies[sky.weather]}>
          {times[sky.time]} · {skies[sky.weather]}
        </span>
        {props.setQuality&&<select className="ed-quality" aria-label="Качество 3D" value={props.quality}
          onChange={e=>props.setQuality?.(e.target.value as keyof typeof detailLevels)}>
          {Object.entries(detailLevels).map(([v,label])=><option key={v} value={v}>3D {label}</option>)}
        </select>}
        {mode===2&&<>
          {gm&&<button disabled={busy} aria-pressed={!!secret?.shareNpcDefence}
            title="Показывать игрокам ОЗ и класс защиты видимых NPC"
            onClick={()=>privateEdit({shareNpcDefence:!secret?.shareNpcDefence})}>
            {secret?.shareNpcDefence?'ОЗ и КЗ NPC видны':'Скрыты ОЗ и КЗ NPC'}
          </button>}
          <button aria-pressed={follow} title="Следить за атакой и за своим героем на пути от трактира к мосту"
            onClick={()=>{localStorage.setItem('everdoor.camera.follow',follow?'off':'on');setFollow(!follow)}}>
            <Glyph id="focus"/> Автофокус
          </button>
        </>}
        {gm && mode !== 2 && (
          <>
            <button
              title="Отменить правку карты"
              disabled={!past.current.length || busy}
              onClick={() => void action(() => write(past.current.at(-1)!, 'undo'))}
            >
              ↶
            </button>
            <button
              title="Повторить"
              disabled={!future.current.length || busy}
              onClick={() => void action(() => write(future.current.at(-1)!, 'redo'))}
            >
              ↷
            </button>
          </>
        )}
        <span>{busy ? '…' : selected.length ? 'Черновик' : ctl.active ? '● В сети' : '✓ Сохранено'}</span>
        <button
          onClick={() => {
            clear();
            setFull(false);
          }}
        >
          <Glyph id="exit"/> К столу
        </button>
      </header>
      {banner && (
        <div className="ws-banner" role="status">
          {banner}
          <button onClick={clear}>×</button>
        </div>
      )}
      {editing && (
        <>
          {!single && !building && dock(tools, tool)}
          {!single && !building && (
            <button className="ws-library" onClick={() => setPanel(panel === 'library' ? '' : 'library')}>
              ▤　Библиотека
            </button>
          )}
          {panel === 'wheel' && (
            <div className="ws-wheel">
              {steps.map(artButton)}
              <button onClick={() => setPanel('library')}>Наборы</button>
            </div>
          )}
          {panel==='houses'&&<Buildings close={clear} objects={()=>setPanel('objects')} shops={()=>setPanel('shops')}
            items={doc.props.filter(o=>o.house)} edit={o=>choose([o],true)}
            create={house=>choose([{...pieces(6,scene.segments.length?home:{x:990,y:980})[0]!,kind:'house',house}],true)}/>}
          {building&&prop&&<Architect key={prop.id} prop={{...prop,house:building}} persisted={persisted} set={next=>select([next])}
            close={clear} busy={busy} save={()=>commit(selected)} remove={()=>commit([])}
            copy={()=>choose(transform(selected,{x:Math.min(1900,prop.x+160),y:prop.y},0,true),true)}/>}
          {(panel==='interior'||panel==='shops') && <FurnitureTray initial={panel==='shops'?'Лавки':'Все'} close={clear} place={asset=>{
            const elevation=asset==='Wheel'?2.1:asset==='ShelfStock'?.834:asset==='Sconce'?1.5:
              ['Rack','Links','Garlic','Herbs','Stag','Crossing','Antlers','Mirror','Chart'].includes(asset)?1.25:0;
            choose([{...pieces(6,scene.segments.length?home:{x:990,y:980})[0]!,kind:'crates',asset,elevation}],true);
          }}/>}
          {panel === 'library' && (
            <aside className="ws-paper">
              <h2>
                Библиотека <button onClick={clear}>×</button>
              </h2>
              <button className="ed-house-open" onClick={()=>setPanel('houses')}>Дома и строительство · 49 модулей</button>
              <button className="ford-open" onClick={()=>setPanel("interior")}>Интерьер · {Object.keys(furnitureBounds).length}</button>
              <input placeholder="Поиск" value={search} onChange={(e) => query(e.target.value)} />
              <div className="ws-row">
                <button aria-pressed={!favorites} onClick={() => fav(false)}>
                  Наборы
                </button>
                <button aria-pressed={favorites} onClick={() => fav(true)}>
                  Мои наборы
                </button>
              </div>
              <div className="ws-grid">
                {!favorites &&
                  steps.filter((i) => labels[i]!.toLowerCase().includes(search.toLowerCase())).map(artButton)}
                {favorites &&
                  (imported ?? secret?.kits)?.map(
                    (k, i) =>
                      k.name.toLowerCase().includes(search.toLowerCase()) && (
                        <div key={i}>
                          <button onClick={() => choose(transform(k.parts, home, 0, true))}>
                            <Art i={Math.max(0, singles.indexOf(k.parts[0]!.kind) + 6)} />
                            {k.name}
                          </button>
                          {!imported && secret && (
                            <button onClick={() => privateEdit({ kits: secret.kits.filter((x) => x !== k) })}>
                              Удалить
                            </button>
                          )}
                        </div>
                      ),
                  )}
              </div>
              {favorites && (
                <select
                  aria-label="Наборы карты"
                  onChange={(e) => {
                    const value = e.target.value;
                    if (!value) {
                      loadKits(undefined);
                      return;
                    }
                    void action(async () =>
                      loadKits(
                        spatialSceneSchema.parse(await api('/api/scenes/' + value + '/spatial')).studio
                          ?.private?.kits ?? [],
                      ),
                    );
                  }}
                >
                  <option value="">Эта карта</option>
                  {ctl.sources
                    .filter((s) => s.title.startsWith('Ольховый брод · 3D · '))
                    .map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                </select>
              )}
              {favorites && !(imported ?? secret?.kits)?.length && (
                <p>Выберите группу и нажмите «Сохранить набор».</p>
              )}
              <button onClick={() => setPanel('objects')}>Отдельные предметы →</button>
            </aside>
          )}
          {!building&&(single || panel === 'objects') && (
            <div className="ws-shelf">{labels.slice(6).map((_, i) => artButton(i + 6))}</div>
          )}
          {panel === 'nature' && (
            <aside>
              <h2>
                Природа<button onClick={clear}>×</button>
              </h2>
              <button onClick={() => choose(clearing({ x: 960, y: 960 }))}>
                <Art i={12} />
                Лесная поляна с домом
              </button>
              <div className="ws-grid">
                {artButton(12)}
                {['pine', 'flowers', 'rock', 'willow'].map((k, i) => (
                  <button
                    key={k}
                    onClick={() => choose([{ ...pieces(6, home)[0]!, kind: k as Prop['kind'] }], true)}
                  >
                    {['Сосна', 'Цветы', 'Валун', 'Ива'][i]}
                  </button>
                ))}
              </div>
            </aside>
          )}
          {panel === 'ground' && (
            <aside>
              <h2>Покрытие</h2>
              <button onClick={() => choose([{ ...pieces(6, home)[0]!, kind: 'road' }])}>
                Грунтовая дорога
              </button>
              <p>Поставьте участок на землю. Соседние участки соединятся.</p>
            </aside>
          )}
          {prop && !building && panel !== 'save' && (
            <>
              {single && (
                <div className="ws-rail">
                  <button
                    title="Уменьшить"
                    onClick={() => select([{ ...prop, scale: Math.max(0.35, prop.scale - 0.05) }])}
                  >
                    −
                  </button>
                  <button
                    title="Увеличить"
                    onClick={() => select([{ ...prop, scale: Math.min(2, prop.scale + 0.05) }])}
                  >
                    ＋
                  </button>
                  <button title="Повернуть влево" onClick={() => select(transform(selected, undefined, -15))}>
                    ↶
                  </button>
                  <button title="Повернуть вправо" onClick={() => select(transform(selected, undefined, 15))}>
                    ↷
                  </button>
                </div>
              )}
              {single && (
                <aside className="ws-right">
                  <h2>
                    {prop.asset?furnitureLabels[prop.asset]:singles.includes(prop.kind)
                      ? labels[singles.indexOf(prop.kind) + 6]
                      : ((
                          { pine: 'Сосна', flowers: 'Цветы', rock: 'Валун', willow: 'Ива' } as Record<
                            string,
                            string
                          >
                        )[prop.kind] ?? 'Предмет')}
                    <button onClick={clear}>×</button>
                  </h2>
                  {prop.asset?<><Thumbnail asset={prop.asset} lit={prop.lit}/>
                    {furnitureBounds[prop.asset].light && <button aria-pressed={prop.lit??true}
                      onClick={()=>select([{...prop,lit:!(prop.lit??true)}])}>{prop.lit===false?'Зажечь':'Погасить'}</button>}
                    <label>Высота · {prop.elevation??0} м
                      <input type="range" min="0" max="4" step="0.01" value={prop.elevation??0}
                        onChange={e=>select([{...prop,elevation:+e.target.value}])}/>
                    </label>
                  </>:singles.includes(prop.kind) && <Art i={singles.indexOf(prop.kind) + 6} />}
                  Материал
                  <div className="ws-row">
                    {['#c9ac76', '#657c47', '#993d31', '#355573'].map((c, i) => (
                      <button
                        key={i}
                        title={'Материал ' + (i + 1)}
                        style={{ background: c, height: 38 }}
                        aria-pressed={prop.material === i}
                        onClick={() => select([{ ...prop, material: i }])}
                      />
                    ))}
                  </div>
                  <label>
                    {props.ru?'Укрытие для скрытности':'Sight cover'} · {prop.coverWidth ? +(prop.coverWidth*prop.scale).toFixed(2)+(props.ru?' кл.':' cells') : (props.ru?'нет':'off')}
                    <input type="range" min="0" max="8" step="0.25" value={prop.coverWidth??0}
                      onChange={e=>select([{...prop,coverWidth:+e.target.value}])}/>
                  </label>
                  <label>
                    Масштаб {Math.round(prop.scale * 100)}%
                    <input
                      type="range"
                      min="35"
                      max="200"
                      value={prop.scale * 100}
                      onChange={(e) => select([{ ...prop, scale: +e.target.value / 100 }])}
                    />
                  </label>
                  <label>
                    Поворот {prop.angle}°
                    <input
                      type="range"
                      min="-360"
                      max="360"
                      value={prop.angle}
                      onChange={(e) => select([{ ...prop, angle: +e.target.value }])}
                    />
                  </label>
                  <label>
                    <input type="checkbox" checked={snap} onChange={() => setSnap(!snap)} /> Привязка
                  </label>
                  <button className="ws-gold" onClick={() => commit(selected)}>
                    Готово
                  </button>
                </aside>
              )}
              <div className="ws-actions">
                <button onClick={() => select(transform(selected, undefined, 15))}>↻ Повернуть</button>
                {persisted && (
                  <>
                    <button
                      onClick={() => {
                        const c = center(selected);
                        choose(transform(selected, { x: c.x + 96, y: c.y + 32 }, 0, true), single);
                      }}
                    >
                      Копировать
                    </button>
                    <button onClick={() => commit([])}>Удалить</button>
                  </>
                )}
                {!single && (
                  <>
                    <button
                      onClick={() => {
                        rename('');
                        setPanel('save');
                      }}
                    >
                      Сохранить набор
                    </button>
                    {persisted &&
                      selected.length > 1 &&
                      (selected.every((p) => p.group === prop.group) ? (
                        <button onClick={() => commit(selected.map((o) => ({ ...o, group: uid() })))}>
                          Разгруппировать
                        </button>
                      ) : (
                        <button
                          onClick={() => {
                            const group = uid();
                            commit(selected.map((o) => ({ ...o, group })));
                          }}
                        >
                          Сгруппировать
                        </button>
                      ))}
                    <button className="ws-gold" onClick={() => commit(selected)}>
                      {persisted ? 'Готово' : 'Поставить'}
                    </button>
                  </>
                )}
                <button onClick={clear}>×</button>
              </div>
            </>
          )}
        </>
      )}
      {gm && (panel === 'save' || panel === 'world') && (
        <aside>
          <h2>
            {panel === 'save' ? 'Свой набор' : 'Новая карта'}
            <button onClick={clear}>×</button>
          </h2>
          <input
            placeholder="Название"
            maxLength={32}
            value={name}
            onChange={(e) => rename(e.target.value)}
          />
          <button
            disabled={!name.trim() || busy}
            onClick={() =>
              panel === 'save' && secret
                ? privateEdit({ kits: [...secret.kits, { parts: selected, name }] })
                : void action(() => ctl.newMap(name.trim()))
            }
          >
            {panel === 'save' ? 'Сохранить' : 'Создать пустую карту'}
          </button>
        </aside>
      )}
      {panel === 'light' && gm && (
        <aside className="ed-climate">
          <h2>Свет и погода<button aria-label="Закрыть настройки погоды" onClick={clear}>×</button></h2>
          <div className="ed-cycle">{(Object.keys(times) as Array<Atmosphere['time']>).map(t=>
            <button key={t} data-time={t} aria-pressed={t===sky.time} onClick={()=>adjust({time:t})}>{times[t]}</button>)}</div>
          <div className="ed-skies">{(Object.keys(skies) as Array<Atmosphere['weather']>).map(t=>
            <button key={t} data-weather={t} aria-pressed={t===sky.weather} onClick={()=>adjust({weather:t})}>{skies[t]}</button>)}</div>
          <label>Интенсивность · {['Лёгкая','Обычная','Сильная'][sky.intensity-1]}
            <input type="range" min="1" max="3" step="1" value={sky.intensity}
              onChange={e=>adjust({intensity:e.target.valueAsNumber})}/>
          </label>
          <small>{testing?'Предпросмотр виден только вам.':'Сейчас за столом · '+times[live.time]+' · '+skies[live.weather]}</small>
          <button className="ed-apply" disabled={busy||!testing}
            onClick={()=>void action(()=>write({...doc,atmosphere:sky,dusk:sky.time==='sunset'||sky.time==='night'}))}>
            Применить для всех
          </button>
          <button onClick={clear}>Отмена</button>
        </aside>
      )}
      {mode === 1 && secret && gm && (
        <>
          <button className="ws-eye" onClick={() => view(!preview)}>
            {preview ? 'Вернуться' : 'Скрыть тайные фигуры'}
          </button>
          {!preview && (
            <aside>
              <h2>Засада у брода</h2>
              {panel === 'party' ? (
                <>
                  <label>Перенести героя с другой карты</label>
                  <select
                    defaultValue=""
                    onChange={(e) => {
                      const id = e.target.value;
                      invite([]);
                      if (id)
                        void action(async () => {
                          const rows = await api<PublicToken[]>('/api/scenes/' + id + '/tokens');
                          invite(rows.filter((t) => !!t.ownerUserId));
                        });
                    }}
                  >
                    <option value="">Выберите карту</option>
                    {ctl.sources.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.title}
                      </option>
                    ))}
                  </select>
                  {visitors.map((t) => (
                    <button
                      key={t.id}
                      onClick={() => {
                        bring(t);
                        setPanel('');
                      }}
                    >
                      Перенести · {t.name}
                    </button>
                  ))}
                  <small>
                    Фигура уйдёт с прежней карты после щелчка по земле. Владелец и лист героя сохранятся.
                  </small>
                  <button onClick={clear}>Назад</button>
                </>
              ) : panel === 'spawn' ? (
                <>
                  {beasts.map((b, i) => (
                    <button
                      key={i}
                      onClick={() => {
                        pick(i);
                        setPanel('');
                      }}
                    >
                      <Portrait marker={b.marker} />　{b.name} · {b.hp} ОЗ
                    </button>
                  ))}
                  <button onClick={clear}>Назад</button>
                </>
              ) : (
                <>
                  <b>Участники и инициатива</b>
                  <div className="ws-list">
                    {tokenList.map((t) => (
                      <div key={t.id} className="ws-row">
                        <button
                          aria-pressed={tracked.includes(t)}
                          onClick={() =>
                            privateEdit({
                              enemies: tracked.includes(t)
                                ? secret.enemies.filter((id) => id !== t.id)
                                : [...secret.enemies, t.id],
                            })
                          }
                        >
                          <Portrait marker={t.marker} />
                          {tracked.includes(t) ? '✓ ' : ''}
                          {t.name}
                        </button>
                        <input
                          type="number"
                          aria-label={'Инициатива ' + t.name}
                          min="-9999"
                          max="9999"
                          value={scores[t.id] ?? 0}
                          onChange={(e) => setDraft({ base:draftBase, note, scores: { ...scores, [t.id]: +e.target.value } })}
                        />
                        <button
                          title={t.hidden ? 'Показать' : 'Скрыть'}
                          onClick={() =>
                            void action(async () => {
                              await patch(t, { hidden: !t.hidden });
                            })
                          }
                        >
                          {t.hidden ? '◌' : '◉'}
                        </button>
                      </div>
                    ))}
                  </div>
                  <div className="ws-row">
                    <button
                      onClick={() => {
                        clear();
                        setPanel('spawn');
                      }}
                    >
                      ＋ Из бестиария
                    </button>
                    <button
                      onClick={() => {
                        clear();
                        invite([]);
                        setPanel('party');
                      }}
                    >
                      Перенести героя
                    </button>
                  </div>
                  <button
                    onClick={() => {
                      clear();
                      mark(true);
                    }}
                  >
                    {armed ? 'Перенести область' : 'Область засады'}
                  </button>
                  {armed && <button onClick={() => privateEdit({ zone: null })}>Убрать область</button>}
                  <textarea
                    placeholder="Заметка мастера"
                    maxLength={800}
                    value={note}
                    onChange={(e) => setDraft({ base:draftBase, scores, note:e.target.value })}
                  />
                  {conflict && <div role="alert">Подготовку изменил другой мастер. Ваш черновик сохранён в этом окне.
                    <button onClick={() => setDraft(undefined)}>Загрузить с сервера</button>
                    <button onClick={() => setDraft({base:snapshot,note,scores})}>Оставить мои значения</button>
                  </div>}
                  <button disabled={busy || conflict} onClick={() => void action(savePreparation)}>Сохранить подготовку</button>
                  <small>В бой входят открытые фигуры и отмеченные скрытые. Запуск откроет их игрокам.</small>
                  {!ctl.active && (
                    <button
                      onClick={() =>
                        void action(async () => {
                          if (!(await ctl.show())) throw Error('Проверьте версию карты');
                        })
                      }
                    >
                      Показать карту игрокам
                    </button>
                  )}
                  <button className="ws-gold" disabled={busy || conflict || !ctl.active || !targets.length} onClick={start}>
                    {tracker?.active ? 'Перейти к бою' : 'Начать встречу'}
                  </button>
                </>
              )}
            </aside>
          )}
        </>
      )}
      {mode === 2 && (
        <>
          <div className="ws-order">
            {tracker?.active &&
              ctl.initiative.entries.map((t) => (
                <button
                  key={t.id}
                  aria-pressed={tracker.currentEntryId === t.id}
                  onClick={() => board.onSelectTokens(t.tokenId ? [t.tokenId] : [])}
                >
                  <Portrait marker={tokenList.find((v) => v.id === t.tokenId)?.marker} />
                  <small>{t.label}</small> <b>{t.score}</b>
                </button>
              ))}
          </div>
          {selectedToken && (
            <aside className="ws-card">
              <h3>
                <Portrait marker={selectedToken.marker} />
                {selectedToken.name}
                <button onClick={() => board.onSelectTokens([])}>×</button>
              </h3>
              {selectedToken.resources.map(
                (r, i) =>
                  r &&
                  r.maximum > 0 && (
                    <div key={i} className="ws-row">
                      {r.label}
                      {gm && (
                        <button
                          onClick={() =>
                            void action(async () => {
                              await patch(selectedToken, {
                                resources: selectedToken.resources.map((v, j) =>
                                  v && i === j ? { ...v, current: Math.max(0, v.current - 1) } : v,
                                ) as PublicToken['resources'],
                              });
                            })
                          }
                        >
                          −
                        </button>
                      )}
                      <strong>
                        {r.current} / {r.maximum}
                      </strong>
                      {gm && (
                        <button
                          onClick={() =>
                            void action(async () => {
                              await patch(selectedToken, {
                                resources: selectedToken.resources.map((v, j) =>
                                  v && i === j ? { ...v, current: Math.min(v.maximum, v.current + 1) } : v,
                                ) as PublicToken['resources'],
                              });
                            })
                          }
                        >
                          +
                        </button>
                      )}
                    </div>
                  ),
              )}
              {gm && selectedToken.gmNote && (
                <details>
                  <summary>Способности</summary>
                  {selectedToken.gmNote}
                </details>
              )}
            </aside>
          )}
          {dock(gm ? ['Кубики', 'Существа', 'Погода'] : ['Кубики'], (i) => {
            if (i === 0) {
              ctl.roll();
              setPanel('roll');
            } else if (i === 1) change(1);
            else setPanel('light');
          })}
          {panel === 'roll' && (
            <div className="ws-actions">
              {ctl.lastRoll || 'Бросок…'}
              <button onClick={clear}>×</button>
            </div>
          )}
          {gm && tracker?.active && (
            <div className="ws-next">
              <button title="Закончить бой" onClick={()=>{if(window.confirm("Завершить весь бой? Очередь ходов будет закрыта."))ctl.stop()}}>
                ■ Завершить бой
              </button>

            </div>
          )}
        </>
      )}
    </div>
  );
  return (
    <>
      <SpatialBoard
        {...props}
        board={{ ...screenBoard, combatFocus:follow&&full&&mode===2, studioMode: full && mode === 0, studioPlay: full && mode !== 0 }}
        scene={shown}
        create={startVillage}
        wheelMenu={editing ? () => tool(5) : undefined}
        editingWorld={editing}
        placeWorld={full && (editing || zone || source || spawn !== undefined || preview) ? place : undefined}
        photo={photo}
        overlay={full ? controls : null}
      />
      {!full && ctl.active && <a className="ws-hero" href={`/hero.html?campaign=${board.spatialCampaignId}&scene=${board.sceneId}`} target="_blank" rel="noopener noreferrer" title="Выбрать героя или создать фигуру на активной карте">Мои герои ↗</a>}
      {!full && (
        <button className="ws-open" onClick={() => setFull(true)}>
          {gm ? '⚒ Мастерская' : '⚔ Игра'}
        </button>
      )}
    </>
  );
}
