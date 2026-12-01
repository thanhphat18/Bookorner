import { expect, test, vi } from "vitest";
import type { ReviewDraft } from "../../../src/application/ports/ReviewRepository";
import { ReviewService } from "../../../src/application/services/ReviewService";
import { LocalReviewDraftStorage } from "../../../src/infrastructure/files/LocalReviewDraftStorage";

const book = { id: 1, createdAt: "2026-12-02 00:00:00" };
const first = { text: "**First draft**", keyTakeaway: " first ", rating: 4 };
const second = { ...first, text: "Newer text", rating: 5 };

function fixture() {
  const stored = new Map<string, string>();
  const localStorage = {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => { stored.set(key, value); },
    removeItem: (key: string) => { stored.delete(key); },
  };
  const drafts = new LocalReviewDraftStorage(() => localStorage as Storage);
  const save = vi.fn<(book: typeof book, draft: ReviewDraft) => Promise<boolean>>();
  const service = new ReviewService({ save }, drafts);
  return { service, save, drafts };
}

test("keeps drafts after a failed write and recovers them in a new service", async () => {
  const { service, save, drafts } = fixture();
  service.remember(book, first);
  save.mockRejectedValueOnce(new Error("Disk full")).mockResolvedValueOnce(true);
  await expect(service.save(book, first)).rejects.toThrow("Disk full");
  const reopened = new ReviewService({ save }, drafts);
  expect(reopened.recover(book)).toEqual(first);
  expect(reopened.recover({ ...book, createdAt: "2026-12-02 00:01:00" })).toBeNull();
  await expect(reopened.save(book, first)).resolves.toEqual({ ...first, keyTakeaway: "first" });
  expect(reopened.recover(book)).toBeNull();
});

test("serializes autosaves and an older write preserves the latest recovery copy", async () => {
  const { service, save } = fixture();
  const older = Promise.withResolvers<boolean>();
  const newer = Promise.withResolvers<boolean>();
  save.mockReturnValueOnce(older.promise).mockReturnValueOnce(newer.promise);
  service.remember(book, first);
  const savingFirst = service.save(book, first);
  service.remember(book, second);
  const savingSecond = service.save(book, second);

  await vi.waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  older.resolve(true);
  await savingFirst;
  expect(service.recover(book)).toEqual(second);
  newer.resolve(true);
  await savingSecond;
  expect(save).toHaveBeenLastCalledWith(book, { ...second, keyTakeaway: "first" });
  expect(service.recover(book)).toBeNull();
});

test("keeps newer text in memory when recovery storage is full and removes the stale copy after saving", async () => {
  const { service, save, drafts } = fixture();
  service.remember(book, first);
  vi.spyOn(drafts, "write").mockImplementationOnce(() => { throw new Error("Storage full"); });
  expect(() => service.remember(book, second)).toThrow("Storage full");
  expect(service.recover(book)).toEqual(second);
  expect(drafts.read(book)).toEqual(first);
  save.mockResolvedValueOnce(true);
  await service.save(book, second);
  expect(drafts.read(book)).toBeNull();
  expect(service.recover(book)).toBeNull();
});
