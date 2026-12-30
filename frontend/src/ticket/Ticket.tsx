import { useMemo, type CSSProperties } from "react";
import QRCode from "qrcode";
import { titleSize, type TicketFace } from "./print";
import { sizesOf } from "../ui/Photo";
import { dayKey, eventPath, isSoldOut, lowestPrice, photoOf, rupees, shortDate, weekday, type Event } from "../lib/events";

/** The words that a ticket for this event shows. */
export function faceOf(e: Event, tone: TicketFace["tone"] = "red"): TicketFace {
  const many = new Set(e.ticketPricing.map((t) => t.price)).size > 1;
  return {
    title: e.title,
    photo: photoOf(e),
    day: weekday(e.startDate),
    date: shortDate(e.startDate),
    time: e.startTime,
    place: "City",
    hall: e.venue?.city ?? "",
    price: isSoldOut(e) ? "Sold out" : rupees(lowestPrice(e)),
    note: isSoldOut(e) ? "No tickets left" : many ? "and up" : lowestPrice(e) ? "One person" : "Ticket needed",
    qr: `${window.location.origin}${eventPath(e)}`,
    tone,
  };
}

/** Red tickets are for the next day with events; all others are paper. */
export const toneOf = (e: Event, nextDay?: string): TicketFace["tone"] => (dayKey(e.startDate) === nextDay ? "red" : "paper");

export function Qr({ text }: { text: string }) {
  const { size, path } = useMemo(() => {
    const { modules: m } = QRCode.create(text, { errorCorrectionLevel: "M" });
    let p = "";
    for (let r = 0; r < m.size; r++) for (let c = 0; c < m.size; c++) if (m.get(r, c)) p += `M${c} ${r}h1v1h-1z`;
    return { size: m.size, path: p };
  }, [text]);
  return (
    <svg viewBox={`0 0 ${size} ${size}`} shapeRendering="crispEdges" aria-hidden="true">
      <path d={path} fill="currentColor" />
    </svg>
  );
}

export function Ticket({ face, off }: { face: TicketFace; off?: boolean }) {
  return (
    <div className="tk-box">
      <div className={`tk tk-${face.tone} ${off ? "tk-off" : ""}`}>
        <div className="tk-main">
          {face.photo && <img src={face.photo} srcSet={sizesOf(face.photo)} sizes="(min-width: 768px) 480px, 62vw" alt="" loading="lazy" />}
          <h3 className="tk-title" style={{ "--fit": titleSize(face.title) } as CSSProperties}>{face.title}</h3>
          <div className="tk-row">
            <span>{face.day}<b>{face.date}</b></span>
            <span>Starts<b>{face.time}</b></span>
            <span>{face.place}<b>{face.hall}</b></span>
          </div>
        </div>
        <div className="tk-stub">
          {face.qr.startsWith("data:image") ? <img className="tk-qr" src={face.qr} alt="Your QR code" /> : <Qr text={face.qr} />}
          <span><b>{face.price}</b>{face.note}</span>
        </div>
      </div>
    </div>
  );
}
