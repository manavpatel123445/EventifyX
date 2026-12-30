import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { endSession, homeFor, saveUser, useUser } from "../lib/session";
import { getProfile } from "../services/userService";
import type { User } from "../types/user";
import { categoryOf, useEvents } from "../lib/events";
import { count, events_ } from "../lib/find";
import { useSaved, useSavedSync } from "../lib/saved";
import { city } from "../lib/store";
import { Icon } from "./Icon";
import { Dialog } from "./kit";
import Search from "./Search";

const LINKS = [["/events", "Events"], ["/my-tickets", "My tickets"], ["/create-event", "Host an event"]] as const;

export function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) window.scrollTo({ top: 0, behavior: "instant" });
  }, [pathname, hash]);
  return null;
}

function CityDialog({ onClose }: { onClose: () => void }) {
  const { events } = useEvents();
  const now = city.use();
  const list: [string, number][] = [["", events.length], ...count(events, (e) => e.venue.city)];
  const box = useRef<HTMLDivElement>(null);
  return (
    <Dialog title="Where are you?" onClose={onClose}>
      <div ref={box} className="grid gap-2.5 sm:grid-cols-2">
        {list.map(([c, n]) => (
          <button key={c} type="button" aria-pressed={now === c} className="chip flex min-h-14 items-center justify-between !px-4 text-[16px]"
            onClick={() => { city.set(c); box.current?.closest("dialog")?.close(); }}>
            <b>{c || "All cities"}</b><span className="text-[14px] font-medium">{events_(n)}</span>
          </button>
        ))}
      </div>
    </Dialog>
  );
}

const TABS = [["/", "Home", "home"], ["/events", "Events", "day"], ["/saved", "Saved", "heart"], ["/my-tickets", "Tickets", "ticket"]] as const;

export function Nav() {
  const user = useUser();
  const go = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [asking, setAsking] = useState(false);
  const { events } = useEvents();
  const saved = useSaved().length;
  const here = city.use();
  useSavedSync();
  useEffect(() => setOpen(false), [pathname]);

  /* An admin can make you a host while you are logged in. Then your new pages must appear. */
  const { data: fresh } = useQuery({ queryKey: ["me"], queryFn: getProfile, enabled: !!user, staleTime: 60_000 });
  useEffect(() => {
    if (user && fresh?.user._id === user._id && fresh.user.role !== user.role) saveUser({ ...user, ...fresh.user } as User);
  }, [fresh, user]);

  const links = [...LINKS, ...(user && user.role !== "user" ? [[homeFor(user.role), user.role === "admin" ? "Admin" : "My events"] as const] : [])];
  const item = ({ isActive }: { isActive: boolean }) => `inline-flex min-h-11 md:min-h-10 items-center font-bold underline-offset-[7px] decoration-[3px] decoration-red hover:underline ${isActive ? "underline" : ""}`;
  const out = () => {
    endSession();
    go("/");
  };
  const account = user ? (
    <>
      <NavLink to="/profile" className={item}>{user.name.split(" ")[0]}</NavLink>
      <button onClick={out} className="btn btn-ink btn-small">Log out</button>
    </>
  ) : (
    <Link to="/login" className="btn btn-ink btn-small shrink-0">Log in</Link>
  );
  const kinds = count(events, categoryOf).slice(0, 6);

  return (
    <>
      <header className="sticky top-0 z-30 border-b border-line bg-white">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-ink focus:p-3 focus:text-white">Go to the content</a>
        <div className="wrap grid grid-cols-[1fr_auto_auto] items-center gap-x-2.5 gap-y-1.5 py-2.5 md:h-[62px] md:grid-cols-[auto_1fr_auto_auto_auto] md:gap-x-5 md:py-0">
          <Link to="/" className="t-print text-[1.8rem] md:mr-2 md:text-[1.95rem]">EventifyX</Link>
          <div className="order-last col-span-3 md:order-none md:col-span-1 md:max-w-[520px]"><Search /></div>
          <button type="button" className="inline-flex min-h-11 items-center gap-1.5 rounded-sm px-1.5 font-bold hover:bg-table" aria-haspopup="dialog" aria-label={`City: ${here || "all cities"}. Change`} onClick={() => setAsking(true)}>
            <Icon name="pin" />{here || "All cities"}<Icon name="down" size={16} />
          </button>
          <NavLink to="/saved" className="hidden min-h-11 items-center gap-1.5 rounded-sm px-1.5 font-bold hover:bg-table md:inline-flex"><Icon name="heart" full={saved > 0} />Saved{saved > 0 && ` ${saved}`}</NavLink>
          <div className="hidden items-center gap-5 md:flex">{account}</div>
          <button className="btn btn-ink btn-small md:hidden" aria-expanded={open} aria-controls="menu" onClick={() => setOpen(!open)}>{open ? "Close" : "Menu"}</button>
        </div>
        {open && (
          <nav id="menu" aria-label="Menu" className="absolute inset-x-0 top-full flex flex-col items-start gap-2 border-y-2 border-ink bg-white px-5 py-5 text-[17px] md:hidden">
            {links.map(([to, name]) => <NavLink key={to} to={to} className={item}>{name}</NavLink>)}
            {account}
          </nav>
        )}
      </header>
      <nav aria-label="Main" className="hidden border-b border-line md:block">
        <div className="wrap flex min-h-10 items-center gap-x-6 text-[15px]">
          <NavLink to="/events" end className={item}>All events</NavLink>
          {kinds.map(([k]) => <Link key={k} className="inline-flex min-h-11 items-center font-medium hover:underline max-lg:[&:nth-child(n+5)]:hidden" to={`/events?kind=${encodeURIComponent(k)}`}>{k}</Link>)}
          <span className="flex-1" />
          {links.slice(1).map(([to, name]) => <NavLink key={to} to={to} className={item}>{name}</NavLink>)}
        </div>
      </nav>
      {!/^\/(events\/|checkout$|admin|manager)/.test(pathname) && (
        <nav aria-label="Quick" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-line bg-white pb-[env(safe-area-inset-bottom)] md:hidden">
          {TABS.map(([to, name, icon]) => (
            <NavLink key={to} to={to} end className={({ isActive }) => `flex min-h-[58px] flex-col items-center justify-center gap-0.5 border-t-[3px] text-[14px] font-bold ${isActive ? "border-red" : "border-transparent text-soft"}`}>
              <Icon name={icon} full={icon === "heart" && saved > 0} />{name}
            </NavLink>
          ))}
        </nav>
      )}
      {asking && <CityDialog onClose={() => setAsking(false)} />}
    </>
  );
}

export function Footer() {
  const { events } = useEvents();
  const line = "inline-flex min-h-11 text-[15px] md:min-h-8 items-center hover:underline";
  const groups: [string, [string, string][]][] = [
    ["Find", count(events, categoryOf).slice(0, 5).map(([k]) => [`/events?kind=${encodeURIComponent(k)}`, k])],
    ["You", [["/saved", "Saved events"], ["/my-tickets", "My tickets"], ["/profile", "Your details"]]],
    ["Host", [["/create-event", "Host an event"], ["/my-events", "Your requests"]]],
    ["Help", [["/contact", "Contact"], ["/photos", "Photo credits"]]],
  ];
  return (
    <footer className="bg-ink pb-[72px] text-white md:pb-0">
      <div className="wrap grid grid-cols-2 gap-x-8 gap-y-7 py-10 md:grid-cols-[1.6fr_repeat(4,auto)] md:gap-14">
        <div className="max-md:col-span-2">
          <p className="t-print text-[1.6rem]">EventifyX</p>
          <p className="mt-3 max-w-[32ch] text-white/75">Pick a day, pay in rupees, and keep your ticket on your phone.</p>
        </div>
        {groups.filter(([, l]) => l.length).map(([name, l]) => (
          <div key={name}>
            <h2 className="font-extrabold">{name}</h2>
            <ul className="mt-1 font-medium">{l.map(([to, n]) => <li key={to}><Link className={line} to={to}>{n}</Link></li>)}</ul>
          </div>
        ))}
      </div>
    </footer>
  );
}

export function SampleNote() {
  return (
    <p role="status" className="bg-ink px-5 py-2.5 text-center text-[14px] font-semibold text-white">
      These are example events. The ticket server is not answering now, so you can look around but not buy.
    </p>
  );
}

export default function Layout() {
  return (
    <div className="flex min-h-svh flex-col">
      <Nav />
      <main id="main" className="min-h-svh flex-1 overflow-x-clip"><Outlet /></main>
      <Footer />
    </div>
  );
}
