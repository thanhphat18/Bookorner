import { convertFileSrc, invoke } from "@tauri-apps/api/core";
import { appDataDir } from "@tauri-apps/api/path";
import type { CoverCleanupReport, CoverSelection, CoverStorage } from "../../application/ports/CoverStorage";
import type { CoverPath } from "../../domain/value-objects/CoverPath";

export class TauriCoverStorage implements CoverStorage {
  private root?: Promise<string>;

  pick(): Promise<CoverSelection | null> {
    return invoke("pick_cover");
  }

  async resolveSource(path: CoverPath, thumbnail = false): Promise<string> {
    this.root ??= appDataDir().then(
      (directory) => `${directory.replace(/[\\/]+$/, "")}/covers`,
      (error: unknown) => {
        this.root = undefined;
        throw error;
      },
    );
    const managed = /^managed-v1\/[a-f0-9]{32}-[a-f0-9]{32}\.jpg$/.test(path.value);
    const relative = thumbnail && managed ? `thumbs/${path.value}` : path.value;
    return convertFileSrc(`${await this.root}/${relative}`);
  }

  cleanup(): Promise<CoverCleanupReport> {
    return invoke("cleanup_covers");
  }
}
