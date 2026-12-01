import { clearMocks, mockIPC, mockConvertFileSrc } from "@tauri-apps/api/mocks";
import { afterEach, expect, test, vi } from "vitest";
import { createCoverService } from "../../../src/infrastructure/composition";

afterEach(() => {
  clearMocks();
  vi.unstubAllGlobals();
});

test("resolves managed thumbnails and existing relative paths with one directory lookup", async () => {
  vi.stubGlobal("window", {});
  mockConvertFileSrc("macos");
  const invoke = vi.fn().mockReturnValue("/App Data/Bookorner/");
  mockIPC(invoke);
  const covers = createCoverService();
  const filename = `${"a".repeat(32)}-${"b".repeat(32)}.jpg`;
  const path = `managed-v1/${filename}`;
  const url = (relative: string) => `asset://localhost/${encodeURIComponent(`/App Data/Bookorner/covers/${relative}`)}`;

  await expect(covers.resolveSource(path, true)).resolves.toBe(url(`thumbs/managed-v1/${filename}`));
  await expect(covers.resolveSource(path, false)).resolves.toBe(url(path));
  await expect(covers.resolveSource("legacy cover.webp", true)).resolves.toBe(url("legacy cover.webp"));
  await expect(covers.resolveSource("../original.jpg", false)).rejects.toThrow("relative path");
  expect(invoke).toHaveBeenCalledOnce();
});

test("passes picker cancellation and the cleanup report through the storage port", async () => {
  vi.stubGlobal("window", {});
  const report = { filesRemoved: 2, bytesFreed: 1200, filesFailed: 0 };
  const selected = { source: "/photos/front.jpg", name: "front.jpg" };
  const invoke = vi.fn().mockReturnValueOnce(null).mockReturnValueOnce(selected).mockReturnValueOnce(report);
  mockIPC(invoke);
  const covers = createCoverService();

  await expect(covers.pick()).resolves.toBeNull();
  await expect(covers.pick()).resolves.toEqual(selected);
  await expect(covers.cleanup()).resolves.toEqual(report);
  expect(invoke.mock.calls.map(([command]) => command)).toEqual(["pick_cover", "pick_cover", "cleanup_covers"]);
});
