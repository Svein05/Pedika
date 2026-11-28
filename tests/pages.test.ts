import { describe, expect, it, vi } from 'vitest';
import pages from '../pages/worker';

describe('Pages API service binding', () => {
  it('preserves the original authenticated request and private response', async () => {
    const request = new Request('https://develop.pedika.pages.dev/api/commands', {
      method: 'POST', headers: { Origin: 'https://develop.pedika.pages.dev', Authorization: 'Bearer test' },
      body: '{"command":"test"}',
    });
    const privateResponse = Response.json({ revision: 1 }, { headers: { 'Cache-Control': 'no-store' } });
    const fetch = vi.fn(async () => privateResponse);
    const response = await pages.fetch(request, { BACKEND: { fetch } as unknown as Fetcher, ASSETS: {} as Fetcher });
    expect(fetch).toHaveBeenCalledWith(request);
    expect(response).toBe(privateResponse);
  });

  it('fails closed without a backend and never substitutes a demo or static response', async () => {
    const fetch = vi.fn();
    const response = await pages.fetch(new Request('https://pedika.pages.dev/api/state'), { ASSETS: { fetch } as unknown as Fetcher });
    expect(response.status).toBe(503);
    expect(response.headers.get('Cache-Control')).toBe('no-store');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('serves public assets without invoking the API', async () => {
    const fetch = vi.fn(async () => new Response('asset'));
    const request = new Request('https://pedika.pages.dev/');
    expect(await (await pages.fetch(request, { ASSETS: { fetch } as unknown as Fetcher })).text()).toBe('asset');
    expect(fetch).toHaveBeenCalledWith(request);
  });
});
