const PATHS = {
  search: "M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13ZM15.5 15.5 21 21",
  pin: "M12 21s7-6.2 7-11.5a7 7 0 1 0-14 0C5 14.800 12 21 12 21ZM12 12a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5Z",
  heart: "M12 20S3.500 14.800 3.500 9A4.500 4.500 0 0 1 12 7a4.500 4.500 0 0 1 8.500 2c0 5.800-8.500 11-8.500 11Z",
  ticket: "M3 7h18v3.500a1.500 1.500 0 0 0 0 3V17H3v-3.500a1.500 1.500 0 0 0 0-3ZM15 7v2M15 11v2M15 15v2",
  home: "M4 11 12 4l8 7v9h-6v-6h-4v6H4Z",
  day: "M4 6h16v14H4ZM4 10.500h16M8 3.500V7M16 3.500V7",
  clock: "M12 3.500a8.500 8.500 0 1 0 0 17 8.500 8.500 0 0 0 0-17ZM12 7.500V12l3 2.500",
  people: "M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7ZM2.500 20c0-3.600 2.900-6 6.500-6s6.500 2.400 6.500 6M16 4.500a3.500 3.500 0 0 1 0 6.300M18 14.500c2.200.900 3.500 2.800 3.500 5.500",
  speech: "M4 5h16v11h-8l-5 4v-4H4Z",
  share: "M12 15V4M8 7.500 12 3.500l4 4M5 12v8h14v-8",
  filter: "M4 7h16M7 12h10M10 17h4",
  close: "M5 5l14 14M19 5 5 19",
  down: "M6 9.500l6 6 6-6",
} as const;

export function Icon({ name, size = 22, full }: { name: keyof typeof PATHS; size?: number; full?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={full ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true" className="shrink-0">
      <path d={PATHS[name]} />
    </svg>
  );
}
