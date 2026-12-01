import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, expect, test, vi } from "vitest";
import { createBookRepository } from "../../src/infrastructure/composition";

afterEach(() => {
  clearMocks();
  vi.unstubAllGlobals();
});

test("wires inserts and reads to the preloaded SQLite connection", async () => {
  const book = { id: 7, title: "Bookorner" };
  vi.stubGlobal("window", {});
  const invoke = vi.fn().mockReturnValueOnce([1, book.id]).mockReturnValueOnce([book]);
  mockIPC(invoke);
  const repository = createBookRepository();

  await expect(repository.insert(book.title)).resolves.toEqual(book);
  await expect(repository.list()).resolves.toEqual([book]);
  expect(invoke).toHaveBeenCalledTimes(2);
  expect(invoke).toHaveBeenNthCalledWith(1, "plugin:sql|execute", expect.objectContaining({
    db: "sqlite:bookorner.db",
    values: [book.title],
  }));
  expect(invoke).toHaveBeenNthCalledWith(2, "plugin:sql|select", expect.objectContaining({
    db: "sqlite:bookorner.db",
    values: [],
  }));
});
