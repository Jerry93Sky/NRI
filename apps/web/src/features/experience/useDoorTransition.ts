import { useEffect, useRef, useState } from 'react';
import { api } from '../../services/api';
import type { Campaign } from '../tabletop/models';
import { motionDelay } from './motion';

export type DoorPhase = 'CLOSED' | 'HOVER' | 'OPENING' | 'TRANSITION' | 'CANCELLED' | 'ERROR';
type Transition = { id: string; phase: DoorPhase };

export function useDoorTransition(onEnter: (entry: Campaign) => void) {
  const [transition, setTransition] = useState<Transition>({ id: '', phase: 'CLOSED' });
  const active = useRef<AbortController | null>(null);
  const cancel = () => {
    const request = active.current;
    if (!request) return;
    active.current = null;
    request.abort();
    setTransition((current) => ({ ...current, phase: 'CANCELLED' }));
  };
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') cancel(); };
    const onVisibility = () => { if (document.hidden) cancel(); };
    document.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('visibilitychange', onVisibility);
      active.current?.abort();
      active.current = null;
    };
  }, []);

  async function open(id: string) {
    if (active.current) return;
    const request = new AbortController();
    active.current = request;
    setTransition({ id, phase: 'OPENING' });
    const deadline = window.setTimeout(() => {
      if (active.current !== request) return;
      active.current = null;
      request.abort();
      setTransition({ id, phase: 'ERROR' });
    }, 10000);
    try {
      // Only the fresh, membership-filtered catalogue can authorize this navigation.
      const [available] = await Promise.all([
        api<Campaign[]>('/api/campaigns', { signal: request.signal, cache: 'no-store' }),
        motionDelay(245, request.signal),
      ]);
      if (request.signal.aborted) return;
      const entry = available.find((item) => item.campaign.id === id);
      if (!entry) throw new Error('CAMPAIGN_UNAVAILABLE');
      setTransition({ id, phase: 'TRANSITION' });
      await motionDelay(145, request.signal);
      if (!request.signal.aborted) onEnter(entry);
    } catch {
      if (active.current === request) setTransition({ id, phase: 'ERROR' });
    } finally {
      clearTimeout(deadline);
      if (active.current === request) active.current = null;
    }
  }

  return {
    transition, open, cancel,
    hover(id: string) { if (!active.current) setTransition({ id, phase: 'HOVER' }); },
    leave(id: string) {
      if (!active.current) setTransition((current) => current.id === id && current.phase === 'HOVER' ? { id, phase: 'CLOSED' } : current);
    },
  };
}
