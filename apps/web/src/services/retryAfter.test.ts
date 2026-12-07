import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from './api';
import { retryAfterDelay, waitToRetry } from './retryAfter';

const rateLimited = (value: string) => new Response(JSON.stringify({ error: 'RATE_LIMITED' }), {
  status: 429, headers: { 'Retry-After': value },
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Retry-After on HTTP reads', () => {
  it('respects relative and absolute waits, adds jitter and refuses unbounded automatic retries', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-01T10:00:00Z'));
    const delta = retryAfterDelay(new Headers({ 'Retry-After': '3' }))!;
    const date = retryAfterDelay(new Headers({ 'Retry-After': 'Sun, 01 Mar 2026 10:00:03 GMT' }))!;
    expect(delta).toBeGreaterThan(3000);
    expect(delta).toBeLessThan(3500);
    expect(date).toBeGreaterThan(3000);
    expect(date).toBeLessThan(3500);
    expect(retryAfterDelay(new Headers({ 'Retry-After': '90' }))).toBeNull();
    expect(retryAfterDelay(new Headers({ 'Retry-After': 'invalid' }))).toBeNull();
  });

  it('retries a throttled read once without replaying a write', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockResolvedValueOnce(rateLimited('1')).mockResolvedValueOnce(Response.json({ ready: true }));
    vi.stubGlobal('fetch', fetch);
    const reading = api('/api/projection');
    await vi.advanceTimersByTimeAsync(999);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.runAllTimersAsync();
    await expect(reading).resolves.toEqual({ ready: true });
    expect(fetch).toHaveBeenCalledTimes(2);

    fetch.mockResolvedValueOnce(rateLimited('1'));
    await expect(api('/api/command', { method: 'POST' })).rejects.toThrow('RATE_LIMITED');
    await vi.runAllTimersAsync();
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it('cancels a scheduled retry when its view is closed', async () => {
    vi.useFakeTimers();
    const controller = new AbortController();
    const waiting = expect(waitToRetry(1000, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    controller.abort();
    await waiting;
    expect(vi.getTimerCount()).toBe(0);
  });
});
