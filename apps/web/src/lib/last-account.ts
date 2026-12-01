// The last account signed in on this browser, so an expired session comes
// back with one tap ("Continue as …") instead of Google's account chooser.
//
// This is a hint, not a credential: name, email and which provider, in
// localStorage. Nothing here can sign anyone in; the provider still checks
// the person. It stays after the session expires and is removed only by an
// explicit sign-out or account deletion (and is described in the privacy policy).

import type { Provider, User } from "./api";

export type LastAccount = { provider: Provider; name: string; email: string };

export const LAST_ACCOUNT_KEY = "rr_last_account";

type KV = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function storage(): KV | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    return null; // storage blocked (private mode, settings)
  }
}

/** The provider used most recently: the newest one linked to the account. */
export function toLastAccount(user: User): LastAccount | null {
  const provider = user.providers.at(-1);
  if (!provider) return null;
  return { provider, name: user.display_name || user.email, email: user.email };
}

/** Reads a stored hint, ignoring anything malformed (an old format, a hand edit). */
export function parseLastAccount(raw: string | null): LastAccount | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<LastAccount>;
    if ((v.provider !== "google" && v.provider !== "line") || typeof v.name !== "string" || typeof v.email !== "string") {
      return null;
    }
    if (v.provider === "google" && !v.email) return null; // Google's hint needs the email
    return { provider: v.provider, name: v.name, email: v.email };
  } catch {
    return null;
  }
}

/** The stored string as is: a stable snapshot for useSyncExternalStore. */
export function readLastAccountRaw(kv: KV | null = storage()): string | null {
  try {
    return kv?.getItem(LAST_ACCOUNT_KEY) ?? null;
  } catch {
    return null;
  }
}

export function readLastAccount(kv: KV | null = storage()): LastAccount | null {
  return parseLastAccount(readLastAccountRaw(kv));
}

/** Remembers how this user signed in. `provider` is the one just used, when known. */
export function rememberLastAccount(user: User, provider?: Provider, kv: KV | null = storage()) {
  const hint = toLastAccount(user);
  if (!hint) return;
  if (provider && user.providers.includes(provider)) hint.provider = provider;
  // Keep the provider stored earlier if the user still has it: restoring a
  // session does not say which button was used last.
  const before = readLastAccount(kv);
  if (!provider && before && user.providers.includes(before.provider)) hint.provider = before.provider;
  if (hint.provider === "google" && !hint.email) return;
  try {
    kv?.setItem(LAST_ACCOUNT_KEY, JSON.stringify(hint));
  } catch {
    // storage full or blocked: the hint is a convenience only
  }
}

export function forgetLastAccount(kv: KV | null = storage()) {
  try {
    kv?.removeItem(LAST_ACCOUNT_KEY);
  } catch {
    // nothing to clear
  }
}
