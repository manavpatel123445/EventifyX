import QRCode from "qrcode";

/** What is printed on a ticket. */
export type TicketFace = {
  title: string;
  photo?: string;
  day: string;
  date: string;
  time: string;
  place: string;
  hall: string;
  price: string;
  note: string;
  /** Text inside the QR code, or a ready picture of one (data:image…). */
  qr: string;
  tone: "red" | "paper";
};

export const INK = "#1c1014";
export const TONE = { red: "#f0442e", paper: "#f6f2ea" } as const;

export const W = 2000;
export const H = 800;
export const TEAR = 1460;
/** Where the QR code is, in ticket pixels: x, y, size. */
export const QR_BOX = [1540, 56, 330] as const;

/* The words have the left 39% of the ticket; the photo fades in next to them, so ink never lies on a dark photo. */

/** Letter size as a share of the ticket width, so that long titles still fit. */
export function titleSize(title: string): number {
  const words = title.split(/\s+/).map((w) => w.length);
  for (let size = 11.8; size > 3.4; size -= 0.2) {
    const room = 39 / (size * 0.41);
    let lines = 1;
    let line = 0;
    for (const w of words) {
      if (line && line + 1 + w > room) {
        lines++;
        line = w;
      } else line += (line ? 1 : 0) + w;
    }
    if (Math.max(...words) <= room && lines * size * 0.82 <= 25) return size;
  }
  return 3.4;
}

const FONT = '"Sofia Sans Extra Condensed Variable", "Arial Narrow", sans-serif';

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((ok, no) => {
    const i = new Image();
    i.crossOrigin = "anonymous";
    i.onload = () => ok(i);
    i.onerror = no;
    i.src = src;
  });

/** The photo as black ink: grey, more contrast, and it fades out to the left. */
async function inkPhoto(src: string, w: number, h: number) {
  const img = await loadImage(src);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  const s = Math.max(w / img.width, h / img.height);
  g.drawImage(img, (w - img.width * s) / 2, (h - img.height * s) / 2, img.width * s, img.height * s);
  const d = g.getImageData(0, 0, w, h);
  for (let i = 0; i < d.data.length; i += 4) {
    const v = (d.data[i] * 0.3 + d.data[i + 1] * 0.59 + d.data[i + 2] * 0.11 - 128) * 1.3 + 146;
    const x = ((i / 4) % w) / w;
    d.data[i] = d.data[i + 1] = d.data[i + 2] = v;
    d.data[i + 3] = 255 * Math.min(1, Math.max(0, (x - 0.06) / 0.4));
  }
  g.putImageData(d, 0, 0);
  return c;
}

function wrap(g: CanvasRenderingContext2D, text: string, max: number) {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > max) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  return [...lines, line];
}

/** Print a ticket on a canvas. Used for the 3D ticket and for the picture you download. */
export async function printTicket(face: TicketFace, width = W): Promise<HTMLCanvasElement> {
  await Promise.all([900, 600].map((w) => document.fonts.load(`${w} 60px ${FONT}`, `${face.title}₹0`))).catch(() => {});
  const c = document.createElement("canvas");
  c.width = width;
  c.height = (width * H) / W;
  const g = c.getContext("2d")!;
  g.scale(width / W, width / W);
  g.fillStyle = TONE[face.tone];
  g.fillRect(0, 0, W, H);

  if (face.photo) {
    try {
      const pw = 800;
      const ink = await inkPhoto(face.photo, pw, H);
      g.globalCompositeOperation = "multiply";
      g.drawImage(ink, TEAR - pw, 0);
      g.globalCompositeOperation = "source-over";
    } catch {
      /* A ticket without a photo is still a good ticket. */
    }
  }

  g.fillStyle = INK;
  g.textBaseline = "alphabetic";
  const size = titleSize(face.title) * 20;
  g.font = `900 ${size}px ${FONT}`;
  wrap(g, face.title, 800).forEach((l, i) => g.fillText(l, 60, 56 + size * 0.76 + i * size * 0.82));

  let x = 60;
  for (const [small, big] of [[face.day, face.date], ["Starts", face.time], [face.place, face.hall]]) {
    g.font = `600 46px ${FONT}`;
    const a = g.measureText(small).width;
    g.fillText(small, x, 660);
    g.font = `900 84px ${FONT}`;
    const b = g.measureText(big).width;
    g.fillText(big, x, 740);
    x += Math.max(a, b) + 64;
  }

  const [qx, qy, qs] = QR_BOX;
  if (face.qr.startsWith("data:image")) {
    const q = await loadImage(face.qr);
    g.fillStyle = "#fff";
    g.fillRect(qx - 10, qy - 10, qs + 20, qs + 20);
    g.drawImage(q, qx, qy, qs, qs);
    g.fillStyle = INK;
  } else {
    const { modules } = QRCode.create(face.qr, { errorCorrectionLevel: "M" });
    const u = qs / modules.size;
    for (let r = 0; r < modules.size; r++)
      for (let k = 0; k < modules.size; k++) if (modules.get(r, k)) g.fillRect(qx + k * u, qy + r * u, u + 0.6, u + 0.6);
  }
  g.font = `900 ${face.price.length > 7 ? 84 : 104}px ${FONT}`;
  g.fillText(face.price, qx, 690);
  g.font = `600 46px ${FONT}`;
  g.fillText(face.note, qx, 744);

  /* Cut the paper: two round corners where it tears, and the small holes between them. */
  g.globalCompositeOperation = "destination-out";
  g.beginPath();
  g.arc(TEAR, 0, 44, 0, 7);
  g.arc(TEAR, H, 44, 0, 7);
  g.fill();
  for (let y = 62; y < H - 50; y += 32) {
    g.beginPath();
    g.arc(TEAR, y, 8, 0, 7);
    g.fill();
  }
  g.globalCompositeOperation = "source-over";
  return c;
}

export async function downloadTicket(face: TicketFace, name: string) {
  const c = await printTicket(face);
  const a = document.createElement("a");
  a.download = `${name}.png`;
  a.href = c.toDataURL("image/png");
  a.click();
}
