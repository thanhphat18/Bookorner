import { useEffect, useState } from "react";
import type { CoverService } from "../../application/services/CoverService";
import { BookCoverPlaceholder } from "./BookPresentation";

interface BookCoverProps {
  readonly service: CoverService;
  readonly path: string | null | undefined;
  readonly title: string;
  readonly size?: "compact" | "thumbnail" | "full";
}

export function BookCover({ service, path, title, size = "thumbnail" }: BookCoverProps) {
  if (!path) return <BookCoverPlaceholder title={title} size={size} />;
  return <StoredCover key={path} service={service} path={path} title={title} size={size} />;
}

function StoredCover({ service, path, title, size }: Required<Omit<BookCoverProps, "path">> & { path: string }) {
  const thumbnail = size !== "full";
  const [useFull, setUseFull] = useState(!thumbnail);
  const [source, setSource] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    service.resolveSource(path, !useFull).then(
      (url) => { if (active) setSource(url); },
      () => { if (active) setSource(null); },
    );
    return () => { active = false; };
  }, [path, service, useFull]);

  if (!source) return <BookCoverPlaceholder title={title} size={size} />;

  const dimensions = size === "compact" ? "h-14 w-10" : size === "thumbnail" ? "h-32 w-24" : "h-48 w-36 sm:h-56 sm:w-42";
  return (
    <img
      src={source}
      alt={thumbnail ? "" : `Cover of ${title}`}
      loading={thumbnail ? "lazy" : "eager"}
      decoding="async"
      className={`block shrink-0 rounded-r-lg bg-slate-100 object-contain dark:bg-slate-800 ${dimensions}`}
      onError={() => {
        setSource(null);
        setUseFull(true);
      }}
    />
  );
}
