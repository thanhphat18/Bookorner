import type { CoverPath } from "../../domain/value-objects/CoverPath";

export interface CoverSelection {
  readonly source: string;
  readonly name: string;
}

export type CoverChange =
  | { readonly kind: "replace"; readonly source: string }
  | { readonly kind: "remove" };

export interface CoverCleanupReport {
  readonly filesRemoved: number;
  readonly bytesFreed: number;
  readonly filesFailed: number;
}

export interface CoverStorage {
  pick(): Promise<CoverSelection | null>;
  resolveSource(path: CoverPath, thumbnail?: boolean): Promise<string>;
  cleanup(): Promise<CoverCleanupReport>;
}
