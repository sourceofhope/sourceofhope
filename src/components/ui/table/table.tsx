import type { ComponentProps, ReactNode } from "react";
import { tv } from "../lib/tv";

const tableStyles = tv({
  slots: {
    wrap: "w-full overflow-x-auto rounded-md border border-line",
    table: "w-full border-collapse text-left text-sm",
    caption: "px-4 py-3 text-left font-semibold text-ink",
    head: "bg-surface-muted",
    th: "border-b border-line px-4 py-3 font-semibold whitespace-nowrap text-ink",
    td: "border-b border-line-soft px-4 py-3 align-top text-ink-soft",
  },
});

/**
 * Table: rows of records in the Staff Portal (spec §15: denser than the
 * public site). Give it a caption, visible or `sr-only`, so screen readers
 * know what the table holds. Wide tables scroll inside their frame.
 */
export function Table({ caption, hideCaption, children }: { caption: ReactNode; hideCaption?: boolean; children: ReactNode }) {
  const s = tableStyles();
  return (
    <div className={s.wrap()}>
      <table className={s.table()}>
        <caption className={s.caption({ class: hideCaption ? "sr-only" : undefined })}>{caption}</caption>
        {children}
      </table>
    </div>
  );
}

export function TableHead({ children }: { children: ReactNode }) {
  return <thead className={tableStyles().head()}>{children}</thead>;
}

export function Th(props: Omit<ComponentProps<"th">, "className">) {
  return <th scope="col" {...props} className={tableStyles().th()} />;
}

export function Td(props: Omit<ComponentProps<"td">, "className">) {
  return <td {...props} className={tableStyles().td()} />;
}
