import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { UndoStack } from "../../src/domain/structures/UndoStack";
import { MarkdownText } from "../../src/ui/components/MarkdownText";

test("renders Markdown formatting and skips HTML and image requests", () => {
  const html = renderToStaticMarkup(<MarkdownText text={"# Heading\n\n- **bold**\n\n<script>unsafe</script>\n\n![Cover](https://example.com/cover.png)"} />);
  expect(html).toContain("<h1>Heading</h1>");
  expect(html).toContain("<li><strong>bold</strong></li>");
  expect(html).toContain("Cover");
  expect(html).not.toMatch(/<script|<img|https:\/\//);
});

test("undoes and redoes text edits, clearing redo when the user makes a new edit", () => {
  const history = new UndoStack("Start");
  history.edit("A");
  history.edit("B");
  expect(history.undo()).toBe("A");
  expect(history.redo()).toBe("B");
  expect(history.undo()).toBe("A");
  expect(history.undo()).toBe("Start");
  expect(history.edit("New")).toBe("New");
  expect(history.canRedo).toBe(false);
  expect(history.undo()).toBe("Start");
});
