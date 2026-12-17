import { afterEach, describe, expect, it, vi } from 'vitest';
import { blankPreferences } from '../../domain/profiles/preference-defaults';
import type { CraftRecommendationRequest, CraftRecommendations } from '../../domain/runes/craft-advice/rune-craft-recommendations';
import { clearAccountJobMemory } from './account-job-memory';
import * as client from './craft-recommendation-client';
import { craftQuestion, craftResultMemory as box, missingCraftResultMemory as missing, sameCraftQuestion } from './craft-result-memory';

const request = (): CraftRecommendationRequest => ({
  items: [], missing: [], runes: [], base: new Map(), roles: [], settings: blankPreferences().runePotential,
  roll: 'average', preferGpu: false,
});
const answer: CraftRecommendations = { candidates: [], backend: 'cpu', comparisons: 0, durationMs: 1 };
const tick = () => new Promise<void>(resolve => queueMicrotask(resolve));

/* Leave replies deliverable after cancellation to catch an old execution
   publishing over its successor, even for the very same question. */
function workers() {
  const jobs: Array<ReturnType<typeof pending>> = [];
  function pending(progress: (fraction: number) => void) {
    const { promise, resolve, reject } = Promise.withResolvers<CraftRecommendations[]>();
    return { result: promise, finish: () => resolve([answer]), reject, progress, cancel: vi.fn() };
  }
  vi.spyOn(client, 'askCraftRecommendations').mockImplementation((_, progress) => {
    const job = pending(progress);
    jobs.push(job);
    return job;
  });
  return jobs;
}

afterEach(() => {
  clearAccountJobMemory();
  vi.restoreAllMocks();
});

describe('Gems & Grinds jobs', () => {
  it('keeps a job through a handoff, releases the last reader and ignores late replies', async () => {
    const jobs = workers();
    const first = craftQuestion(request());
    const second = craftQuestion({ ...first.request });
    const close = box.watch(first);
    box.calculate(first, false);
    close();
    const release = box.watch(second);
    await tick();
    jobs[0].progress(0.4);
    expect(box.getSnapshot().work?.progress).toBe(0.4);
    expect(jobs[0].cancel).not.toHaveBeenCalled();
    release();
    await tick();
    expect(jobs[0].cancel).toHaveBeenCalledOnce();
    box.calculate(second, true);
    jobs[0].progress(1);
    jobs[0].finish();
    await tick();
    expect(box.getSnapshot().work?.progress).toBe(0);
    expect(box.getSnapshot().calculation).toBeNull();
    jobs[1].finish();
    await tick();
    expect(box.getSnapshot().calculation?.keepers).toBe(true);
  });

  it('isolates rolls and missing items and invalidates both jobs on account reset', async () => {
    const jobs = workers();
    const first = craftQuestion(request());
    const other = craftQuestion({ ...first.request, roll: 'maximum' });
    expect(sameCraftQuestion(first, other)).toBe(false);
    expect(sameCraftQuestion(first, craftQuestion(request()))).toBe(false);
    box.calculate(first, false);
    missing.calculate(first, false);
    box.calculate(other, false);
    expect(jobs[0].cancel).toHaveBeenCalledOnce();
    expect(jobs[1].cancel).not.toHaveBeenCalled();
    clearAccountJobMemory();
    for (const job of jobs) {
      expect(job.cancel).toHaveBeenCalledOnce();
      job.finish();
    }
    await tick();
    for (const memory of [box, missing]) expect(memory.getSnapshot()).toEqual({ calculation: null, work: null });
  });

  it('retains the answer on failure, shares the error and retries only on request', async () => {
    const jobs = workers();
    const question = craftQuestion(request());
    const close = box.watch(question);
    box.calculate(question, false);
    jobs[0].finish();
    await tick();
    const saved = box.getSnapshot().calculation;
    box.calculate(question, false);
    jobs[1].reject(new Error('Failed to score'));
    await tick();
    const release = box.watch(craftQuestion({ ...question.request }));
    await tick();
    expect(box.getSnapshot().calculation).toBe(saved);
    expect(box.getSnapshot().work?.error).toBe('Failed to score');
    expect(jobs).toHaveLength(2);
    box.calculate(question, false);
    jobs[2].finish();
    await tick();
    expect(box.getSnapshot().work).toBeNull();
    expect(box.getSnapshot().calculation).not.toBe(saved);
    close();
    release();
  });
});
