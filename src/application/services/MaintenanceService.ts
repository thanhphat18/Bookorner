import { TaskQueue } from "../../domain/structures/TaskQueue";
import type { CoverStorage } from "../ports/CoverStorage";
import type { ExportFormat, LibraryMaintenance } from "../ports/LibraryMaintenance";

export class MaintenanceService {
  private readonly queue = new TaskQueue();

  constructor(
    private readonly library: LibraryMaintenance,
    private readonly covers: Pick<CoverStorage, "cleanup">,
  ) {}

  backup() {
    return this.queue.enqueue({ execute: () => this.library.backup() });
  }

  restore() {
    return this.queue.enqueue({ execute: () => this.library.restore() });
  }

  export(format: ExportFormat) {
    return this.queue.enqueue({ execute: () => this.library.export(format) });
  }

  storageUsage() {
    return this.queue.enqueue({ execute: () => this.library.storageUsage() });
  }

  vacuum() {
    return this.queue.enqueue({ execute: () => this.library.vacuum() });
  }

  cleanupCovers() {
    return this.queue.enqueue({ execute: () => this.covers.cleanup() });
  }
}
