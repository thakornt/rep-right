import { describe, expect, it } from "vitest";

import type { User } from "./api";
import {
  LAST_ACCOUNT_KEY,
  forgetLastAccount,
  parseLastAccount,
  readLastAccount,
  rememberLastAccount,
} from "./last-account";

function memory() {
  const m = new Map<string, string>();
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  };
}

const user = (over: Partial<User> = {}): User => ({
  id: "u1",
  email: "a@example.com",
  display_name: "เอ",
  picture_url: "",
  providers: ["google"],
  created_at: "2026-11-01T00:00:00Z",
  ...over,
});

describe("last account hint", () => {
  it("remembers name, email and the provider just used, and nothing else", () => {
    const kv = memory();
    rememberLastAccount(user({ providers: ["google", "line"] }), "google", kv);
    expect(JSON.parse(kv.m.get(LAST_ACCOUNT_KEY)!)).toEqual({
      provider: "google",
      name: "เอ",
      email: "a@example.com",
    });
  });

  it("keeps the earlier provider when a session is restored without one", () => {
    const kv = memory();
    rememberLastAccount(user({ providers: ["google", "line"] }), "google", kv);
    rememberLastAccount(user({ providers: ["google", "line"] }), undefined, kv);
    expect(readLastAccount(kv)?.provider).toBe("google");
  });

  it("falls back to the email when there is no display name", () => {
    const kv = memory();
    rememberLastAccount(user({ display_name: "" }), "google", kv);
    expect(readLastAccount(kv)?.name).toBe("a@example.com");
  });

  it("remembers a LINE account without an email", () => {
    const kv = memory();
    rememberLastAccount(user({ email: "", providers: ["line"] }), "line", kv);
    expect(readLastAccount(kv)).toEqual({ provider: "line", name: "เอ", email: "" });
  });

  it("is removed by forget (sign out, delete account)", () => {
    const kv = memory();
    rememberLastAccount(user(), "google", kv);
    forgetLastAccount(kv);
    expect(readLastAccount(kv)).toBeNull();
  });

  it.each([
    ["nothing", null],
    ["not json", "{"],
    ["unknown provider", '{"provider":"x","name":"a","email":"a@b"}'],
    ["google without email", '{"provider":"google","name":"a","email":""}'],
    ["missing name", '{"provider":"line","email":""}'],
  ])("ignores a bad stored value: %s", (_, raw) => {
    expect(parseLastAccount(raw)).toBeNull();
  });

  it("survives storage that throws", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
      removeItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readLastAccount(broken)).toBeNull();
    expect(() => rememberLastAccount(user(), "google", broken)).not.toThrow();
    expect(() => forgetLastAccount(broken)).not.toThrow();
  });
});
