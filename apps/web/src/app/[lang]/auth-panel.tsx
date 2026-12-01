"use client";

import Link from "next/link";
import Script from "next/script";
import { type ReactNode, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";

import { getAuthProviders, startLineLogin, type AuthProviders } from "@/lib/api";
import { signIn, signInFailed, signOut, useAuth } from "@/lib/auth";
import { parseLastAccount, readLastAccountRaw } from "@/lib/last-account";
import { useMessages } from "@/lib/i18n/client";

import { Avatar } from "./avatar";

const clientId = process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID ?? "";

type GoogleId = {
  initialize(opts: { client_id: string; login_hint?: string; callback: (r: { credential: string }) => void }): void;
  prompt(listener?: (n: PromptMoment) => void): void;
  disableAutoSelect(): void;
};

type CodeClient = { requestCode(): void };

type PromptMoment = { isNotDisplayed?: () => boolean; isSkippedMoment?: () => boolean };

type GoogleOAuth2 = {
  initCodeClient(cfg: {
    client_id: string;
    scope: string;
    ux_mode: "popup";
    select_account?: boolean;
    login_hint?: string;
    callback: (r: { code?: string; error?: string }) => void;
    error_callback?: (e: { type: string }) => void;
  }): CodeClient;
};

declare global {
  interface Window {
    google?: { accounts: { id: GoogleId; oauth2: GoogleOAuth2 } };
  }
}

const LINE_CALLBACK = "/auth/line/callback";

const noSubscribe = () => () => {};

export function AuthPanel() {
  const state = useAuth();
  const [gisReady, setGisReady] = useState(false);
  const [providers, setProviders] = useState<AuthProviders | null>(null);
  const [pending, setPending] = useState<"google" | "line" | null>(null);
  const codeClient = useRef<CodeClient | null>(null);
  // The same, but straight to the last account: no chooser, no extra confirm.
  const quickClient = useRef<CodeClient | null>(null);
  // The account last signed in on this browser (until "Sign out"), and
  // whether the visitor asked for the full choice instead.
  // Read on every render (sign-out removes it); null on the server.
  const lastRaw = useSyncExternalStore(noSubscribe, () => readLastAccountRaw(), () => null);
  const last = useMemo(() => parseLastAccount(lastRaw), [lastRaw]);
  const [otherAccount, setOtherAccount] = useState(false);
  const m = useMessages();
  const t = m.auth;

  const signedOut = state.kind === "signed-out";

  useEffect(() => {
    if (signedOut) void getAuthProviders().then(setProviders);
  }, [signedOut]);

  const googleHint = last?.provider === "google" ? last.email : undefined;

  useEffect(() => {
    const google = window.google?.accounts;
    if (!gisReady || !google || !clientId || !signedOut || !providers) return;
    if (providers.google_code) {
      // GIS opens Google's account chooser in a popup and returns a one-time
      // code; the API swaps it for a verified ID token.
      const client = (hint?: string) =>
        google.oauth2.initCodeClient({
          client_id: clientId,
          scope: "openid email profile",
          ux_mode: "popup",
          // With a hint Google goes straight to that account, and closes the
          // popup by itself when it has nothing to ask.
          ...(hint ? { login_hint: hint, select_account: false } : { select_account: true }),
          callback: async (r) => {
            if (r.code) await signIn({ code: r.code });
            setPending(null);
          },
          error_callback: () => setPending(null), // popup closed or blocked
        });
      codeClient.current = client();
      quickClient.current = googleHint ? client(googleHint) : null;
      return;
    }
    // API without GOOGLE_CLIENT_SECRET: our button opens Google's own
    // account prompt (One Tap), which hands back an ID token directly.
    google.id.initialize({
      client_id: clientId,
      login_hint: googleHint,
      callback: async ({ credential }) => {
        await signIn({ id_token: credential });
        setPending(null);
      },
    });
  }, [gisReady, signedOut, providers, googleHint]);

  function startGoogle(quick = false) {
    const google = window.google?.accounts;
    if (!google) return;
    setPending("google");
    const client = quick ? quickClient.current : codeClient.current;
    if (client) {
      client.requestCode();
      return;
    }
    google.id.prompt((n) => {
      if (n.isNotDisplayed?.() || n.isSkippedMoment?.()) {
        setPending(null);
        signInFailed("googlePopup");
      }
    });
  }

  async function startLine() {
    setPending("line");
    try {
      window.location.assign(await startLineLogin(window.location.origin + LINE_CALLBACK));
    } catch {
      setPending(null);
      signInFailed("lineStart");
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <Script src="https://accounts.google.com/gsi/client" onReady={() => setGisReady(true)} />
      {state.kind === "checking" && (
        <p className="text-sm text-faint">{state.reconnecting ? m.common.reconnecting : m.common.checkingSignIn}</p>
      )}
      {state.kind === "signed-out" && last && !otherAccount && (
        <>
          <div className="flex flex-col items-center gap-1 pb-1 text-center">
            <h2 className="text-xl font-semibold tracking-tight text-primary">{t.welcomeBack}</h2>
            <p className="text-sm text-balance text-muted">{t.welcomeBackSubtitle}</p>
          </div>
          <SignInButton
            icon={last.provider === "google" ? <GoogleMark /> : <LineMark />}
            label={pending ? (pending === "google" ? t.googlePending : t.linePending) : t.continueAs(last.name)}
            disabled={
              pending !== null ||
              (last.provider === "google" ? !gisReady || !providers || !clientId : !providers?.line)
            }
            onClick={() => (last.provider === "google" ? startGoogle(true) : startLine())}
          />
          <p className="-mt-1 truncate text-center text-xs text-faint">
            {last.email ? `${t.via[last.provider]} · ${last.email}` : t.via[last.provider]}
          </p>
          <button
            type="button"
            className="mx-auto h-10 rounded-full px-4 text-sm text-muted underline underline-offset-4 transition-colors hover:text-fg cursor-pointer disabled:opacity-60"
            disabled={pending !== null}
            onClick={() => setOtherAccount(true)}
          >
            {t.useAnother}
          </button>
          {state.error && (
            <p role="alert" className="text-sm text-danger">
              {t.errors[state.error]}
            </p>
          )}
        </>
      )}
      {state.kind === "signed-out" && (!last || otherAccount) && (
        <>
          <div className="flex flex-col items-center gap-1 pb-1 text-center">
            <h2 className="text-xl font-semibold tracking-tight text-primary">{t.title}</h2>
            <p className="text-sm text-balance text-muted">{t.subtitle}</p>
          </div>
          <SignInButton
            icon={<GoogleMark />}
            label={pending === "google" ? t.googlePending : t.google}
            disabled={!gisReady || !providers || !clientId || pending !== null}
            onClick={() => startGoogle()}
          />
          {providers?.line && (
            <SignInButton
              icon={<LineMark />}
              label={pending === "line" ? t.linePending : t.line}
              disabled={pending !== null}
              onClick={startLine}
            />
          )}
          <p className="text-center text-xs leading-relaxed text-faint">
            {t.consentBefore}{" "}
            <Link href="/terms" className="underline underline-offset-4 hover:text-fg">
              {m.common.terms}
            </Link>{" "}
            {m.common.and}{" "}
            <Link href="/privacy" className="underline underline-offset-4 hover:text-fg">
              {m.common.privacy}
            </Link>{" "}
            {t.consentAfter}
          </p>
          {!clientId && <p className="text-sm text-danger">{t.noClientId}</p>}
          {state.error && (
            <p role="alert" className="text-sm text-danger">
              {t.errors[state.error]}
            </p>
          )}
        </>
      )}
      {state.kind === "signed-in" && (
        <div className="flex items-center gap-3 pt-1">
          <Avatar user={state.user} size="sm" />
          <div className="min-w-0 flex-1 text-sm">
            <p className="truncate font-medium">{state.user.display_name || state.user.email}</p>
            <Link href="/settings" className="text-muted hover:text-fg">
              {t.profileLink}
            </Link>
          </div>
          <button
            type="button"
            className="h-10 shrink-0 rounded-full px-3 text-sm text-muted transition-colors hover:bg-raised hover:text-fg cursor-pointer"
            onClick={async () => {
              window.google?.accounts.id.disableAutoSelect();
              await signOut();
            }}
          >
            {t.signOut}
          </button>
        </div>
      )}
    </div>
  );
}

type ButtonProps = { icon: ReactNode; label: string; disabled: boolean; onClick: () => void };

/**
 * Both providers share one outlined button with the primary gradient border, told apart by
 * its mark and label. The marks are our own one-colour drawings, not the
 * providers' official logos: the owner chose the app's look over Google's
 * and LINE's button guidelines (white/dark Google button, LINE green).
 */
function SignInButton({ icon, label, disabled, onClick }: ButtonProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="inline-flex h-13 w-full items-center justify-center gap-3 btn-outline-grad rounded-2xl px-6 text-base font-semibold transition-transform duration-150 active:scale-[0.98] disabled:cursor-wait disabled:opacity-60 cursor-pointer"
    >
      {icon}
      {label}
    </button>
  );
}

/** A "G" drawn as an open ring with a bar, in the button's text colour. */
function GoogleMark() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      className="h-6 w-6 shrink-0"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.6}
      strokeLinecap="round"
    >
      <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3" />
      <path d="M12.5 12h7" />
    </svg>
  );
}

/** A speech bubble with "LINE" knocked out, in the button's text colour. */
function LineMark() {
  return (
    <svg aria-hidden viewBox="0 0 24 24" className="h-6 w-6 shrink-0">
      <path
        fill="currentColor"
        d="M12 2.5c-5.8 0-10.5 3.8-10.5 8.5 0 4.2 3.7 7.7 8.8 8.4.4.1.8.3.9.6.1.3.1.7 0 1l-.1.9c0 .3-.2 1 .9.6 1.1-.5 6-3.6 8.2-6.1 1.5-1.7 2.3-3.4 2.3-5.4 0-4.7-4.7-8.5-10.5-8.5Z"
      />
      <text
        x="12"
        y="13.4"
        textAnchor="middle"
        fontSize="5.2"
        fontWeight="800"
        fill="var(--surface)"
        fontFamily="system-ui, sans-serif"
      >
        LINE
      </text>
    </svg>
  );
}
