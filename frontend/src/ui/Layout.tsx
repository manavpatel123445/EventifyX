import { useEffect, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { endSession, homeFor, saveUser, useUser } from "../lib/session";
import { getProfile } from "../services/userService";
import type { User } from "../types/user";

const LINKS = [["/events", "Events"], ["/my-tickets", "My tickets"], ["/create-event", "Host an event"]] as const;

export function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) window.scrollTo({ top: 0, behavior: "instant" });
  }, [pathname, hash]);
  return null;
}

export function Nav() {
  const user = useUser();
  const go = useNavigate();
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  useEffect(() => setOpen(false), [pathname]);

  /* An admin can make you a host while you are logged in. Then your new pages must appear. */
  const { data: fresh } = useQuery({ queryKey: ["me"], queryFn: getProfile, enabled: !!user, staleTime: 60_000 });
  useEffect(() => {
    if (user && fresh?.user._id === user._id && fresh.user.role !== user.role) saveUser({ ...user, ...fresh.user } as User);
  }, [fresh, user]);

  const links = [...LINKS, ...(user && user.role !== "user" ? [[homeFor(user.role), user.role === "admin" ? "Admin" : "My events"] as const] : [])];
  const item = ({ isActive }: { isActive: boolean }) => `inline-flex min-h-11 items-center font-bold underline-offset-[7px] decoration-[3px] decoration-red hover:underline ${isActive ? "underline" : ""}`;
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
    <Link to="/login" className="btn btn-ink btn-small">Log in</Link>
  );

  return (
    <header className="relative z-30">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:bg-ink focus:p-3 focus:text-white">Go to the content</a>
      <div className="wrap flex h-[84px] items-center gap-9">
        <Link to="/" className="t-print mr-auto text-[2.5rem]">EventifyX</Link>
        <nav aria-label="Main" className="hidden items-center gap-9 md:flex">
          {links.map(([to, name]) => <NavLink key={to} to={to} className={item}>{name}</NavLink>)}
          {account}
        </nav>
        <button className="btn btn-ink btn-small md:hidden" aria-expanded={open} aria-controls="menu" onClick={() => setOpen(!open)}>{open ? "Close" : "Menu"}</button>
      </div>
      {open && (
        <nav id="menu" aria-label="Main" className="absolute inset-x-0 top-[84px] flex flex-col items-start gap-2 border-y-2 border-ink bg-white px-5 py-5 text-[21px] md:hidden">
          {links.map(([to, name]) => <NavLink key={to} to={to} className={item}>{name}</NavLink>)}
          {account}
        </nav>
      )}
    </header>
  );
}

export function Footer() {
  return (
    <footer className="bg-ink text-white">
      <div className="wrap grid grid-cols-2 gap-10 py-14 md:grid-cols-[1fr_auto_auto] md:gap-20">
        <div className="max-md:col-span-2">
          <p className="t-print text-[2.5rem]">EventifyX</p>
          <p className="mt-3 max-w-[34ch] text-white/75">Find an event, pay in rupees, and keep your ticket on your phone.</p>
        </div>
        <ul className="space-y-1 font-semibold">
          {LINKS.map(([to, name]) => <li key={to}><Link className="inline-flex min-h-11 items-center hover:underline" to={to}>{name}</Link></li>)}
        </ul>
        <ul className="space-y-1 font-semibold">
          <li><Link className="inline-flex min-h-11 items-center hover:underline" to="/contact">Contact</Link></li>
          <li><Link className="inline-flex min-h-11 items-center hover:underline" to="/photos">Photo credits</Link></li>
        </ul>
      </div>
    </footer>
  );
}

export function SampleNote() {
  return (
    <p role="status" className="bg-ink px-5 py-2.5 text-center text-[15px] font-semibold text-white">
      These are example events. The ticket server is not answering now, so you can look around but not buy.
    </p>
  );
}

export default function Layout() {
  return (
    <div className="flex min-h-svh flex-col">
      <Nav />
      <main id="main" className="flex-1 overflow-x-clip"><Outlet /></main>
      <Footer />
    </div>
  );
}
