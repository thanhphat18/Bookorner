import type { CoverPath } from "../../domain/value-objects/CoverPath";

export interface CoverStorage {
  resolveSource(path: CoverPath): Promise<string>;
}
