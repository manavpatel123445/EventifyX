import { useEffect, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { fullDate } from "../lib/events";
import { errorText, homeFor, saveTokens, saveUser, startSession, useUser } from "../lib/session";
import { forgotPassword, loginUser, registerUser, resetPassword } from "../services/authService";
import { changePassword, getProfile, updateProfile } from "../services/userService";
import { Ticket } from "../ticket/Ticket";
import { Notice, Password, Text, useTitle } from "../ui/kit";

const isMail = (s: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
const noMail = (s: string) => (isMail(s) ? "" : "Write an email like name@example.com");
const noPass = (s: string) => (s.length < 6 ? "Use 6 letters or more" : "");

/** The form on one side, a ticket with your own name on the other. */
function Door({ title, name, note, children }: { title: string; name: string; note: string; children: ReactNode }) {
  const today = new Date();
  return (
    <div className="table-light -mt-[84px] pt-[84px]">
      <div className="wrap grid min-h-[calc(100svh-84px)] items-center gap-14 py-12 lg:grid-cols-[440px_1fr] lg:gap-24">
        <div>
          <h1 className="t-big mb-8">{title}</h1>
          {children}
        </div>
        <div className="hidden rotate-[-5deg] drop-shadow-2xl lg:block" aria-hidden="true">
          <Ticket face={{ title: name || "Your name here", photo: "/events/lights-up.webp", day: "From", date: today.toLocaleDateString("en-GB", { day: "numeric", month: "short" }), time: "Now", place: "Place", hall: "Front row", price: "Admit one", note, qr: window.location.origin, tone: "red" }} />
        </div>
      </div>
    </div>
  );
}

function useSend() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async (work: () => Promise<void>, fallback: string) => {
    setBusy(true);
    setError("");
    try {
      await work();
    } catch (e) {
      setError(errorText(e, fallback));
    } finally {
      setBusy(false);
    }
  };
  return { busy, error, send };
}

export function Login() {
  useTitle("Log in");
  const user = useUser();
  const go = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [keep, setKeep] = useState(true);
  const [tried, setTried] = useState(false);
  const { busy, error, send } = useSend();
  if (user && !busy) return <Navigate to={from ?? homeFor(user.role)} replace />;
  return (
    <Door title="Welcome back" name={email.split("@")[0]} note="Not for sale">
      <form noValidate className="space-y-5" onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (noMail(email) || !password) return;
        send(async () => {
          const data = await loginUser({ email: email.trim().toLowerCase(), password });
          startSession(data, keep);
          go(from ?? homeFor(data.user.role), { replace: true });
        }, "We could not log you in.");
      }}>
        {from && <Notice>Please log in first.</Notice>}
        <Text label="Email" type="email" autoComplete="email" value={email} onChange={setEmail} error={tried ? noMail(email) : ""} />
        <Password label="Password" autoComplete="current-password" value={password} onChange={setPassword} error={tried && !password ? "Write your password" : ""} />
        <label className="flex min-h-11 cursor-pointer items-center gap-3 font-semibold"><input type="checkbox" className="size-5 accent-ink" checked={keep} onChange={(e) => setKeep(e.target.checked)} /> Keep me logged in on this device</label>
        {error && <Notice bad>{error === "Invalid credentials" ? "The email or the password is wrong." : error}</Notice>}
        <button className="btn w-full" disabled={busy}>{busy ? "One moment" : "Log in"}</button>
        <p className="flex flex-wrap justify-between gap-3"><Link className="link" to="/register" state={{ from }}>Make an account</Link><Link className="link" to="/forgot-password">Forgot password</Link></p>
      </form>
    </Door>
  );
}

export function Register() {
  useTitle("Make an account");
  const user = useUser();
  const go = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const [f, set] = useState({ name: "", email: "", password: "" });
  const [tried, setTried] = useState(false);
  const { busy, error, send } = useSend();
  const bad = { name: f.name.trim().length < 3 ? "Use 3 letters or more" : "", email: noMail(f.email), password: noPass(f.password) };
  if (user && !busy) return <Navigate to={from ?? homeFor(user.role)} replace />;
  return (
    <Door title="Your name on the list" name={f.name} note="Member">
      <form noValidate className="space-y-5" onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (bad.name || bad.email || bad.password) return;
        send(async () => {
          startSession(await registerUser({ name: f.name.trim(), email: f.email.trim().toLowerCase(), password: f.password }), true);
          go(from ?? "/events", { replace: true });
        }, "We could not make your account.");
      }}>
        <Text label="Name" autoComplete="name" value={f.name} onChange={(name) => set({ ...f, name })} error={tried ? bad.name : ""} />
        <Text label="Email" type="email" autoComplete="email" value={f.email} onChange={(email) => set({ ...f, email })} error={tried ? bad.email : ""} />
        <Password label="Password" autoComplete="new-password" value={f.password} onChange={(password) => set({ ...f, password })} error={tried ? bad.password : ""} />
        {error && <Notice bad>{error === "Email already registered" ? "There is already an account with this email. Log in with it." : error}</Notice>}
        <button className="btn w-full" disabled={busy}>{busy ? "One moment" : "Make an account"}</button>
        <p>Have an account? <Link className="link" to="/login" state={{ from }}>Log in</Link></p>
      </form>
    </Door>
  );
}

export function Forgot() {
  useTitle("New password");
  const [email, setEmail] = useState("");
  const [tried, setTried] = useState(false);
  const [sent, setSent] = useState(false);
  const { busy, error, send } = useSend();
  return (
    <Door title="Forgot your password?" name={email.split("@")[0]} note="We know you">
      {sent ? <Notice>If there is an account with this email, we sent a link to it. The link works for 10 minutes.</Notice> : (
        <form noValidate className="space-y-5" onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (!noMail(email)) send(async () => { await forgotPassword(email.trim().toLowerCase()); setSent(true); }, "We could not send the email.");
        }}>
          <p>Write your email. We send you a link to make a new password.</p>
          <Text label="Email" type="email" autoComplete="email" value={email} onChange={setEmail} error={tried ? noMail(email) : ""} />
          {error && <Notice bad>{error}</Notice>}
          <button className="btn w-full" disabled={busy}>{busy ? "One moment" : "Send the link"}</button>
        </form>
      )}
      <p className="mt-6"><Link className="link" to="/login">Back to log in</Link></p>
    </Door>
  );
}

export function Reset() {
  useTitle("New password");
  const { token = "" } = useParams();
  const [password, setPassword] = useState("");
  const [tried, setTried] = useState(false);
  const [done, setDone] = useState(false);
  const { busy, error, send } = useSend();
  return (
    <Door title="Make a new password" name="" note="Almost there">
      {done ? <><Notice>Your new password works now.</Notice><Link className="btn mt-6" to="/login">Log in</Link></> : (
        <form noValidate className="space-y-5" onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (!noPass(password)) send(async () => { await resetPassword(token, password); setDone(true); }, "We could not save the password.");
        }}>
          <Password label="New password" autoComplete="new-password" value={password} onChange={setPassword} error={tried ? noPass(password) : ""} />
          {error && <Notice bad>{error.includes("expired") ? "This link is too old. Ask for a new one." : error}</Notice>}
          <button className="btn w-full" disabled={busy}>{busy ? "One moment" : "Save password"}</button>
        </form>
      )}
    </Door>
  );
}

export function Profile() {
  useTitle("Profile");
  const user = useUser()!;
  const { data, error: loadError } = useQuery({ queryKey: ["me"], queryFn: getProfile });
  const [f, set] = useState({ name: user.name, phone: user.phone ?? "" });
  const [p, setP] = useState({ old: "", new: "" });
  const [ok, setOk] = useState("");
  const a = useSend();
  const b = useSend();
  useEffect(() => {
    if (data?.user) set({ name: data.user.name, phone: data.user.phone ?? "" });
  }, [data]);
  const badPhone = f.phone && !/^\+?[1-9]\d{6,14}$/.test(f.phone.replace(/\s/g, "")) ? "Write only numbers, like +919876543210" : "";

  return (
    <div className="wrap max-w-[1000px] pb-16 pt-6 md:pt-8">
      <h1 className="t-huge">{user.name}</h1>
      <p className="mt-5 text-[17px]">{user.email}{data?.user.createdAt ? `, member since ${fullDate(data.user.createdAt)}` : ""}</p>
      {loadError && <div className="mt-6"><Notice bad>{errorText(loadError, "We could not load your profile.")}</Notice></div>}
      <div className="mt-6 flex flex-wrap gap-4">
        <Link className="btn btn-line" to="/my-tickets">My tickets</Link>
        <Link className="btn btn-line" to="/my-events">My event requests</Link>
        {user.role !== "user" && <Link className="btn btn-line" to={homeFor(user.role)}>{user.role === "admin" ? "Admin" : "Host pages"}</Link>}
      </div>
      <div className="mt-14 grid gap-14 border-t-2 border-ink pt-8 md:grid-cols-2">
        <form className="space-y-5" onSubmit={(e) => {
          e.preventDefault();
          if (f.name.trim().length < 3 || badPhone) return;
          setOk("");
          a.send(async () => {
            const phone = f.phone.replace(/\s/g, "");
            const r = await updateProfile({ name: f.name.trim(), ...(phone ? { phone } : {}) });
            saveUser({ ...user, ...r.user } as typeof user);
            setOk("Saved.");
          }, "We could not save this.");
        }}>
          <h2 className="t-mid">Your details</h2>
          <Text label="Name" autoComplete="name" value={f.name} onChange={(name) => set({ ...f, name })} error={f.name.trim().length < 3 ? "Use 3 letters or more" : ""} />
          <Text label="Phone" type="tel" autoComplete="tel" value={f.phone} onChange={(phone) => set({ ...f, phone })} error={badPhone} hint="You can leave this empty." />
          {a.error && <Notice bad>{a.error}</Notice>}
          {ok === "Saved." && <Notice>{ok}</Notice>}
          <button className="btn" disabled={a.busy}>Save details</button>
        </form>
        <form className="space-y-5" onSubmit={(e) => {
          e.preventDefault();
          if (!p.old || noPass(p.new)) return;
          setOk("");
          b.send(async () => {
            const fresh = await changePassword({ currentPassword: p.old, newPassword: p.new });
            /* All older logins stop now, also the one of this browser. */
            saveTokens(fresh);
            setP({ old: "", new: "" });
            setOk("password");
          }, "We could not change the password.");
        }}>
          <h2 className="t-mid">Password</h2>
          <input type="text" autoComplete="username" value={user.email} readOnly hidden />
          <Password label="Password now" autoComplete="current-password" value={p.old} onChange={(old) => setP({ ...p, old })} />
          <Password label="New password" autoComplete="new-password" value={p.new} onChange={(n) => setP({ ...p, new: n })} error={p.new ? noPass(p.new) : ""} />
          {b.error && <Notice bad>{b.error === "Current password is incorrect" ? "Your password now is not right." : b.error}</Notice>}
          {ok === "password" && <Notice>Your new password works now.</Notice>}
          <button className="btn" disabled={b.busy || !p.old || !!noPass(p.new)}>Change password</button>
        </form>
      </div>
    </div>
  );
}
