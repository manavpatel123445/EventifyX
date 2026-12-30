import { useCallback, useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router-dom";
import { longDate, typeName } from "../lib/events";
import { errorText } from "../lib/session";
import { checkIn, getDoor, undoCheckIn, type Guest, type Scan } from "../services/ticketService";
import { showCode } from "../ticket/bought";
import { Notice, useTitle } from "../ui/kit";
import { Load } from "./parts";

const time = (d?: string) => (d ? new Date(d).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" }) : "");
const SAY: Record<Scan["result"], [string, (g: Guest | null) => string]> = {
  ok: ["Come in", (g) => `${g?.name}, ${typeName(g?.type ?? "")}`],
  used: ["Used already", (g) => `${g?.name} came in at ${time(g?.usedAt)}`],
  cancelled: ["Not valid", () => "This ticket is cancelled, and the money went back"],
  other: ["Wrong event", () => "This ticket is for another event"],
  unknown: ["Not a ticket", () => "We do not know this number"],
};

/** Reads QR codes with the camera, and gives each code one time. */
function Camera({ onCode }: { onCode: (text: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState("");
  const tell = useRef(onCode);
  tell.current = onCode;

  useEffect(() => {
    let off = false;
    let timer = 0;
    let stream: MediaStream | undefined;
    const seen = { text: "", at: 0 };
    (async () => {
      const [{ default: read }, s] = await Promise.all([import("jsqr"), navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1280 } } })]);
      stream = s;
      if (off) return s.getTracks().forEach((t) => t.stop());
      const v = video.current!;
      v.srcObject = s;
      await v.play();
      const c = document.createElement("canvas");
      const g = c.getContext("2d", { willReadFrequently: true })!;
      const look = () => {
        if (off) return;
        if (v.videoWidth) {
          c.width = 640;
          c.height = Math.round((640 * v.videoHeight) / v.videoWidth);
          g.drawImage(v, 0, 0, c.width, c.height);
          const text = read(g.getImageData(0, 0, c.width, c.height).data, c.width, c.height, { inversionAttempts: "dontInvert" })?.data;
          if (text) {
            /* The same ticket stays in the picture for some seconds. That is not a second guest. */
            if (text !== seen.text || Date.now() - seen.at > 3000) tell.current(text);
            seen.text = text;
            seen.at = Date.now();
          }
        }
        timer = window.setTimeout(look, 140);
      };
      look();
    })().catch(() => !off && setError("We cannot use the camera. Allow it in your browser, or write the ticket number."));
    return () => {
      off = true;
      clearTimeout(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  return error ? <Notice bad>{error}</Notice> : <video ref={video} playsInline muted aria-label="Picture of the camera" className="aspect-[4/3] w-full rounded-sm bg-ink object-cover" />;
}

export default function Door() {
  const { id = "" } = useParams();
  const q = useQuery({ queryKey: ["door", id], queryFn: () => getDoor(id), refetchInterval: 15_000 });
  const [camera, setCamera] = useState(false);
  const [scan, setScan] = useState<Scan | null>(null);
  const [code, setCode] = useState("");
  const [find, setFind] = useState("");
  const [error, setError] = useState("");
  useTitle(q.data ? `Door of ${q.data.event.title}` : "Door");

  const { refetch } = q;
  const check = useCallback(async (text: string) => {
    if (!text.trim()) return;
    setError("");
    try {
      const s = await checkIn(id, text);
      setScan(s);
      navigator.vibrate?.(s.result === "ok" ? 80 : [120, 80, 120]);
      if (s.result === "ok") setCode("");
      refetch();
    } catch (x) {
      setScan(null);
      setError(errorText(x, "We could not check this ticket. Look at your internet, and try again."));
    }
  }, [id, refetch]);
  const undo = async (g: Guest) => {
    setError("");
    try {
      await undoCheckIn(id, g._id);
      setScan(null);
    } catch (x) {
      setError(errorText(x, "This did not work. Please try again."));
    }
    refetch();
  };

  const guests = (q.data?.guests ?? []).filter((g) => `${g.name} ${g.code ?? ""}`.toLowerCase().includes(find.trim().toLowerCase().replace(/^(\w{4})-/, "$1")));
  const good = scan?.result === "ok";
  return (
    <Load q={q} what="the guest list">
      <p className="mb-1 text-[14px]"><Link className="link" to="/manager/eventlist">All my events</Link></p>
      <div className="mb-6 flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1">
        <h1 className="t-big">Door of {q.data?.event.title}</h1>
        <p className="text-[17px]"><b>{q.data?.inside} of {q.data?.guests.length}</b> are inside</p>
      </div>
      {q.data?.event.status === "cancelled" ? <Notice bad>This event is cancelled.</Notice> : (
        <div className="grid items-start gap-8 lg:grid-cols-[380px_1fr] lg:gap-12">
          <div className="space-y-4">
            <div role="status" aria-live="assertive" className={`flex min-h-[104px] items-center gap-4 rounded-sm px-5 py-4 ${!scan ? "bg-table" : good ? "bg-ink text-white" : "bg-warn text-white"}`}>
              {scan ? (
                <>
                  <span className="text-[44px] font-black leading-none" aria-hidden="true">{good ? "✓" : "✕"}</span>
                  <p><b className="text-[24px] leading-tight">{SAY[scan.result][0]}</b><br />{SAY[scan.result][1](scan.ticket)}</p>
                </>
              ) : <p>Scan the QR code of a ticket, or write its number.</p>}
            </div>
            {error && <Notice bad>{error}</Notice>}
            {camera && <Camera onCode={check} />}
            <button type="button" className={`btn w-full ${camera ? "btn-line" : ""}`} onClick={() => setCamera(!camera)}>{camera ? "Stop the camera" : "Scan with the camera"}</button>
            <form className="flex items-end gap-2.5" onSubmit={(e) => { e.preventDefault(); check(code); }}>
              <div className="field flex-1"><label htmlFor="code">Ticket number</label><input id="code" className="box uppercase placeholder:normal-case" autoComplete="off" autoCapitalize="characters" placeholder="K7QX-4MPA" value={code} onChange={(e) => setCode(e.target.value)} /></div>
              <button className="btn btn-ink">Check</button>
            </form>
          </div>
          <section aria-label="Guests">
            <div className="field"><label htmlFor="find">Find a guest</label><input id="find" type="search" className="box" placeholder="Name or ticket number" value={find} onChange={(e) => setFind(e.target.value)} /></div>
            <ul className="mt-4 border-t border-line">
              {guests.map((g) => (
                <li key={g._id} className="flex min-h-[62px] items-center gap-4 border-b border-line py-1.5">
                  <p className="min-w-0 flex-1 leading-snug"><b>{g.name}</b><br /><span className="text-[14px] text-soft">{typeName(g.type)}{g.code && `, ${showCode(g.code)}`}</span></p>
                  {g.status === "used" ? (
                    <><span className="text-[14px] font-bold">Inside since {time(g.usedAt)}</span><button className="link min-h-11 text-[14px]" aria-label={`Undo ${g.name}`} onClick={() => undo(g)}>Undo</button></>
                  ) : g.code && <button className="btn btn-line btn-small" aria-label={`Let ${g.name} in`} onClick={() => check(g.code!)}>Let in</button>}
                </li>
              ))}
            </ul>
            {!guests.length && <p className="py-6">{q.data?.guests.length ? "Nobody has this name or number." : "No tickets are sold yet."}</p>}
          </section>
        </div>
      )}
      {q.data && <p className="mt-8 text-[14px] text-soft">{longDate(q.data.event.startDate)}, {q.data.event.startTime}</p>}
    </Load>
  );
}
