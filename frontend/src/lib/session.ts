import { useSelector } from "react-redux";
import store from "../app/store";
import { loginSuccess, logout, setUser, selectCurrentUser } from "../app/slices/authslice";
import type { User } from "../types/user";

const KEYS = ["accessToken", "refreshToken", "user"] as const;
const boxes = () => [localStorage, sessionStorage];

export type Session = { user: User; accessToken: string; refreshToken: string };

/** Keep the login in this browser (remember) or only until the tab is closed. */
export function startSession(data: Session, remember: boolean) {
  boxes().forEach((b) => KEYS.forEach((k) => b.removeItem(k)));
  const box = remember ? localStorage : sessionStorage;
  box.setItem("accessToken", data.accessToken);
  box.setItem("refreshToken", data.refreshToken);
  box.setItem("user", JSON.stringify(data.user));
  store.dispatch(loginSuccess(data));
}

export function endSession() {
  boxes().forEach((b) => KEYS.forEach((k) => b.removeItem(k)));
  store.dispatch(logout());
}

export function saveTokens({ accessToken, refreshToken }: { accessToken?: string; refreshToken?: string }) {
  if (!accessToken || !refreshToken) return;
  const box = localStorage.getItem("accessToken") ? localStorage : sessionStorage;
  box.setItem("accessToken", accessToken);
  box.setItem("refreshToken", refreshToken);
}

export function saveUser(user: User) {
  const box = localStorage.getItem("accessToken") ? localStorage : sessionStorage;
  box.setItem("user", JSON.stringify(user));
  store.dispatch(setUser(user));
}

export const useUser = () => useSelector(selectCurrentUser);
export const homeFor = (role?: string | null) => (role === "admin" ? "/admin" : role === "event_manager" ? "/manager" : "/events");

/** The message the server sent, or a plain one. */
export function errorText(err: unknown, fallback: string): string {
  const e = err as { response?: { data?: { message?: string } }; code?: string };
  if (e?.response?.data?.message) return e.response.data.message;
  if (e?.code === "ERR_NETWORK" || e?.code === "ECONNABORTED") return "The server is not answering. Please try again in a minute.";
  return fallback;
}
