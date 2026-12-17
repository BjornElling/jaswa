import { craftCalculationKey, craftExtensionRequests, craftItemKey, craftRuneKey, extendCraftCalculation,
  reconcileCraftCalculation } from '../../domain/runes/craft-advice/rune-craft-recommendations';
import type { CraftCalculation, CraftRecommendationRequest, CraftRecommendations } from '../../domain/runes/craft-advice/rune-craft-recommendations';
import { askCraftRecommendations, CraftWorkerCrashed } from './craft-recommendation-client';
import type { CraftRecommendationJob } from './craft-recommendation-client';
import { registerAccountJobReset } from './account-job-memory';

type Question = { key: string; request: CraftRecommendationRequest };
type Work = { question: Question; busy: boolean; progress: number; error?: string };
type Snapshot = { calculation: CraftCalculation | null; work: Work | null };

export const craftQuestion = (request: CraftRecommendationRequest): Question => ({ key: craftCalculationKey(request), request });

/* Both disclosures read the same immutable account arrays. Each builds its own
   request, and the scoring key deliberately survives a new account revision. */
export function sameCraftQuestion(left: Question, right: Question) {
  return left.key === right.key && left.request.items === right.request.items && left.request.runes === right.request.runes;
}

function resultMemory() {
  let snapshot: Snapshot = { calculation: null, work: null };
  let job: CraftRecommendationJob | null = null;
  let handled: Question | null = null;
  const readers = new Set<Question>();
  const listeners = new Set<() => void>();

  function publish(calculation: CraftCalculation | null, work: Work | null = null) {
    snapshot = { calculation, work };
    listeners.forEach((listener) => listener());
  }

  function stop() {
    job?.cancel();
    job = null;
  }

  function remember(calculation: CraftCalculation | null) {
    stop();
    handled = null;
    publish(calculation);
  }

  function run(question: Question, asks: readonly CraftRecommendationRequest[],
    settle: (results: CraftRecommendations[]) => CraftCalculation) {
    stop();
    handled = question;
    const started = askCraftRecommendations(asks, (progress) => {
      if (job === started) publish(snapshot.calculation, { question, busy: true, progress });
    });
    job = started;
    publish(snapshot.calculation, { question, busy: true, progress: 0 });
    void started.result.then((results) => {
      if (job !== started) return;
      const answer = settle(results);
      job = null;
      publish(answer);
    }).catch((error: unknown) => {
      if (job !== started) return;
      job = null;
      publish(snapshot.calculation, { question, busy: false, progress: 0,
        error: error instanceof Error ? error.message : new CraftWorkerCrashed().message });
    });
  }

  function calculate(question: Question, keepers: boolean) {
    const { request, key } = question;
    run(question, [request], ([result]) => ({ key, base: request.base, keepers,
      items: [...request.items, ...request.missing].map(craftItemKey), runes: request.runes.map(craftRuneKey), result }));
  }

  /* Wait for every disclosure to release its old inputs and register the new
     ones. A handoff between readers must neither stop nor restart a job. */
  function synchronize() {
    const { calculation, work } = snapshot;
    if (work && [...readers].some(reader => sameCraftQuestion(reader, work.question))) return;
    if (work) {
      stop();
      handled = null;
      publish(calculation);
    }
    if (!calculation) return;
    const question = [...readers].find(reader => reader.key === calculation.key);
    if (!question || (handled && sameCraftQuestion(handled, question))) return;
    handled = question;
    const { request } = question;
    const items = [...request.items, ...request.missing];
    const reconciled = reconcileCraftCalculation(calculation, items, request.runes);
    const asks = craftExtensionRequests(request, reconciled);
    if (asks.length) {
      run(question, asks, results => extendCraftCalculation(calculation, results, items, request.runes));
    } else {
      /* A quantity change or removal is already complete. Retire obsolete keys
         even when none of the removed items had a recommendation. */
      publish({ ...calculation, items: items.map(craftItemKey), runes: request.runes.map(craftRuneKey), result: reconciled.result });
    }
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    watch(question: Question) {
      readers.add(question);
      queueMicrotask(synchronize);
      return () => { readers.delete(question); queueMicrotask(synchronize); };
    },
    calculate,
    cancel() {
      /* Keep this revision handled so the other reader cannot restart it. */
      stop();
      publish(snapshot.calculation);
    },
    remember,
  };
}

/** One complete answer for the box's two views, retained across workspace navigation. */
export const craftResultMemory = resultMemory();

/** What's missing judges absent items too, so it has its own job and answer. */
export const missingCraftResultMemory = resultMemory();
registerAccountJobReset(() => { craftResultMemory.remember(null); missingCraftResultMemory.remember(null); });
