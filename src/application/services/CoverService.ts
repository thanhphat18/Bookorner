import { CoverPath } from "../../domain/value-objects/CoverPath";
import type { CoverStorage } from "../ports/CoverStorage";

export class CoverService {
  constructor(private readonly storage: CoverStorage) {}

  pick() {
    return this.storage.pick();
  }

  async resolveSource(path: string, thumbnail: boolean) {
    return this.storage.resolveSource(CoverPath.of(path), thumbnail);
  }

  cleanup() {
    return this.storage.cleanup();
  }
}
