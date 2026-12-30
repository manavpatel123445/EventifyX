import { keep } from "./store";

/** Orders made in this browser. So a guest finds the tickets again without an account. */
export type Order = { id: string; email: string };
const store = keep<Order[]>("orders", []);
export const useOrders = store.use;
export const addOrder = (o: Order) => {
  const had = store.get().find((x) => x.id === o.id);
  store.set([{ id: o.id, email: o.email || had?.email || "" }, ...store.get().filter((x) => x.id !== o.id)].slice(0, 20));
};
export const dropOrder = (id: string) => store.set(store.get().filter((x) => x.id !== id));

/** The order that waits on the payment page, and the address of our page before it. */
const KEY = "waiting-order";
export type Waiting = { id: string; back: string };
export const waiting = {
  get: (): Waiting | null => {
    try {
      return JSON.parse(sessionStorage.getItem(KEY) ?? "null");
    } catch {
      return null;
    }
  },
  set: (w: Waiting) => sessionStorage.setItem(KEY, JSON.stringify(w)),
  clear: () => sessionStorage.removeItem(KEY),
};
