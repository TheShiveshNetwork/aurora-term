import { describe, expect, it } from 'vitest';
import { runOnThread, stopRuns } from '../src/runs/threads';

const aborted = (signal: AbortSignal) =>
  new Promise<string>((resolve) => signal.addEventListener('abort', () => resolve('aborted')));

describe('runOnThread', () => {
  it('runs one after the other, also after a failure', async () => {
    const order: string[] = [];
    const first = runOnThread('t', async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      order.push('first');
      throw new Error('failed');
    });
    const second = runOnThread('t', async () => order.push('second'));
    await expect(first).rejects.toThrow('failed');
    await second;
    expect(order).toEqual(['first', 'second']);
  });

  it('stops the current run and those that wait, but no other thread', async () => {
    const current = runOnThread('t', aborted);
    const waiting = runOnThread('t', async () => 'started');
    const other = runOnThread('other', async (signal) => signal);
    await Promise.resolve();
    expect(stopRuns('t')).toBe(true);
    await expect(current).resolves.toBe('aborted');
    await expect(waiting).rejects.toThrow('stopped');
    expect((await other).aborted).toBe(false);
  });

  it('can be used again after a stop', async () => {
    const current = runOnThread('t', aborted);
    await Promise.resolve();
    stopRuns('t');
    await current;
    expect(stopRuns('t')).toBe(false);
    await expect(runOnThread('t', async (signal) => signal.aborted)).resolves.toBe(false);
  });
});
