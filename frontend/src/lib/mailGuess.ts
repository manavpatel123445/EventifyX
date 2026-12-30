const KNOWN = ["gmail.com", "yahoo.com", "yahoo.co.in", "yahoo.in", "outlook.com", "hotmail.com", "icloud.com", "rediffmail.com", "ymail.com", "mail.com", "live.com", "proton.me"];

function steps(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let k = 1; k <= b.length; k++) next[k] = Math.min(row[k] + 1, next[k - 1] + 1, row[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

/** "asha@gmial.com" was probably meant to be "asha@gmail.com". Empty when the email looks fine. */
export function mailGuess(email: string) {
  const [name, host] = email.trim().toLowerCase().split("@");
  if (!name || !host || host.length < 5 || KNOWN.includes(host)) return "";
  const best = KNOWN.map((k) => [steps(host, k), k] as const).sort((a, b) => a[0] - b[0])[0];
  return best[0] <= 2 ? `${name}@${best[1]}` : "";
}
