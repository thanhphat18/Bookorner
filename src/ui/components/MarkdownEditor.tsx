import { useState, type KeyboardEvent } from "react";
import { MarkdownText } from "./MarkdownText";

interface MarkdownEditorProps {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly onKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
}

export function MarkdownEditor({ id, label, value, onChange, onKeyDown }: MarkdownEditorProps) {
  const [preview, setPreview] = useState(false);

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <label htmlFor={preview ? undefined : id} className="font-medium">{label}</label>
        <button type="button" aria-pressed={preview} onClick={() => setPreview(!preview)} className="text-sm underline">
          {preview ? "Edit Markdown" : "Preview"}
        </button>
      </div>
      {preview
        ? <div className="min-h-32 rounded-lg border border-slate-400 p-3"><MarkdownText text={value} /></div>
        : <textarea id={id} value={value} onChange={(event) => onChange(event.target.value)} onKeyDown={onKeyDown}
            rows={6} className="w-full rounded-lg border border-slate-400 bg-white p-3 dark:bg-slate-900" />}
    </div>
  );
}
