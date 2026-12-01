export class TextEditCommand {
  constructor(readonly before: string, readonly after: string) {}
  execute(): string { return this.after; }
  undo(): string { return this.before; }
}

export class UndoStack {
  private readonly past: TextEditCommand[] = [];
  private readonly future: TextEditCommand[] = [];

  constructor(private text: string) {}

  get value(): string { return this.text; }
  get canUndo(): boolean { return this.past.length > 0; }
  get canRedo(): boolean { return this.future.length > 0; }

  edit(next: string): string {
    if (next === this.text) return this.text;
    const command = new TextEditCommand(this.text, next);
    // Push and pop are amortized O(1). Eviction shifts at most 100 snapshots.
    this.past.push(command);
    if (this.past.length > 100) this.past.shift();
    this.future.length = 0;
    this.text = command.execute();
    return this.text;
  }

  undo(): string {
    const command = this.past.pop();
    if (!command) return this.text;
    this.future.push(command);
    this.text = command.undo();
    return this.text;
  }

  redo(): string {
    const command = this.future.pop();
    if (!command) return this.text;
    this.past.push(command);
    this.text = command.execute();
    return this.text;
  }
}
