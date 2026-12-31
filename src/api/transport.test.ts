import { describe, expect, it } from 'vitest';

import {
  createTransport,
  NotAuthenticated,
  NotReachable,
  refusalOf,
  ServerRefusal,
  type FetchLike,
} from './transport';

function answer(status: number, body: unknown): Response {
  return new Response(typeof body === 'string' ? body : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function fakeFetch(respond: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  const fetch: FetchLike = async (url, init) => {
    calls.push({ url, init });
    return respond(url, init);
  };
  return { fetch, calls };
}

describe('transport', () => {
  it('sends JSON with Accept and Content-Type and resolves the envelope data', async () => {
    const { fetch, calls } = fakeFetch(() => answer(200, { success: true, data: { a: 1 } }));
    const t = createTransport(fetch);
    await expect(
      t.send('POST', 'https://x/api', { Authorization: 'Bearer k' }, { q: 1 }),
    ).resolves.toEqual({ a: 1 });
    const headers = calls[0].init.headers as Record<string, string>;
    expect(headers).toMatchObject({
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Authorization: 'Bearer k',
    });
    expect(calls[0].init.body).toBe('{"q":1}');
  });

  it('sends no body and no Content-Type for a GET', async () => {
    const { fetch, calls } = fakeFetch(() => answer(200, { success: true, data: [] }));
    await createTransport(fetch).send('GET', 'https://x/api', {}, undefined);
    expect(calls[0].init.body).toBeUndefined();
    expect((calls[0].init.headers as Record<string, string>)['Content-Type']).toBeUndefined();
  });

  it('a 401 with the envelope is NotAuthenticated with the server text', async () => {
    const { fetch } = fakeFetch(() =>
      answer(401, { success: false, data: { message: 'Invalid email or password', status: 401 } }),
    );
    const error = (await createTransport(fetch)
      .send('POST', 'https://x', {}, {})
      .catch((e: unknown) => e)) as NotAuthenticated;
    expect(error).toBeInstanceOf(NotAuthenticated);
    expect(error.message).toBe('Invalid email or password');
  });

  it('a 4xx with the envelope is a ServerRefusal, word for word, with data.code', async () => {
    const { fetch } = fakeFetch(() =>
      answer(400, {
        success: false,
        data: { message: 'Insufficient stock for product: Maggi', code: 'INSUFFICIENT_STOCK' },
        error: 'ignored when data.message is there',
      }),
    );
    const error = (await createTransport(fetch)
      .send('POST', 'https://x', {}, {})
      .catch((e: unknown) => e)) as ServerRefusal;
    expect(error).toBeInstanceOf(ServerRefusal);
    expect(error.message).toBe('Insufficient stock for product: Maggi');
    expect(error.code).toBe('INSUFFICIENT_STOCK');
    expect(error.planProblem).toBe(false);
  });

  it('a 402 is a plan problem', () => {
    const error = refusalOf(402, { success: false, error: 'Plan or trial has expired' });
    expect(error).toBeInstanceOf(ServerRefusal);
    expect((error as ServerRefusal).planProblem).toBe(true);
    expect(error.message).toBe('Plan or trial has expired');
  });

  it.each([
    ['a 5xx', () => answer(503, { success: false, error: 'busy' }), 'SERVER_ERROR'],
    ['an answer that is not JSON', () => answer(200, '<html>proxy</html>'), 'BAD_ANSWER'],
    ['a 2xx without success', () => answer(200, { data: 1 }), 'BAD_ANSWER'],
    ['a 4xx without a message', () => answer(404, { success: false }), 'BAD_ANSWER'],
  ])('%s is NotReachable', async (_name, respond, reason) => {
    const { fetch } = fakeFetch(respond);
    const error = (await createTransport(fetch)
      .send('GET', 'https://x', {}, undefined)
      .catch((e: unknown) => e)) as NotReachable;
    expect(error).toBeInstanceOf(NotReachable);
    expect(error.reason).toBe(reason);
  });

  it('a rejected fetch is NotReachable CONNECTION, an abort is TIMEOUT', async () => {
    const refused = createTransport(async () => {
      throw new TypeError('Network request failed');
    });
    expect(
      (
        (await refused
          .send('GET', 'https://x', {}, undefined)
          .catch((e: unknown) => e)) as NotReachable
      ).reason,
    ).toBe('CONNECTION');
    const slow = createTransport(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init.signal?.addEventListener('abort', () =>
            reject(Object.assign(new Error('aborted'), { name: 'AbortError' })),
          );
        }),
    );
    expect(
      (
        (await slow
          .send('GET', 'https://x', {}, undefined, 5)
          .catch((e: unknown) => e)) as NotReachable
      ).reason,
    ).toBe('TIMEOUT');
  });

  // --- wave 4: busy answers ---
  it('a busy 503 keeps its Retry-After', async () => {
    const { fetch } = fakeFetch(
      () =>
        new Response(JSON.stringify({ success: false, error: 'Analytics are busy right now.' }), {
          status: 503,
          headers: { 'Content-Type': 'application/json', 'Retry-After': '10' },
        }),
    );
    const error = await createTransport(fetch)
      .send('GET', 'https://api.test/analytics/sales', {}, undefined)
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(NotReachable);
    expect((error as NotReachable).status).toBe(503);
    expect((error as NotReachable).retryAfterSeconds).toBe(10);
  });
});
