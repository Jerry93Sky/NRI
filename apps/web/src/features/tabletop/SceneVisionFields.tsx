import { useState } from 'react';
import type { PublicToken } from '@nri/contracts';
import type { LinkedSceneSight, SceneObstacle, SceneVision } from '@nri/contracts/geometry';
import './sceneVision.css';

type Profile = NonNullable<SceneVision['profiles']>[number]['profile'];
type Zone = NonNullable<SceneVision['zones']>[number];
type FogArea = NonNullable<SceneVision['fogAreas']>[number];
type Translate = (english: string, russian: string) => string;
type ChangeVision = (mutate: (vision: SceneVision) => SceneVision) => void;

const defaultProfile: Profile = { edition: '2024', blinded: false, capabilities: [{ sense: 'normal' }] };
const senses = [
  ['darkvision', 'Darkvision', 'Тёмное зрение'],
  ['blindsight', 'Blindsight', 'Слепое зрение'],
  ['truesight', 'Truesight', 'Истинное зрение'],
] as const;
const zoneEffects = [
  ['DARKNESS', 'Darkness', 'Темнота'],
  ['MAGICAL_DARKNESS', 'Magical darkness', 'Магическая темнота'],
  ['LIGHT_OBSCUREMENT', 'Light obscurement', 'Лёгкая заслонённость'],
  ['HEAVY_OBSCUREMENT', 'Heavy obscurement', 'Сильная заслонённость'],
] as const;

function NumberField({ name, value, min, max, step = 1, update }: {
  name: string; value: number; min: number; max: number; step?: number; update: (value: number) => void;
}) {
  return <label>{name}<input type="number" value={value} min={min} max={max} step={step} onChange={(event) => {
    const next = event.currentTarget.valueAsNumber;
    if (Number.isFinite(next) && next >= min && next <= max && (step !== 1 || Number.isInteger(next))) update(next);
  }}/></label>;
}

export function SceneVisionFields({ vision, linkedSight, tokens, obstacles, width, height, locked, tr, change }: {
  vision: SceneVision | undefined; tokens: readonly PublicToken[]; obstacles: readonly SceneObstacle[];
  linkedSight?: LinkedSceneSight[] | undefined;
  width: number; height: number; locked: boolean; tr: Translate; change: ChangeVision;
}) {
  const [tokenId, selectToken] = useState('');
  const [zoneId, selectZone] = useState('');
  const [fogId, selectFog] = useState('');
  const [obstacleId, selectObstacle] = useState('');
  const configuration = vision?.profiles?.find((entry) => entry.tokenId === tokenId);
  const token = tokens.find(({ id }) => id === tokenId);
  const linked = linkedSight?.find((entry) => entry.tokenId === tokenId);
  const profile = configuration?.profile ?? linked?.profile ?? defaultProfile;
  const normalRangeCells = configuration ? configuration.normalRangeCells ?? token?.visionRadius ?? 0 :
    linked?.normalRangeCells ?? token?.visionRadius ?? 0;
  const zone = vision?.zones?.find((entry) => entry.id === zoneId);
  const fog = vision?.fogAreas?.find((entry) => entry.id === fogId);
  const obstacle = obstacles.find(({ id }) => id === obstacleId);

  function updateProfile(patch: Partial<Profile>, range = normalRangeCells) {
    if (!tokenId) return;
    change((value) => ({ ...value, profiles: [...(value.profiles ?? []).filter((entry) => entry.tokenId !== tokenId),
      { tokenId, profile: { ...profile, ...patch }, normalRangeCells: range }] }));
  }
  function updateZone(patch: Partial<Zone>) {
    change((value) => ({ ...value, zones: value.zones?.map((row) => row.id === zoneId ? { ...row, ...patch } : row) }));
  }
  function updateFog(patch: Partial<FogArea>) {
    change((value) => ({ ...value, fogAreas: value.fogAreas?.map((row) => row.id === fogId ? { ...row, ...patch } : row) }));
  }

  return <details className="scene-vision-fields">
    <summary>{tr('Vision and fog', 'Зрение и туман')}</summary>
    <fieldset disabled={locked}>
      <label><input type="checkbox" checked={!!vision?.enabled}
        onChange={(event) => { const enabled = event.currentTarget.checked; change((value) => ({ ...value, enabled })); }}/>
        {tr('Light affects vision', 'Свет влияет на обзор')}</label>
      <p>{tr('Turn on fog to use individual vision. An owned token needs a sight range or a special sense.',
        'Включите туман для индивидуального обзора. Токену игрока нужна дальность зрения или особое чувство.')}</p>
      <label><input type="checkbox" checked={!!vision?.shareParty}
        onChange={(event) => { const shareParty = event.currentTarget.checked; change((value) => ({ ...value, shareParty })); }}/>
        {tr('Share party vision', 'Общий текущий обзор группы')}</label>
      <NumberField name={tr('Feet per square for special senses', 'Футов на клетку для особых чувств')}
        value={vision?.feetPerCell ?? 5} min={0.1} max={1000} step={0.1} update={(feetPerCell) => change((value) => ({ ...value, feetPerCell }))}/>
      <label>{tr('Token vision', 'Зрение токена')} <select aria-label={tr('Token vision', 'Зрение токена')} value={tokenId}
        onChange={(event) => selectToken(event.currentTarget.value)}>
        <option value="">{tr('Choose a token', 'Выберите токен')}</option>
        {tokens.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
      </select></label>
      {token && <>
        <p role="status">{configuration ? tr('Manual override', 'Ручное переопределение') : linked ?
          tr('Vision from character sheet', 'Зрение из листа персонажа') : tr('Placement vision', 'Зрение из настроек токена')}</p>
        {linked && <p>{tr(`Walking speed ${linked.speedFt} ft`, `Скорость ходьбы ${linked.speedFt} фт`)}
          {linked.size === 'tiny' ? tr(' · Tiny', ' · Крошечный') : linked.size === 'small' ? tr(' · Small', ' · Маленький') :
            linked.size === 'medium' ? tr(' · Medium', ' · Средний') : ''}</p>}
        <NumberField name={tr('Normal sight range (squares)', 'Дальность обычного зрения (клетки)')}
          value={normalRangeCells} min={0} max={64} step={0.1} update={(range) => updateProfile({}, range)}/>
        <label>{tr('Edition', 'Редакция')} <select value={profile.edition}
          onChange={(event) => updateProfile({ edition: event.currentTarget.value === '2014' ? '2014' : '2024' })}>
          <option value="2014">D&D 2014</option><option value="2024">D&D 2024</option>
        </select></label>
        <label><input type="checkbox" checked={profile.blinded} onChange={(event) => updateProfile({ blinded: event.currentTarget.checked })}/>
          {tr('Blinded', 'Ослеплён')}</label>
        {senses.map(([sense, en, ru]) => {
          const current = profile.capabilities.find((capability) => capability.sense === sense);
          return <NumberField key={sense} name={tr(`${en} (ft)`, `${ru} (фт)`)}
            value={current && 'rangeFt' in current ? current.rangeFt : 0} min={0} max={1000} update={(rangeFt) => {
              const retained = profile.capabilities.filter((capability) => capability.sense !== sense);
              updateProfile({ capabilities: rangeFt > 0 ? [...retained, { sense, rangeFt }] : retained });
            }}/>
        })}
        {configuration && <button className="quiet-button" type="button" onClick={() => change((value) => ({ ...value,
          profiles: value.profiles?.filter((entry) => entry.tokenId !== tokenId),
        }))}>{linked ? tr('Use character vision', 'Использовать зрение из листа') : tr('Reset token vision', 'Сбросить особое зрение')}</button>}
      </>}
    </fieldset>
    <fieldset disabled={locked}>
      <legend>{tr('Darkness and concealment', 'Темнота и заслонённость')}</legend>
      <label>{tr('Vision zone', 'Зона видимости')} <select value={zoneId} onChange={(event) => selectZone(event.currentTarget.value)}>
        <option value="">{tr('Choose a zone', 'Выберите зону')}</option>
        {vision?.zones?.map((item, index) => {
          const description = zoneEffects.find(([effect]) => effect === item.effect)!;
          return <option value={item.id} key={item.id}>{index + 1} · {tr(description[1], description[2])}</option>;
        })}
      </select></label>
      <button className="quiet-button" type="button" disabled={(vision?.zones?.length ?? 0) >= 16} onClick={() => {
        const id = crypto.randomUUID();
        change((value) => ({ ...value, zones: [...(value.zones ?? []), { id, effect: 'MAGICAL_DARKNESS',
          position: { x: Math.floor(width / 2), y: Math.floor(height / 2) }, radius: 48 }] }));
        selectZone(id);
      }}>{tr('Add darkness zone', 'Добавить зону темноты')}</button>
      {zone && <>
        <label>{tr('Zone effect', 'Действие зоны')} <select value={zone.effect} onChange={(event) => {
          const effect = zoneEffects.find(([id]) => id === event.currentTarget.value)?.[0];
          if (effect) updateZone({ effect });
        }}>{zoneEffects.map(([value, en, ru]) => <option key={value} value={value}>{tr(en, ru)}</option>)}</select></label>
        <NumberField name={tr('Zone centre X', 'Центр зоны X')} value={zone.position.x} min={0} max={width}
          update={(x) => updateZone({ position: { ...zone.position, x } })}/>
        <NumberField name={tr('Zone centre Y', 'Центр зоны Y')} value={zone.position.y} min={0} max={height}
          update={(y) => updateZone({ position: { ...zone.position, y } })}/>
        <NumberField name={tr('Zone radius', 'Радиус зоны')} value={zone.radius} min={16} max={2048} update={(radius) => updateZone({ radius })}/>
        <button className="quiet-button" type="button" onClick={() => {
          change((value) => ({ ...value, zones: value.zones?.filter((entry) => entry.id !== zone.id) }));
          selectZone('');
        }}>{tr('Remove darkness zone', 'Удалить зону темноты')}</button>
      </>}
      <label>{tr('Light through barriers', 'Свет через препятствия')} <select value={obstacleId} onChange={(event) => selectObstacle(event.currentTarget.value)}>
        <option value="">{tr('Choose a barrier', 'Выберите препятствие')}</option>
        {obstacles.map(({ id, kind }, index) => <option value={id} key={id}>{index + 1} · {kind === 'DOOR' ? tr('Door', 'Дверь') :
          kind === 'WINDOW' ? tr('Window', 'Окно') : tr('Wall', 'Стена')}</option>)}
      </select></label>
      {obstacle && <label><input type="checkbox" checked={vision?.lightBlocking?.find(({ obstacleId: id }) => id === obstacle.id)?.blocksLight ?? obstacle.blocksVision}
        onChange={(event) => {
          const blocksLight = event.currentTarget.checked;
          change((value) => ({ ...value, lightBlocking: (value.lightBlocking ?? []).filter(({ obstacleId: id }) => id !== obstacle.id)
            .concat(blocksLight === obstacle.blocksVision ? [] : [{ obstacleId: obstacle.id, blocksLight }]) }));
        }}/>{tr('Blocks light', 'Блокирует свет')}</label>}
    </fieldset>
    <fieldset disabled={locked}>
      <legend>{tr('Manual fog areas', 'Ручные области тумана')}</legend>
      <label>{tr('Fog area', 'Область тумана')} <select value={fogId} onChange={(event) => selectFog(event.currentTarget.value)}>
        <option value="">{tr('Choose an area', 'Выберите область')}</option>
        {vision?.fogAreas?.map((item, index) => <option value={item.id} key={item.id}>{index + 1} · {item.effect === 'HIDE'
          ? tr('Hidden', 'Скрыта') : tr('Explored', 'Исследована')}</option>)}
      </select></label>
      <button className="quiet-button" type="button" disabled={(vision?.fogAreas?.length ?? 0) >= 32} onClick={() => {
        const id = crypto.randomUUID();
        change((value) => ({ ...value, fogAreas: [...(value.fogAreas ?? []), { id, effect: 'HIDE', position: { x: 0, y: 0 },
          width: Math.min(width, 96), height: Math.min(height, 96) }] }));
        selectFog(id);
      }}>{tr('Add fog area', 'Добавить область тумана')}</button>
      {fog && <>
        <label>{tr('Area effect', 'Действие области')} <select value={fog.effect}
          onChange={(event) => updateFog({ effect: event.currentTarget.value === 'HIDE' ? 'HIDE' : 'REVEAL_EXPLORED' })}>
          <option value="HIDE">{tr('Hide', 'Скрыть')}</option>
          <option value="REVEAL_EXPLORED">{tr('Mark explored', 'Открыть как исследованную')}</option>
        </select></label>
        <NumberField name={tr('Area X', 'Область X')} value={fog.position.x} min={0} max={width - fog.width}
          update={(x) => updateFog({ position: { ...fog.position, x } })}/>
        <NumberField name={tr('Area Y', 'Область Y')} value={fog.position.y} min={0} max={height - fog.height}
          update={(y) => updateFog({ position: { ...fog.position, y } })}/>
        <NumberField name={tr('Area width', 'Ширина области')} value={fog.width} min={16} max={Math.min(4096, width - fog.position.x)}
          update={(areaWidth) => updateFog({ width: areaWidth })}/>
        <NumberField name={tr('Area height', 'Высота области')} value={fog.height} min={16} max={Math.min(4096, height - fog.position.y)}
          update={(areaHeight) => updateFog({ height: areaHeight })}/>
        <button className="quiet-button" type="button" onClick={() => {
          change((value) => ({ ...value, fogAreas: value.fogAreas?.filter((entry) => entry.id !== fog.id) }));
          selectFog('');
        }}>{tr('Remove fog area', 'Удалить область тумана')}</button>
      </>}
    </fieldset>
  </details>;
}
