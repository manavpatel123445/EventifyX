import { useState, type ReactNode } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { errorText } from "../lib/session";
import { Notice } from "../ui/kit";

/** Links on top, then the page. Used by hosts and by admins. */
export function Office({ links }: { links: [string, string][] }) {
  return (
    <div className="wrap pb-16 pt-2">
      <nav aria-label="Office" className="mb-10 flex gap-7 overflow-x-auto border-b-2 border-ink">
        {links.map(([to, name], i) => (
          <NavLink key={to} to={to} end={i === 0} className={({ isActive }) => `inline-flex min-h-[52px] items-center whitespace-nowrap border-b-[6px] font-bold ${isActive ? "border-red" : "border-transparent hover:border-line"}`}>{name}</NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}

export function Load({ q, children, what }: { q: { isPending: boolean; error: unknown; refetch: () => unknown }; children: ReactNode; what: string }) {
  if (q.isPending) return <p role="status" className="py-6">Loading</p>;
  if (q.error) return <Notice bad>{errorText(q.error, `We could not load ${what}.`)} <button className="link ml-3" onClick={() => q.refetch()}>Try again</button></Notice>;
  return children;
}

export function Table({ head, children, empty }: { head: string[]; children: ReactNode; empty?: string | false }) {
  if (empty) return <p className="border-t-2 border-ink py-8 text-[17px]">{empty}</p>;
  return (
    <div className="-mx-5 overflow-x-auto px-5" tabIndex={0} role="region" aria-label="Table">
      <table className="data min-w-[680px]">
        <thead><tr>{head.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

/** How much of the tickets is sold. */
export function Sold({ sold, all }: { sold: number; all: number }) {
  const part = all ? Math.min(1, sold / all) : 0;
  return (
    <div className="min-w-[150px]">
      <div className="h-3 bg-line" aria-hidden="true"><div className="h-3 bg-red" style={{ width: `${part * 100}%` }} /></div>
      <p className="mt-1.5 text-[14px]">{sold} of {all} sold</p>
    </div>
  );
}

export function Numbers({ list }: { list: [string, string | number][] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-8 gap-y-6 border-y-2 border-ink py-6 lg:grid-cols-4">
      {list.map(([k, v]) => <div key={k} className="flex flex-col-reverse justify-end"><dt>{k}</dt><dd className="font-extrabold tracking-tight text-[1.35rem]">{v}</dd></div>)}
    </dl>
  );
}

const WORDS: Record<string, string> = {
  upcoming: "Coming", ongoing: "Now", completed: "Over", cancelled: "Cancelled", pending: "Waiting", approved: "Accepted", rejected: "Not accepted",
  succeeded: "Paid", reserved: "Started", expired: "Not paid", failed: "Failed", refunded: "Money back", refunding: "Money on the way", active: "Active", blocked: "Blocked", inactive: "Not active", suspended: "Stopped",
};
export function State({ s }: { s: string }) {
  const look = ["pending", "ongoing"].includes(s) ? "bg-red" : ["cancelled", "rejected", "blocked", "failed", "suspended"].includes(s) ? "bg-ink text-white" : "bg-table";
  return <span className={`inline-block whitespace-nowrap px-2.5 py-1 text-[14px] font-bold ${look}`}>{WORDS[s] ?? s}</span>;
}

export function Pages({ page, pages, go }: { page: number; pages: number; go: (n: number) => void }) {
  if (pages < 2) return null;
  return (
    <div className="mt-6 flex items-center gap-4">
      <button className="btn btn-line btn-small" disabled={page <= 1} onClick={() => go(page - 1)}>Back</button>
      <span className="font-semibold">Page {page} of {pages}</span>
      <button className="btn btn-line btn-small" disabled={page >= pages} onClick={() => go(page + 1)}>Next</button>
    </div>
  );
}

/** Does one piece of work and keeps the words to show after it. */
export function useWork(after: () => unknown) {
  const [busy, setBusy] = useState("");
  const [note, setNote] = useState<{ text: string; bad?: boolean } | null>(null);
  const work = async (id: string, job: () => Promise<unknown>, done: string) => {
    setBusy(id);
    setNote(null);
    try {
      await job();
      await after();
      setNote({ text: done });
      return true;
    } catch (e) {
      setNote({ text: errorText(e, "This did not work. Please try again."), bad: true });
      return false;
    } finally {
      setBusy("");
    }
  };
  return { busy, work, note: note && <div className="mb-6"><Notice bad={note.bad}>{note.text}</Notice></div> };
}
