import { useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";

export function useTitle(title: string) {
  useEffect(() => {
    document.title = title ? `${title} | EventifyX` : "EventifyX: tickets for your next night out";
  }, [title]);
}

type FieldProps = { label: string; hint?: string; error?: string; children: (p: { id: string; "aria-invalid"?: true; "aria-describedby"?: string; className: string }) => ReactNode; className?: string };

export function Field({ label, hint, error, children, className = "" }: FieldProps) {
  const id = useId();
  const note = error || hint;
  return (
    <div className={`field ${className}`}>
      <label htmlFor={id}>{label}</label>
      {children({ id, className: "box", ...(error ? { "aria-invalid": true as const } : {}), ...(note ? { "aria-describedby": `${id}-n` } : {}) })}
      {note && <small id={`${id}-n`} className={error ? "bad" : ""}>{note}</small>}
    </div>
  );
}

type TextProps = Omit<InputHTMLAttributes<HTMLInputElement>, "onChange"> & { label: string; hint?: string; error?: string; value: string; onChange: (v: string) => void; wrapClass?: string };

export function Text({ label, hint, error, onChange, wrapClass, ...rest }: TextProps) {
  return (
    <Field label={label} hint={hint} error={error} className={wrapClass}>
      {(p) => <input {...p} {...rest} onChange={(e) => onChange(e.target.value)} />}
    </Field>
  );
}

export function Password(props: TextProps) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <Text {...props} type={show ? "text" : "password"} style={{ paddingRight: 72 }} />
      <button type="button" onClick={() => setShow(!show)} className="absolute right-1 top-[33px] h-11 px-3 text-[14px] font-bold" aria-pressed={show}>
        {show ? "Hide" : "Show"}
      </button>
    </div>
  );
}

export function Notice({ children, bad }: { children: ReactNode; bad?: boolean }) {
  return <div role={bad ? "alert" : "status"} className={`border-l-[6px] px-4 py-3 font-semibold ${bad ? "border-warn bg-[#fdeeea]" : "border-ink bg-table"}`}>{children}</div>;
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="py-14">
      <h2 className="t-mid">{title}</h2>
      <div className="mt-4 max-w-[52ch]">{children}</div>
    </div>
  );
}

/** Tickets that are still being printed. */
export function Blank({ n = 4 }: { n?: number }) {
  return (
    <div className="grid gap-7 lg:grid-cols-2" aria-label="Loading" role="status">
      {Array.from({ length: n }, (_, i) => <div key={i} className="aspect-[5/2] animate-pulse rounded-sm bg-table" />)}
    </div>
  );
}

/** Children come in one after the other, like cards dealt on a table. */
export function Deal({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    const look = new IntersectionObserver(([e]) => e.isIntersecting && (setSeen(true), look.disconnect()), { rootMargin: "0px 0px -8% 0px" });
    look.observe(ref.current!);
    return () => look.disconnect();
  }, []);
  return <div ref={ref} className={`deal ${seen ? "is-in" : ""} ${className}`}>{children}</div>;
}
export const nth = (i: number) => ({ "--i": Math.min(i, 8) }) as React.CSSProperties;

export function Dialog({ title, children, onClose, wide }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    /* The title gets the focus, so no button looks chosen before you choose. */
    d.querySelector("h2")?.focus();
  }, []);
  return (
    <dialog ref={ref} onClose={onClose} onClick={(e) => e.target === ref.current && ref.current?.close()} aria-label={title}
      className={`m-auto ${wide ? "w-[min(1240px,calc(100vw-24px))]" : "w-[min(760px,calc(100vw-24px))]"} max-h-[92svh] overflow-auto rounded-sm bg-white p-0 text-ink backdrop:bg-ink/60`}>
      <div className="p-5 sm:p-7">
        <div className="mb-3 flex items-center justify-between gap-6">
          <h2 className="t-mid outline-none" tabIndex={-1}>{title}</h2>
          <button className="link min-h-11 shrink-0" onClick={() => ref.current?.close()}>Close</button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
