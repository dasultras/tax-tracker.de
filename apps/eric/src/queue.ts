let tail = Promise.resolve();

export function enqueue<T>(task: () => T | Promise<T>): Promise<T> {
  const result = tail.then(task);
  tail = result.then(
    () => {},
    () => {},
  );
  return result;
}
