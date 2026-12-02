import { expect, test, vi } from "vitest";
import { TaskQueue } from "../../../src/domain/structures/TaskQueue";

test("executes commands in FIFO order and continues after failure", async () => {
  const queue = new TaskQueue();
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => { release = resolve; });
  const events: string[] = [];
  const first = queue.enqueue({
    execute: async () => {
      events.push("started");
      await blocked;
      throw new Error("failed");
    },
  });
  const second = vi.fn(async () => { events.push("second"); return 2; });
  const third = vi.fn(async () => { events.push("third"); return 3; });
  const two = queue.enqueue({ execute: second });
  const three = queue.enqueue({ execute: third });
  await Promise.resolve();
  expect(events).toEqual(["started"]);
  const failure = expect(first).rejects.toThrow("failed");
  release();
  await failure;
  await expect(Promise.all([two, three])).resolves.toEqual([2, 3]);
  expect(events).toEqual(["started", "second", "third"]);
});
