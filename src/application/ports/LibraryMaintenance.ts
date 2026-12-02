export interface BackupReport {
  readonly path: string;
  readonly pruneWarning: string | null;
}

export interface StorageUsage {
  readonly databaseBytes: number;
  readonly coversBytes: number;
  readonly backupBytes: number;
}

export type ExportFormat = "json" | "csv";

export interface LibraryMaintenance {
  backup(): Promise<BackupReport>;
  restore(): Promise<void>;
  export(format: ExportFormat): Promise<boolean>;
  storageUsage(): Promise<StorageUsage>;
  vacuum(): Promise<void>;
}
