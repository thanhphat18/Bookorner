export interface Command<Result> {
  execute(): Promise<Result>;
}

export class TaskQueue {
  private tail: Promise<void> = Promise.resolve();

  // O(1) to enqueue. Each outstanding command occupies O(1) space.
  enqueue<Result>(command: Command<Result>): Promise<Result> {
    const result = this.tail.then(() => command.execute());
    this.tail = result.then(() => undefined, () => undefined);
    return result;
  }
}
