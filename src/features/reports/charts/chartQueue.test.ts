import { describe, expect, it } from 'vitest';

import { createChartQueue } from './chartQueue';

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('createChartQueue', () => {
  it('runs one task at a time, in order', async () => {
    const queue = createChartQueue();
    const first = deferred<string>();
    const started: string[] = [];
    const a = queue.add(() => {
      started.push('a');
      return first.promise;
    });
    const b = queue.add(async () => {
      started.push('b');
      return 'b';
    });
    await tick();
    expect(started).toEqual(['a']);
    expect(queue.size()).toBe(2);
    first.resolve('a');
    expect(await a).toBe('a');
    expect(await b).toBe('b');
    expect(started).toEqual(['a', 'b']);
    await tick();
    expect(queue.size()).toBe(0);
  });

  it('keeps going after a task fails', async () => {
    const queue = createChartQueue();
    const failed = queue.add(async () => {
      throw new Error('busy');
    });
    const next = queue.add(async () => 'ok');
    await expect(failed).rejects.toThrow('busy');
    expect(await next).toBe('ok');
  });
});
