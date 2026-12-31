import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  fetchPulseFeed,
  getAuthMe,
  getSessionToken,
  logoutSession,
  pollTidalLogin,
  setSessionToken,
} from "./api";

/** The app keeps its session token in localStorage; each test gets a private one. */
function memoryStorage(): Storage {
  const items = new Map<string, string>();
  return {
    get length() {
      return items.size;
    },
    clear: () => items.clear(),
    getItem: (key) => items.get(key) ?? null,
    key: (index) => [...items.keys()][index] ?? null,
    removeItem: (key) => void items.delete(key),
    setItem: (key, value) => void items.set(key, String(value)),
  };
}

/** Make the server answer every request with this status and JSON body. */
function serverAnswers(status: number, body: unknown) {
  const fetchMock = vi.fn<typeof fetch>(
    async () => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } })
  );
  vi.stubGlobal("fetch", fetchMock);
  return {
    lastRequest() {
      const [url, init] = fetchMock.mock.calls.at(-1)!;
      return {
        url: String(url),
        headers: new Headers(init?.headers),
        body: init?.body ? JSON.parse(String(init.body)) : undefined,
      };
    },
  };
}

beforeEach(() => {
  vi.stubGlobal("localStorage", memoryStorage());
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("every request", () => {
  it("carries the session token once signed in", async () => {
    setSessionToken("my-session");
    const server = serverAnswers(200, {});

    await getAuthMe();

    expect(server.lastRequest().url.endsWith("/auth/me")).toBe(true);
    expect(server.lastRequest().headers.get("Authorization")).toBe("Bearer my-session");
  });

  it("carries no Authorization header when signed out", async () => {
    const server = serverAnswers(200, {});

    await getAuthMe();

    expect(server.lastRequest().headers.has("Authorization")).toBe(false);
  });
});

describe("a 401 from the server", () => {
  it("signs the user out and reports the server's message", async () => {
    setSessionToken("expired-session");
    serverAnswers(401, { error: "Not authenticated" });

    await expect(getAuthMe()).rejects.toThrow("Not authenticated");

    expect(getSessionToken()).toBeNull();
  });
});

describe("any other error", () => {
  // "Connect Tidal first" is a 409: it must not cost the user their session.
  it.each([400, 404, 409, 500])("a %i keeps the user signed in", async (status) => {
    setSessionToken("my-session");
    serverAnswers(status, { error: "tidal_not_connected" });

    await expect(getAuthMe()).rejects.toThrow("tidal_not_connected");

    expect(getSessionToken()).toBe("my-session");
  });
});

describe("signing in with Tidal", () => {
  it("stores the session once Tidal has approved the link", async () => {
    const server = serverAnswers(200, { authenticated: true, session_token: "fresh-session" });

    const result = await pollTidalLogin("the-login-id");

    expect(result.authenticated).toBe(true);
    expect(server.lastRequest().body).toEqual({ login_id: "the-login-id" });
    expect(getSessionToken()).toBe("fresh-session");
  });

  it("stores nothing while the approval is still pending", async () => {
    serverAnswers(200, { authenticated: false });

    await pollTidalLogin("the-login-id");

    expect(getSessionToken()).toBeNull();
  });
});

describe("logging out", () => {
  it("forgets the session even when the server cannot be reached", async () => {
    setSessionToken("my-session");
    vi.stubGlobal(
      "fetch",
      vi.fn<typeof fetch>(async () => {
        throw new TypeError("Failed to fetch");
      })
    );

    await expect(logoutSession()).rejects.toThrow("Failed to fetch");

    expect(getSessionToken()).toBeNull();
  });
});

describe("the Pulse feed", () => {
  it("is null before the first sync", async () => {
    serverAnswers(404, { error: "no_library" });

    expect(await fetchPulseFeed(60)).toBeNull();
  });

  it("passes any other error on", async () => {
    serverAnswers(409, { error: "tidal_not_connected" });

    await expect(fetchPulseFeed(60)).rejects.toThrow("tidal_not_connected");
  });
});
