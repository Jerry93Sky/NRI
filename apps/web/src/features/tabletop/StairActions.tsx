import { useEffect, useState } from 'react';
import type { PublicToken } from '@nri/contracts';
import type { SceneStairChoice } from '@nri/contracts/map-studio';
import { api } from '../../services/api';

type Props = {
  sceneId: string; tokens: PublicToken[]; viewerId: string; gm: boolean; ru: boolean; connected: boolean;
  onTraverse: (sceneId: string, tokenId: string) => Promise<void>; report: (message: string) => void;
};
export function StairActions({ sceneId, tokens, viewerId, gm, ru, connected, onTraverse, report }: Props) {
  const [choices, setChoices] = useState<SceneStairChoice[]>([]);
  const [busy, setBusy] = useState(false);
  const versions = tokens.filter(token => token.sceneId === sceneId && (gm || token.ownerUserId === viewerId))
    .map(token => token.id + ':' + token.version).sort().join(',');
  const endpoint = '/api/scenes/' + sceneId + '/stairs';
  useEffect(() => {
    let current = true;
    setChoices([]);
    if (!versions || !connected) return;
    let timer: number;
    const load = (retries: number) => {
      void api<SceneStairChoice[]>(endpoint).then(result => {
        if (current) setChoices(result);
      }).catch(() => {
        if (current && retries > 0) timer = window.setTimeout(() => load(retries - 1), 350);
      });
    };
    timer = window.setTimeout(() => load(2), 90);
    return () => { current = false; window.clearTimeout(timer); };
  }, [versions, connected, endpoint]);
  if (!choices.length) return null;
  return <section className="stair-actions" aria-label={ru ? 'Переход между этажами' : 'Floor transitions'}>
    {choices.map(choice => {
      const token = tokens.find(item => item.id === choice.tokenId);
      if (!token) return null;
      const action = choice.direction === 'UP' ? (ru ? 'Подняться' : 'Go upstairs') : (ru ? 'Спуститься' : 'Go downstairs');
      return <button key={choice.stairId + choice.tokenId} type="button" className="button secondary" disabled={busy || !connected}
        onClick={() => {
          setBusy(true);
          void api<{ sceneId: string; tokenId: string }>(endpoint + '/traverse', {
            method: 'POST', body: JSON.stringify({ ...choice, direction: undefined, expectedVersion: token.version }),
          }).then(result => onTraverse(result.sceneId, result.tokenId), error => {
            report(error.message === 'STAIR_UNAVAILABLE' ? (ru ? 'Лестница или площадка сейчас недоступна.' : 'The staircase or landing is unavailable.') :
              (ru ? 'Переход не удался. Проверьте положение токена.' : 'Could not change floors. Check the token position.'));
          }).finally(() => setBusy(false));
        }}>{action} · {token.name}</button>;
    })}
  </section>;
}
