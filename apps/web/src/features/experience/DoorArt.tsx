import { useState, type CSSProperties } from 'react';
import { defaultCampaignDoor, type CampaignDoor } from '@nri/contracts/campaign-doors';

type Props = {
  appearance?: CampaignDoor;
  image?: string;
  eager?: boolean;
  createDoor?: boolean;
};

const symbolGlyph = { none: '', sun: '☼', compass: '✦', keyhole: '◈' };

export function DoorArt({ appearance = defaultCampaignDoor, image, eager = false, createDoor = false }: Props) {
  const [loadedSource, setLoadedSource] = useState('');
  const lighting = {
    '--beam': appearance.lightColor,
    '--beam-strength': appearance.lightIntensity / 100,
  } as CSSProperties;
  const loading = eager ? 'eager' : 'lazy';
  if (appearance.mode === 'studio' && !createDoor) {
    return <span className="door-painting crafted-door" data-mode="studio" data-ready="true"
      data-material={appearance.material} data-frame={appearance.frame} data-base={appearance.base}
      style={{ ...lighting, '--leaf-color': appearance.leafColor, '--frame-color': appearance.frameColor, '--trim-color': appearance.trimColor } as CSSProperties}
      aria-hidden="true">
      <span className="crafted-wall" />
      <span className="crafted-frame" />
      <span className="door-inside" />
      <span className="door-leaf crafted-leaf" data-ornament={appearance.ornament}>
        <span className="crafted-panel" />
        {appearance.symbol !== 'none' && <span className="crafted-symbol">{symbolGlyph[appearance.symbol]}</span>}
        <span className="crafted-handle" data-hardware={appearance.hardware} />
      </span>
    </span>;
  }
  if (appearance.mode === 'image' && !createDoor) {
    return <span className="door-painting photo-door" data-mode="image" data-ready={Boolean(image) && loadedSource === image}
      style={lighting} aria-hidden="true">
      <span className="photo-glow" />
      {image && <img className="door-photo" src={image} alt="" decoding="async" loading={loading} onLoad={() => setLoadedSource(image)} />}
    </span>;
  }
  const theme = createDoor ? 'new' : appearance.mode === 'illustrated' ? appearance.illustration : 'hearth';
  const source = '/everdoor/doors/' + theme + '.webp';
  return <span className="door-painting" data-mode="illustrated" data-painting={theme} data-ready={loadedSource === source}
    style={lighting} aria-hidden="true">
    <img className="door-wall" src={source} alt="" decoding="async" loading={loading} />
    <span className="door-inside" />
    <img className="door-leaf" src={source} alt="" decoding="async" loading={loading} onLoad={() => setLoadedSource(source)} />
  </span>;
}
