/** A calendar file that Google, Apple and Outlook can open. */
export function saveToCalendar(e: { _id: string; title: string; startDate: string; endDate: string; startTime?: string; endTime?: string; venue: { name: string; address: string; city: string } }) {
  const clean = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
  const at = (d: string, t = "00:00") => `${d.slice(0, 10).replace(/-/g, "")}T${t.padStart(5, "0").replace(":", "")}00`;
  const text = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//EventifyX//EN", "BEGIN:VEVENT", `UID:${e._id}@eventifyx`,
    `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, "")}`, `DTSTART;TZID=Asia/Kolkata:${at(e.startDate, e.startTime)}`, `DTEND;TZID=Asia/Kolkata:${at(e.endDate, e.endTime ?? "23:59")}`,
    `SUMMARY:${clean(e.title)}`, `LOCATION:${clean(`${e.venue.name}, ${e.venue.address}, ${e.venue.city}`)}`, "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/calendar" }));
  a.download = `${e.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}.ics`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
