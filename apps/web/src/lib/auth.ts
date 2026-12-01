"use client";

// Signed-in state shared by every page. The first subscriber restores the
// session from the refresh cookie; later pages reuse the result.

import { useSyncExternalStore } from "react";

import {
  deleteAccount as apiDeleteAccount,
  getMe,
  refreshSession,
  signInWithGoogle,
  signInWithLine,
  signOut as apiSignOut,
  updateDisplayName,
  type Provider,
  type User,
} from "./api";
import type { Messages } from "./i18n/messages";
import { forgetLastAccount, readLastAccount, rememberLastAccount } from "./last-account";
import { restoreWithRetry } from "./session-restore";

/** Why the last sign-in failed; the page shows it in the visitor's language. */
export type AuthError = keyof Messages["auth"]["errors"];

export type AuthState =
  /** reconnecting: the API is asleep or restarting; we keep trying before deciding. */
  | { kind: "checking"; reconnecting?: boolean }
  | { kind: "signed-out"; error?: AuthError }
  | { kind: "signed-in"; user: User };

let state: AuthState = { kind: "checking" };
let started = false;
// Bumped by every explicit sign-in result so a session restore cannot
// overwrite it: one that started earlier (e.g. on the LINE callback page) is
// ignored, and none starts later.
let generation = 0;

function decided() {
  generation++;
  started = true;
}
const listeners = new Set<() => void>();

function set(next: AuthState, provider?: Provider) {
  state = next;
  if (next.kind === "signed-in") rememberLastAccount(next.user, provider);
  listeners.forEach((l) => l());
}

/**
 * Resolves when retrying is worth it again: the user comes back to the app,
 * the phone gets a connection, or a minute has passed.
 */
function untilWorthRetrying(): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", done);
      resolve();
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") done();
    };
    const timer = setTimeout(done, 60_000);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("online", done);
  });
}

function restore() {
  if (started) return;
  started = true;
  const gen = generation;
  const settle = (next: AuthState) => {
    if (gen === generation) set(next);
  };
  // Only a 401 on refresh means signed out. While the API cannot answer
  // (asleep, restarting after a deploy, offline) keep "checking" and retry,
  // so a slow server never looks like a lost session.
  const attempt = (): Promise<void> =>
    restoreWithRetry({
      attempt: refreshSession,
      sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
      onWaiting: () => settle({ kind: "checking", reconnecting: true }),
      stop: () => gen !== generation,
    }).then(async (outcome) => {
      if (outcome === "ok") return settle({ kind: "signed-in", user: await getMe() });
      if (outcome === "signed-out") return settle({ kind: "signed-out" });
      // Someone who was signed in here never sees the sign-in buttons just
      // because the server is away: keep waiting and try again when they
      // come back to the app. A first-time visitor gets the buttons and a note.
      if (gen !== generation) return;
      if (!readLastAccount()) return settle({ kind: "signed-out", error: "unavailable" });
      await untilWorthRetrying();
      if (gen === generation) return attempt();
    });
  attempt().catch(() => settle({ kind: "signed-out", error: "unavailable" }));
}

function subscribe(l: () => void) {
  listeners.add(l);
  restore();
  return () => listeners.delete(l);
}

const serverState: AuthState = { kind: "checking" };

export function useAuth(): AuthState {
  return useSyncExternalStore(subscribe, () => state, () => serverState);
}

async function signInWith(provider: Provider, attempt: () => Promise<User>) {
  decided();
  try {
    set({ kind: "signed-in", user: await attempt() }, provider);
  } catch {
    set({ kind: "signed-out", error: "failed" });
  }
}

/** Google's own button gives an ID token; our button gives an authorization code. */
export const signIn = (proof: { id_token: string } | { code: string }) => signInWith("google", () => signInWithGoogle(proof));

export const signInLine = (code: string, state: string) => signInWith("line", () => signInWithLine(code, state));

/** Shows a sign-in error on the home page (e.g. the user cancelled at LINE). */
export function signInFailed(error: AuthError) {
  decided();
  set({ kind: "signed-out", error });
}

/** Ends the session and forgets this browser's last account: the next sign-in starts from the full choice. */
export async function signOut() {
  forgetLastAccount();
  await apiSignOut();
  set({ kind: "signed-out" });
}

/** Saves a new display name and shows it everywhere at once. */
export async function rename(displayName: string) {
  const user = await updateDisplayName(displayName);
  if (state.kind === "signed-in") set({ kind: "signed-in", user });
}

export async function deleteAccount() {
  await apiDeleteAccount();
  forgetLastAccount();
  set({ kind: "signed-out" });
}
