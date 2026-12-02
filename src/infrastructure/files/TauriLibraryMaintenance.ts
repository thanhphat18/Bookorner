import { invoke } from "@tauri-apps/api/core";
import type { BackupReport, ExportFormat, LibraryMaintenance, StorageUsage } from "../../application/ports/LibraryMaintenance";

export class TauriLibraryMaintenance implements LibraryMaintenance {
  backup(): Promise<BackupReport> {
    return invoke("create_backup_zip");
  }

  restore(): Promise<void> {
    return invoke("restore_backup_zip");
  }

  export(format: ExportFormat): Promise<boolean> {
    return invoke("export_library", { format });
  }

  storageUsage(): Promise<StorageUsage> {
    return invoke("storage_usage");
  }

  vacuum(): Promise<void> {
    return invoke("vacuum_database");
  }
}
