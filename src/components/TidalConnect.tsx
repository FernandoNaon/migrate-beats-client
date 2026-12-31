import { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { ExternalLink } from "lucide-react";
import { startTidalLogin, pollTidalLogin, type TidalLoginResponse } from "../lib/api";
import { useAuth } from "../context/AuthContext";

export function TidalIcon({ className = "w-5 h-5", fill = "currentColor" }: { className?: string; fill?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill={fill} xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <path d="M6 4 L3 7 L6 10 L9 7 Z M12 4 L9 7 L12 10 L15 7 Z M18 4 L15 7 L18 10 L21 7 Z M12 10 L9 13 L12 16 L15 13 Z" />
    </svg>
  );
}

interface TidalConnectProps {
  label?: string;
  buttonClassName?: string;
  buttonStyle?: CSSProperties;
  /** Called once Tidal is connected and the auth state is updated. */
  onConnected?: () => void;
}

type Phase = "idle" | "starting" | "waiting";

/**
 * Connect (or sign in with) Tidal.
 *
 * Tidal has no redirect login for apps like this one: we get a link, the user approves
 * it on tidal.com, and we poll until Tidal confirms. Works both signed out (creates the
 * session) and signed in (adds Tidal to the current account).
 */
export default function TidalConnect({
  label = "Connect with Tidal",
  buttonClassName = "btn-primary",
  buttonStyle,
  onConnected,
}: TidalConnectProps) {
  const { applyAuth } = useAuth();
  const [phase, setPhase] = useState<Phase>("idle");
  const [login, setLogin] = useState<TidalLoginResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const cancelled = useRef(false);

  const stop = useCallback(() => {
    cancelled.current = true;
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
  }, []);

  useEffect(() => stop, [stop]);

  const start = async () => {
    setError(null);
    setPhase("starting");
    cancelled.current = false;
    try {
      const data = await startTidalLogin();
      if (cancelled.current) return;
      setLogin(data);
      setPhase("waiting");

      const deadline = Date.now() + data.expires_in * 1000;
      const everyMs = Math.max(data.interval || 2, 2) * 1000;
      const poll = async () => {
        if (cancelled.current) return;
        if (Date.now() > deadline) {
          setPhase("idle");
          setLogin(null);
          setError("The Tidal link expired before it was approved. Try again.");
          return;
        }
        try {
          const result = await pollTidalLogin(data.login_id);
          if (cancelled.current) return;
          if (result.authenticated) {
            setPhase("idle");
            setLogin(null);
            applyAuth(result);
            onConnected?.();
            return;
          }
          if (result.expired) {
            setPhase("idle");
            setLogin(null);
            setError("The Tidal link expired before it was approved. Try again.");
            return;
          }
        } catch {
          // A failed poll is not a failed login: keep waiting until the link expires.
        }
        timer.current = window.setTimeout(poll, everyMs);
      };
      timer.current = window.setTimeout(poll, everyMs);
    } catch (e) {
      setPhase("idle");
      setError(e instanceof Error ? e.message : "Could not start the Tidal login.");
    }
  };

  const cancel = () => {
    stop();
    setPhase("idle");
    setLogin(null);
  };

  if (phase === "waiting" && login) {
    return (
      <div
        className="rounded-2xl p-5 text-left w-full max-w-md"
        style={{ background: "var(--bg-warm)", border: "1px solid var(--border-light)" }}
      >
        <h4 className="font-medium mb-1" style={{ color: "var(--text-dark)" }}>
          Approve the connection in Tidal
        </h4>
        <p className="text-sm mb-4" style={{ color: "var(--text-medium)" }}>
          Open Tidal, sign in if asked, and confirm. This page continues on its own.
        </p>
        <a
          href={login.verification_uri}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center justify-center gap-2 w-full px-4 py-3 font-semibold rounded-xl mb-4"
          style={{ background: "var(--blue-accent)", color: "white" }}
        >
          <ExternalLink className="w-5 h-5" />
          Open Tidal to approve
        </a>
        <div className="flex items-center gap-3 mb-4">
          <span className="text-sm" style={{ color: "var(--text-medium)" }}>
            Code shown in Tidal:
          </span>
          <code
            className="flex-1 px-3 py-2 rounded-lg text-sm font-mono font-bold text-center tracking-widest"
            style={{ background: "var(--bg-cream)", color: "var(--blue-accent)", border: "1px solid var(--border-light)" }}
          >
            {login.user_code}
          </code>
        </div>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm" style={{ color: "var(--text-medium)" }}>
            <div
              className="w-4 h-4 rounded-full animate-spin"
              style={{ border: "2px solid var(--blue-soft)", borderTopColor: "var(--blue-accent)" }}
            />
            Waiting for approval…
          </div>
          <button onClick={cancel} className="text-sm font-medium" style={{ color: "var(--coral)" }}>
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <button onClick={start} disabled={phase === "starting"} className={buttonClassName} style={buttonStyle}>
        {phase === "starting" ? (
          <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin" />
        ) : (
          <TidalIcon />
        )}
        {phase === "starting" ? "Contacting Tidal…" : label}
      </button>
      {error && (
        <p className="text-sm max-w-xs text-center" style={{ color: "var(--coral)" }}>
          {error}
        </p>
      )}
    </div>
  );
}
