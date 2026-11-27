import { expect, test } from "bun:test";
import { enqueue } from "./queue";

test("runs tasks in FIFO order without overlap, including after rejection", async () => {
  const events: string[] = [];
  const started = Promise.withResolvers<void>();
  const release = Promise.withResolvers<void>();
  const first = enqueue(async () => {
    events.push("first started");
    started.resolve();
    await release.promise;
    events.push("first finished");
    return 1;
  });
  const second = enqueue(() => {
    events.push("second failed");
    throw new Error("native error");
  });
  const third = enqueue(() => {
    events.push("third finished");
    return 3;
  });

  await started.promise;
  try {
    expect(events).toEqual(["first started"]);
  } finally {
    release.resolve();
  }
  expect(await Promise.allSettled([first, second, third])).toEqual([
    { status: "fulfilled", value: 1 },
    { status: "rejected", reason: new Error("native error") },
    { status: "fulfilled", value: 3 },
  ]);
  expect(events).toEqual(["first started", "first finished", "second failed", "third finished"]);
});
