/**
 * One chart call at a time. inventory-api runs at most three analytics requests at once per
 * server and answers 503 to the ones that cannot wait (`HeavyKind.ANALYTICS`), so a screen with
 * several charts sends them one after another, in the order they were asked for.
 *
 * Pure: no Expo or React Native import.
 */
export interface ChartQueue {
  /** Runs `task` after every task added before it has finished (whether it failed or not). */
  add<T>(task: () => Promise<T>): Promise<T>;
  /** How many tasks are waiting or running. */
  size(): number;
}

export function createChartQueue(): ChartQueue {
  let tail: Promise<unknown> = Promise.resolve();
  let waiting = 0;
  return {
    add<T>(task: () => Promise<T>): Promise<T> {
      waiting += 1;
      const run = tail.then(task, task);
      tail = run.then(
        () => {
          waiting -= 1;
        },
        () => {
          waiting -= 1;
        },
      );
      return run;
    },
    size: () => waiting,
  };
}
