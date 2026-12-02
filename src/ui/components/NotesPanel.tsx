import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import type { NoteService } from "../../application/services/NoteService";
import { noteKinds, type Note, type NoteKind } from "../../domain/entities/Note";
import { NotFoundError } from "../../domain/errors/NotFoundError";
import { ValidationError } from "../../domain/errors/ValidationError";
import { UndoStack } from "../../domain/structures/UndoStack";
import { captureShortcuts, type CaptureKind, type CapturePreferences } from "../../lib/readingPreferences";
import { isCommandKey } from "../keyboard";
import { MarkdownEditor } from "./MarkdownEditor";
import { MarkdownText } from "./MarkdownText";

const labels: Record<NoteKind, string> = { note: "Note", quote: "Quote", highlight: "Highlight", idea: "Idea" };
const control = "rounded-lg border border-slate-400 bg-white px-3 py-2 dark:bg-slate-900";

export function NotesPanel({ service, bookId, shortcuts, currentPage }: {
  readonly service: NoteService;
  readonly bookId: number;
  readonly shortcuts?: CapturePreferences;
  readonly currentPage?: number | null;
}) {
  const [notes, setNotes] = useState<readonly Note[] | null>(null);
  const [filter, setFilter] = useState<NoteKind | "all">("all");
  const [loadError, setLoadError] = useState(false);
  const [editing, setEditing] = useState<Note | CaptureKind | null>(null);
  const [remove, setRemove] = useState<Note | null>(null);
  const [removing, setRemoving] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  useEffect(() => {
    let active = true;
    service.list(bookId).then(
      (saved) => { if (active) setNotes(saved); },
      () => { if (active) setLoadError(true); },
    );
    return () => { active = false; };
  }, [service, bookId]);

  async function deleteNote() {
    if (!remove || removing) return;
    const target = remove;
    setRemoving(true);
    setDeleteError("");
    try {
      await service.delete(bookId, target.id);
      setNotes((previous) => previous?.filter((note) => note.id !== target.id) ?? null);
      setRemove(null);
    } catch {
      setDeleteError("Could not delete this note. Try again.");
    } finally {
      setRemoving(false);
    }
  }

  const visibleNotes = notes?.filter((note) => filter === "all" || note.kind === filter);

  return (
    <section aria-label="Notes and Quotes" className="space-y-4">
      {loadError && <p role="alert" className="page-state">Could not load notes. Reopen this book and try again.</p>}
      {notes === null && !loadError && <p role="status" className="page-state">Loading notes…</p>}
      {notes !== null && notes.length > 0 && (
        <label className="flex flex-wrap items-center gap-2 text-sm">Show
          <select value={filter} className={control} onChange={(event) => {
            const next = noteKinds.find((option) => option === event.target.value);
            setFilter(next ?? "all");
          }}>
            <option value="all">All kinds</option>
            {noteKinds.map((option) => <option key={option} value={option}>{labels[option]}</option>)}
          </select>
        </label>
      )}
      {notes !== null && editing === null && remove === null && (
        <div className="flex flex-wrap gap-2">
          {(shortcuts ? captureShortcuts.filter(({ kind }) => shortcuts[kind]) : captureShortcuts.slice(0, 1))
            .map(({ kind, label }) => <button key={kind} type="button"
              className="rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white"
              onClick={() => setEditing(kind)}>Add {label.toLowerCase()}</button>)}
        </div>
      )}
      {editing !== null && (
        <NoteEditor key={typeof editing === "string" ? editing : editing.id}
          note={typeof editing === "string" ? null : editing} bookId={bookId}
          initialKind={typeof editing === "string" ? editing : undefined}
          initialPage={currentPage}
          quickCapture={shortcuts !== undefined && typeof editing === "string"}
          service={service} onCancel={() => setEditing(null)} onSaved={(saved) => {
            setNotes((previous) => typeof editing === "string"
              ? [saved, ...(previous ?? [])]
              : (previous ?? []).map((note) => note.id === saved.id ? saved : note));
            if (filter !== "all") setFilter(saved.kind);
            setEditing(null);
          }} />
      )}
      {remove && (
        <div className="rounded-lg border border-red-300 p-3">
          <p>Delete this {remove.label.toLowerCase()} permanently?</p>
          {deleteError && <p role="alert">{deleteError}</p>}
          <div className="mt-2 flex gap-3">
            <button type="button" disabled={removing} className="underline" onClick={() => setRemove(null)}>Cancel</button>
            <button type="button" disabled={removing} className="font-semibold text-red-700 dark:text-red-300" onClick={deleteNote}>Delete permanently</button>
          </div>
        </div>
      )}
      {notes?.length === 0 && editing === null && <p className="page-state">{shortcuts ? "No captures for this book yet." : "Add a note, quote, highlight or idea for this book."}</p>}
      {notes && notes.length > 0 && visibleNotes?.length === 0 && <p className="page-state">No entries of this kind.</p>}
      {visibleNotes?.map((note) => (
        <article className="rounded-xl border border-slate-300 p-4 dark:border-slate-700" key={note.id}>
          <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
            <h3 className="font-semibold">{note.label}</h3>
            {note.page && <span>Page {note.page.value}</span>}
          </div>
          {note.isQuotation
            ? <blockquote className="border-l-2 border-indigo-400 pl-3"><MarkdownText text={note.content} /></blockquote>
            : <MarkdownText text={note.content} />}
          {editing === null && remove === null && (
            <div className="mt-3 flex gap-3 text-sm">
              <button type="button" className="underline" onClick={() => setEditing(note)}>Edit {note.label.toLowerCase()}</button>
              <button type="button" className="underline" onClick={() => { setDeleteError(""); setRemove(note); }}>Delete {note.label.toLowerCase()}</button>
            </div>
          )}
        </article>
      ))}
    </section>
  );
}

interface NoteEditorProps {
  readonly service: NoteService;
  readonly bookId: number;
  readonly note: Note | null;
  readonly initialKind?: CaptureKind;
  readonly initialPage?: number | null;
  readonly quickCapture: boolean;
  readonly onCancel: () => void;
  readonly onSaved: (note: Note) => void;
}

function NoteEditor({ service, bookId, note, initialKind, initialPage, quickCapture, onCancel, onSaved }: NoteEditorProps) {
  const form = useRef<HTMLFormElement>(null);
  const [history] = useState(() => new UndoStack(note?.content ?? ""));
  const [content, setContent] = useState(history.value);
  const [kind, setKind] = useState<NoteKind>(note?.kind ?? initialKind ?? "note");
  const [page, setPage] = useState((note ? note.page?.value : initialPage)?.toString() ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (quickCapture) form.current?.querySelector("textarea")?.focus();
  }, [quickCapture]);

  function handleShortcut(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!event.metaKey || event.nativeEvent.isComposing) return;
    if (event.key.toLowerCase() === "z") {
      event.preventDefault();
      setContent(event.shiftKey ? history.redo() : history.undo());
    }
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError("");
    try {
      const input = { kind, content, page: page.trim() === "" ? null : Number(page) };
      const saved = note ? await service.update(note, input) : await service.create(bookId, input);
      onSaved(saved);
    } catch (cause) {
      setError(cause instanceof ValidationError || cause instanceof NotFoundError
        ? cause.message
        : "Could not save this note. Your text is still in the editor.");
      setSaving(false);
    }
  }

  return (
    <form ref={form} onSubmit={save} className="rounded-xl border border-slate-300 p-4 dark:border-slate-700" onKeyDown={(event) => {
        if (isCommandKey(event.nativeEvent, "enter") || isCommandKey(event.nativeEvent, "s")) {
          event.preventDefault();
          if (!saving) form.current?.requestSubmit();
        }
      }}>
      <fieldset disabled={saving} className="space-y-3">
        <div className="flex flex-wrap gap-4">
          {!quickCapture && <label className="grid gap-1 text-sm">Kind
            <select className={control} value={kind} onChange={(event) => {
              const next = noteKinds.find((option) => option === event.target.value);
              if (next) setKind(next);
            }}>
              {noteKinds.map((option) => <option key={option} value={option}>{labels[option]}</option>)}
            </select>
          </label>}
          <label className="grid gap-1 text-sm">Page (optional)
            <input className={control} inputMode="numeric" value={page} onChange={(event) => setPage(event.target.value)} />
          </label>
        </div>
        <MarkdownEditor id="note-content" label={quickCapture ? `${labels[kind]} text` : "Note text"} value={content}
          onChange={(next) => setContent(history.edit(next))} onKeyDown={handleShortcut} />
        {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
        <div className="flex flex-wrap gap-3 text-sm">
          <button type="submit" className="rounded-lg bg-indigo-700 px-3 py-2 text-white" aria-keyshortcuts="Meta+Enter Meta+S">Save {quickCapture ? labels[kind].toLowerCase() : "note"}</button>
          <button type="button" className="underline" onClick={onCancel}>Cancel</button>
          <button type="button" className="underline disabled:opacity-50" disabled={!history.canUndo} onClick={() => setContent(history.undo())}>Undo</button>
          <button type="button" className="underline disabled:opacity-50" disabled={!history.canRedo} onClick={() => setContent(history.redo())}>Redo</button>
        </div>
      </fieldset>
    </form>
  );
}
