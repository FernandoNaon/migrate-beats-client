import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  Settings as SettingsIcon,
  Link2,
  CheckCircle2,
  XCircle,
  RefreshCw,
  LogOut,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { disconnectTidal, getSpotifyLoginUrl } from "../lib/api";
import TidalConnect from "../components/TidalConnect";

export default function Settings() {
  const {
    spotifyUser,
    tidalUser,
    isAuthenticated,
    isSpotifyConnected,
    isTidalConnected,
    applyAuth,
    logout,
    isLoading: authLoading,
  } = useAuth();
  const navigate = useNavigate();
  const [tidalError, setTidalError] = useState<string | null>(null);

  useEffect(() => {
    if (!authLoading && !isAuthenticated) {
      navigate("/");
    }
  }, [authLoading, isAuthenticated, navigate]);

  const handleDisconnectTidal = async () => {
    setTidalError(null);
    try {
      applyAuth(await disconnectTidal());
    } catch (error) {
      setTidalError(error instanceof Error ? error.message : "Could not disconnect Tidal");
    }
  };

  const handleReconnectSpotify = async () => {
    try {
      const data = await getSpotifyLoginUrl();
      window.location.href = data.auth_url;
    } catch (error) {
      console.error("Error getting Spotify login URL:", error);
    }
  };

  if (authLoading) {
    return (
      <div
        className="flex items-center justify-center h-full"
        style={{ background: "var(--bg-cream)" }}
      >
        <div
          className="w-12 h-12 rounded-full animate-spin"
          style={{
            border: "4px solid var(--green-pale)",
            borderTopColor: "var(--green-primary)",
          }}
        />
      </div>
    );
  }

  return (
    <div
      className="p-4 md:p-8 max-w-4xl mx-auto"
      style={{ background: "var(--bg-cream)", minHeight: "100%" }}
    >
      <div className="mb-6 md:mb-8">
        <h1
          className="heading-lg mb-2 flex items-center gap-3"
          style={{ color: "var(--text-dark)" }}
        >
          <SettingsIcon
            className="w-8 h-8"
            style={{ color: "var(--green-primary)" }}
          />
          Settings
        </h1>
        <p style={{ color: "var(--text-medium)" }}>
          Manage your connected accounts
        </p>
      </div>

      {/* Connected Accounts */}
      <div className="space-y-6">
        <h2
          className="text-lg font-display font-semibold flex items-center gap-2"
          style={{ color: "var(--text-dark)" }}
        >
          <Link2 className="w-5 h-5" style={{ color: "var(--text-medium)" }} />
          Connected Accounts
        </h2>

        {/* Spotify Connection */}
        <div className="card p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <div
                className="w-14 h-14 rounded-2xl flex items-center justify-center flex-shrink-0"
                style={{ background: "#1DB95420" }}
              >
                <svg className="w-8 h-8" viewBox="0 0 24 24" fill="#1DB954">
                  <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z" />
                </svg>
              </div>
              <div>
                <h3
                  className="font-display font-semibold text-lg"
                  style={{ color: "var(--text-dark)" }}
                >
                  Spotify
                </h3>
                {isSpotifyConnected && spotifyUser ? (
                  <div
                    className="flex items-center gap-2 text-sm"
                    style={{ color: "var(--text-medium)" }}
                  >
                    <CheckCircle2
                      className="w-4 h-4"
                      style={{ color: "var(--green-primary)" }}
                    />
                    Connected as {spotifyUser.display_name}
                  </div>
                ) : (
                  <div
                    className="flex items-center gap-2 text-sm"
                    style={{ color: "var(--text-medium)" }}
                  >
                    <XCircle
                      className="w-4 h-4"
                      style={{ color: "var(--coral)" }}
                    />
                    Not connected
                  </div>
                )}
              </div>
            </div>
            {isSpotifyConnected ? (
              <button
                onClick={handleReconnectSpotify}
                className="btn-secondary"
              >
                <RefreshCw className="w-4 h-4" />
                Reconnect
              </button>
            ) : (
              <button
                onClick={handleReconnectSpotify}
                className="btn-primary"
                style={{ background: "#1DB954" }}
              >
                Connect
              </button>
            )}
          </div>
          {spotifyUser && (
            <div
              className="mt-4 pt-4 grid grid-cols-2 md:grid-cols-4 gap-4 text-sm"
              style={{ borderTop: "1px solid var(--border-light)" }}
            >
              <div>
                <p style={{ color: "var(--text-light)" }}>Account Type</p>
                <p
                  className="capitalize font-medium"
                  style={{ color: "var(--text-dark)" }}
                >
                  {spotifyUser.product || "Free"}
                </p>
              </div>
              <div>
                <p style={{ color: "var(--text-light)" }}>Country</p>
                <p
                  className="font-medium"
                  style={{ color: "var(--text-dark)" }}
                >
                  {spotifyUser.country || "N/A"}
                </p>
              </div>
              <div>
                <p style={{ color: "var(--text-light)" }}>Followers</p>
                <p
                  className="font-medium"
                  style={{ color: "var(--text-dark)" }}
                >
                  {spotifyUser.followers.toLocaleString()}
                </p>
              </div>
              <div>
                <p style={{ color: "var(--text-light)" }}>User ID</p>
                <p
                  className="truncate font-medium"
                  style={{ color: "var(--text-dark)" }}
                >
                  {spotifyUser.id}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Tidal Connection */}
        <div className="card p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <div
                className="w-14 h-14 rounded-2xl flex items-center justify-center flex-shrink-0"
                style={{ background: "var(--blue-soft)" }}
              >
                <svg
                  className="w-8 h-8"
                  viewBox="0 0 24 24"
                  fill="var(--text-dark)"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <path
                    d="
    M6 4 L3 7 L6 10 L9 7 Z
    M12 4 L9 7 L12 10 L15 7 Z
    M18 4 L15 7 L18 10 L21 7 Z
    M12 10 L9 13 L12 16 L15 13 Z
  "
                  />
                </svg>
              </div>
              <div>
                <h3
                  className="font-display font-semibold text-lg"
                  style={{ color: "var(--text-dark)" }}
                >
                  Tidal
                </h3>
                {isTidalConnected && tidalUser ? (
                  <div
                    className="flex items-center gap-2 text-sm"
                    style={{ color: "var(--text-medium)" }}
                  >
                    <CheckCircle2
                      className="w-4 h-4"
                      style={{ color: "var(--blue-accent)" }}
                    />
                    Connected as {tidalUser.name}
                  </div>
                ) : (
                  <div
                    className="flex items-center gap-2 text-sm"
                    style={{ color: "var(--text-medium)" }}
                  >
                    <XCircle
                      className="w-4 h-4"
                      style={{ color: "var(--coral)" }}
                    />
                    Not connected
                  </div>
                )}
              </div>
            </div>
            {isTidalConnected ? (
              <button
                onClick={handleDisconnectTidal}
                className="flex items-center justify-center gap-2 px-4 py-2 rounded-full font-medium transition-colors"
                style={{
                  background: "var(--bg-warm)",
                  color: "var(--text-medium)",
                  border: "1px solid var(--border-light)",
                }}
              >
                Disconnect
              </button>
            ) : (
              <TidalConnect label="Connect" buttonStyle={{ background: "var(--blue-accent)" }} />
            )}
          </div>

          {tidalError && (
            <div
              className="mt-4 p-4 rounded-2xl text-sm"
              style={{
                background: "var(--peach)",
                border: "1px solid var(--coral-light)",
                color: "var(--coral)",
              }}
            >
              {tidalError}
            </div>
          )}
        </div>
      </div>

      {/* Danger Zone */}
      <div className="mt-8 md:mt-12">
        <div
          className="card p-6"
          style={{ border: "1px solid var(--coral-light)" }}
        >
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3
                className="font-display font-semibold"
                style={{ color: "var(--text-dark)" }}
              >
                Disconnect All Accounts
              </h3>
              <p className="text-sm" style={{ color: "var(--text-medium)" }}>
                This will log you out and disconnect all connected services
              </p>
            </div>
            <button
              onClick={logout}
              className="flex items-center justify-center gap-2 px-4 py-2 rounded-full font-medium transition-colors"
              style={{
                background: "var(--peach)",
                color: "var(--coral)",
                border: "1px solid var(--coral-light)",
              }}
            >
              <LogOut className="w-4 h-4" />
              Logout
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
