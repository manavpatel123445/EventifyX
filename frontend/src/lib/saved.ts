import { useEffect } from "react";
import axiosInstance from "../services/axiosInstance";
import { keep } from "./store";
import { useUser } from "./session";

/* Without an account the hearts stay in this browser. With an account they are on the server too. */
const store = keep<string[]>("saved", []);
export const useSaved = store.use;

export async function toggleSaved(id: string, signedIn: boolean) {
  const had = store.get().includes(id);
  store.set(had ? store.get().filter((x) => x !== id) : [id, ...store.get()]);
  if (!signedIn) return;
  try {
    await (had ? axiosInstance.delete(`/users/me/saved/${id}`) : axiosInstance.put(`/users/me/saved/${id}`));
  } catch {
    /* The heart stays in this browser, and goes to the server at the next visit. */
  }
}

/** After login: send the hearts of this browser, then take the full list from the server. */
export function useSavedSync() {
  const id = useUser()?._id;
  useEffect(() => {
    if (!id) return;
    let off = false;
    (async () => {
      const read = async () => (await axiosInstance.get<{ data: string[] }>("/users/me/saved")).data.data;
      const there = await read();
      const fresh = store.get().filter((x) => !there.includes(x) && /^[a-f0-9]{24}$/.test(x));
      await Promise.allSettled(fresh.map((x) => axiosInstance.put(`/users/me/saved/${x}`)));
      const all = fresh.length ? await read() : there;
      if (!off) store.set([...all].reverse());
    })().catch(() => {});
    return () => void (off = true);
  }, [id]);
}
