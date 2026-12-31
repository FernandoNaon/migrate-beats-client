import { createContext, useCallback, useContext, useState, useEffect, type ReactNode } from "react";
import {
  exchangeSpotifyCode,
  getAuthMe,
  logoutSession,
  getSessionToken,
  clearSessionToken,
  type SpotifyUser,
  type TidalUser,
  type AppUser,
  type AuthMePayload,
} from "../lib/api";

interface AuthState {
  sessionToken: string | null;
  spotifyUser: SpotifyUser | null;
  tidalUser: TidalUser | null;
  appUser: AppUser | null; // Database user with usage info
  isLoading: boolean;
}

interface AuthContextType extends AuthState {
  /** Exchange a Spotify OAuth code for a session token (called from the callback page). */
  exchangeCode: (code: string) => Promise<void>;
  /** Apply a fresh sign-in / profile payload from the server (e.g. after a Tidal login). */
  applyAuth: (payload: AuthMePayload) => void;
  logout: () => void;
  /** Signed in to the app, whichever provider was used. */
  isAuthenticated: boolean;
  isSpotifyConnected: boolean;
  isTidalConnected: boolean;
  /** Where a signed-in user lands. */
  homePath: string;
  migrationsRemaining: number;
  /** Back-compat alias: holds the session token. Existing call sites pass this to api fns
   *  (which now authenticate via the Bearer header, so the value itself is ignored). */
  spotifyCode: string | null;
  /** Back-compat: Tidal api fns still take a session id; the server now identifies the
   *  Tidal account from the session token and ignores this value. */
  tidalSessionId: string | null;
}

const AuthContext = createContext<AuthContextType | null>(null);

// The Tidal login used to live in a server-memory session keyed by this id.
localStorage.removeItem("tidal_session_id");

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({
    sessionToken: getSessionToken(),
    spotifyUser: null,
    tidalUser: null,
    appUser: null,
    isLoading: true,
  });

  // On mount (or when a session token appears), hydrate the profile.
  useEffect(() => {
    const token = state.sessionToken;
    if (token && !state.appUser) {
      getAuthMe()
        .then(({ spotify_user, tidal_user, app_user }) => {
          setState((prev) => ({
            ...prev,
            // A profile without an id is an old server's "Spotify unavailable" placeholder.
            spotifyUser: spotify_user?.id ? spotify_user : null,
            tidalUser: tidal_user ?? null,
            appUser: app_user,
            isLoading: false,
          }));
        })
        .catch(() => {
          // Token expired/invalid — fetchApi already cleared it on 401.
          clearSessionToken();
          setState((prev) => ({ ...prev, sessionToken: null, isLoading: false }));
        });
    } else {
      setState((prev) => ({ ...prev, isLoading: false }));
    }
  }, [state.sessionToken]);

  const applyAuth = useCallback((payload: AuthMePayload) => {
    setState({
      sessionToken: getSessionToken(),
      spotifyUser: payload.spotify_user?.id ? payload.spotify_user : null,
      tidalUser: payload.tidal_user ?? null,
      appUser: payload.app_user,
      isLoading: false,
    });
  }, []);

  const exchangeCode = async (code: string) => {
    applyAuth(await exchangeSpotifyCode(code));
  };

  const logout = () => {
    logoutSession().catch(() => {});
    setState({
      sessionToken: null,
      spotifyUser: null,
      tidalUser: null,
      appUser: null,
      isLoading: false,
    });
  };

  const migrationsRemaining = state.appUser?.usage
    ? state.appUser.usage.migrations_limit - state.appUser.usage.migrations_today
    : 50;

  const isSpotifyConnected = !!state.spotifyUser;
  const isTidalConnected = !!state.tidalUser;

  return (
    <AuthContext.Provider
      value={{
        ...state,
        spotifyCode: state.sessionToken, // alias for existing call sites
        tidalSessionId: isTidalConnected ? "session" : null,
        exchangeCode,
        applyAuth,
        logout,
        isAuthenticated: !!state.sessionToken && !!state.appUser,
        isSpotifyConnected,
        isTidalConnected,
        homePath: isTidalConnected ? "/pulse" : isSpotifyConnected ? "/dashboard" : "/settings",
        migrationsRemaining,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}
