import Markdown from "react-markdown";

export function MarkdownText({ text }: { readonly text: string }) {
  return (
    <div className="space-y-3 wrap-break-word [&_a]:underline [&_blockquote]:border-l-2 [&_blockquote]:pl-3 [&_h1]:text-xl [&_h2]:text-lg [&_h3]:text-base [&_h1]:font-semibold [&_h2]:font-semibold [&_h3]:font-semibold [&_ol]:list-decimal [&_ol]:pl-5 [&_pre]:overflow-auto [&_pre]:rounded [&_pre]:bg-slate-100 [&_pre]:p-3 [&_ul]:list-disc [&_ul]:pl-5 dark:[&_pre]:bg-slate-800">
      <Markdown skipHtml components={{ img: ({ alt }) => alt ? <span>{alt}</span> : null }}>{text}</Markdown>
    </div>
  );
}
