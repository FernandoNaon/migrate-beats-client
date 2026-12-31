import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Activity, AlertCircle, AudioLines, Compass, RefreshCw, Sparkles, Users } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import TidalConnect from "../components/TidalConnect";
import {
  fetchPulseFeed,
  fetchPulseStatus,
  startPulseSync,
  PULSE_WINDOWS,
  type PulseAlbumRef,
  type PulseFeed,
  type PulseFeedItem,
  type PulseKeyPerson,
  type PulseRecommendation,
  type PulseRoleCategory,
  type PulseSharedCredit,
  type PulseStatus,
  type PulseWindow,
} from "../lib/api";

// ---- wording ------------------------------------------------------------------------

const WINDOW_LABEL: Record<PulseWindow, string> = {
  30: "30 days",
  60: "60 days",
  90: "90 days",
  180: "6 months",
  365: "1 year",
};

/** "<person> ___ <record>" */
const DID: Record<PulseRoleCategory, string> = {
  production: "produced",
  engineering: "engineered",
  writing: "wrote on",
  performance: "played on",
  mastering: "mastered",
};

/** "<person>, the ___ here" */
const ROLE_NOUN: Record<PulseRoleCategory, string> = {
  production: "producer",
  engineering: "engineer",
  writing: "writer",
  performance: "player",
  mastering: "mastering engineer",
};

const PHASE_LABEL: Record<NonNullable<PulseStatus["sync"]["phase"]>, string> = {
  library: "Reading your Tidal library…",
  focus: "Looking up your recent likes…",
  people: "Following the people behind them…",
  catalog: "Mapping the rest of your library…",
};

const SYNC_ERROR: Record<string, string> = {
  tidal_not_connected: "Tidal needs to be reconnected (Settings) before Pulse can refresh.",
  tidal_rate_limited: "Tidal asked us to slow down. What we have so far is shown; try again in a few minutes.",
  tidal_unavailable: "Tidal isn't answering right now. What we have so far is shown.",
};

function listNames(names: string[], extra = 0): string {
  const shown = extra > 0 ? [...names, `${extra} more`] : names;
  if (shown.length <= 1) return shown.join("");
  return `${shown.slice(0, -1).join(", ")} and ${shown[shown.length - 1]}`;
}

function timeAgo(iso: string | null): string {
  if (!iso) return "";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.floor(days / 7)} weeks ago`;
  if (days < 365) return `${Math.floor(days / 30)} months ago`;
  const years = Math.floor(days / 365);
  return years === 1 ? "a year ago" : `${years} years ago`;
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

const tidalUrl = (kind: "artist" | "album" | "track", id: string) => `https://tidal.com/browse/${kind}/${id}`;

// ---- page ---------------------------------------------------------------------------

export default function Pulse() {
  const { isAuthenticated, isTidalConnected, isLoading: authLoading } = useAuth();
  const navigate = useNavigate();

  const [windowDays, setWindowDays] = useState<PulseWindow>(60);
  const [status, setStatus] = useState<PulseStatus | null>(null);
  const [feed, setFeed] = useState<PulseFeed | null>(null);
  const [feedLoaded, setFeedLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Bumped whenever a sync makes progress worth showing, to reload the feed.
  const [feedVersion, setFeedVersion] = useState(0);
  // Bumped by the Refresh button to run a forced sync.
  const [refreshCount, setRefreshCount] = useState(0);
  const lastProgress = useRef("");

  useEffect(() => {
    if (!authLoading && !isAuthenticated) navigate("/");
  }, [authLoading, isAuthenticated, navigate]);

  // Sync on open (cheap when nothing changed), then follow it until it settles.
  useEffect(() => {
    if (!isTidalConnected) return;
    let alive = true;
    let timer: number | undefined;

    const follow = async (start: boolean) => {
      try {
        const next = start ? await startPulseSync(refreshCount > 0) : await fetchPulseStatus();
        if (!alive) return;
        setStatus(next);
        const progress = `${next.sync.status}:${next.sync.phase}:${next.library.built_at}`;
        if (progress !== lastProgress.current) {
          lastProgress.current = progress;
          setFeedVersion((v) => v + 1);
        }
        if (next.sync.status === "running") timer = window.setTimeout(() => follow(false), 2000);
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : "Could not reach the server.");
      }
    };
    follow(true);

    return () => {
      alive = false;
      window.clearTimeout(timer);
    };
  }, [isTidalConnected, refreshCount]);

  useEffect(() => {
    if (!isTidalConnected) return;
    let alive = true;
    fetchPulseFeed(windowDays)
      .then((next) => {
        if (!alive) return;
        setFeed(next);
        setFeedLoaded(true);
        setError(null);
      })
      .catch((e) => {
        if (alive) setError(e instanceof Error ? e.message : "Could not load your feed.");
      });
    return () => {
      alive = false;
    };
  }, [isTidalConnected, windowDays, feedVersion]);

  if (authLoading) return <CenteredSpinner />;

  if (!isTidalConnected) {
    return (
      <Page>
        <Header />
        <EmptyState
          icon={<AudioLines className="w-7 h-7" />}
          title="Pulse listens to your Tidal likes"
          body="Like something on Tidal and Pulse tells you what it connects to: the artists it sounds like, the people who made it, and where to go next."
        >
          <TidalConnect buttonStyle={{ background: "var(--blue-accent)" }} />
        </EmptyState>
      </Page>
    );
  }

  const syncing = status?.sync.status === "running";
  const firstSync = feedLoaded && feed === null;

  return (
    <Page>
      <Header>
        <SyncStatus status={status} onRefresh={() => setRefreshCount((n) => n + 1)} />
      </Header>

      {error && <Notice tone="error">{error}</Notice>}
      {status?.sync.status === "error" && status.sync.error && (
        <Notice tone="error">{SYNC_ERROR[status.sync.error] ?? `The last refresh stopped early: ${status.sync.error}`}</Notice>
      )}
      {status?.library.truncated && (
        <Notice tone="info">Your library is larger than Pulse reads in one go, so the oldest likes are left out.</Notice>
      )}

      {!feedLoaded ? (
        <CenteredSpinner />
      ) : firstSync ? (
        <EmptyState
          icon={<Activity className="w-7 h-7" />}
          title={syncing ? "Reading your library for the first time" : "Nothing read yet"}
          body={
            syncing
              ? "This takes a minute or two the first time. After that, only what is new gets looked up."
              : "Pulse has not read your Tidal library yet."
          }
        >
          {syncing ? (
            <SyncProgress status={status!} />
          ) : (
            <button className="btn-primary" onClick={() => setRefreshCount((n) => n + 1)}>
              <RefreshCw className="w-4 h-4" /> Read my library
            </button>
          )}
        </EmptyState>
      ) : (
        feed && (
          <>
            <div className="mb-5 flex items-center justify-between gap-3 flex-wrap">
              <div className="pill-nav w-full sm:w-auto">
                {PULSE_WINDOWS.map((days) => (
                  <button key={days} className={days === windowDays ? "active" : ""} onClick={() => setWindowDays(days)}>
                    {WINDOW_LABEL[days]}
                  </button>
                ))}
              </div>
              <p className="text-sm" style={{ color: "var(--text-medium)" }}>
                {plural(feed.summary.likes_in_window, "like")} across {plural(feed.summary.artists_in_window, "artist")},{" "}
                <strong style={{ color: "var(--text-dark)" }}>{feed.summary.new_artists} new to you</strong>
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_300px] items-start">
              <div className="space-y-5 min-w-0">
                {feed.items.length === 0 ? (
                  <EmptyState
                    icon={<Compass className="w-7 h-7" />}
                    title={`No likes in the last ${WINDOW_LABEL[windowDays]}`}
                    body="Like a track, an album or an artist on Tidal and it shows up here with everything it connects to."
                  >
                    {windowDays !== 365 && (
                      <button className="btn-secondary" onClick={() => setWindowDays(365)}>
                        Look back a year
                      </button>
                    )}
                  </EmptyState>
                ) : (
                  <>
                    {feed.items.map((item) => (
                      <ArtistCard key={item.artist.id} item={item} syncing={syncing} />
                    ))}
                    {feed.summary.artists_in_window > feed.items.length && (
                      <p className="text-sm text-center" style={{ color: "var(--text-light)" }}>
                        Showing the {feed.items.length} most recent of {feed.summary.artists_in_window} artists.
                      </p>
                    )}
                  </>
                )}
              </div>
              <KeyPeople people={feed.key_people} />
            </div>
          </>
        )
      )}
    </Page>
  );
}

// ---- layout pieces ------------------------------------------------------------------

function Page({ children }: { children: ReactNode }) {
  return (
    <div className="p-4 sm:p-6 h-full overflow-auto" style={{ background: "var(--bg-cream)" }}>
      <div className="max-w-6xl mx-auto">{children}</div>
    </div>
  );
}

function Header({ children }: { children?: ReactNode }) {
  return (
    <header className="mb-5 flex items-start justify-between gap-3 flex-wrap">
      <div>
        <h1 className="font-display text-2xl font-semibold" style={{ color: "var(--text-dark)" }}>
          Pulse
        </h1>
        <p className="text-sm" style={{ color: "var(--text-medium)" }}>
          What you liked lately, and everything it connects to.
        </p>
      </div>
      {children}
    </header>
  );
}

function CenteredSpinner() {
  return (
    <div className="flex items-center justify-center py-24">
      <div
        className="w-10 h-10 rounded-full animate-spin"
        style={{ border: "4px solid var(--green-pale)", borderTopColor: "var(--green-primary)" }}
      />
    </div>
  );
}

function Notice({ tone, children }: { tone: "error" | "info"; children: ReactNode }) {
  return (
    <div
      className="mb-4 flex items-start gap-2 px-4 py-2 rounded-xl text-sm"
      style={{
        background: tone === "error" ? "var(--peach)" : "var(--blue-soft)",
        color: tone === "error" ? "var(--coral)" : "var(--text-dark)",
      }}
    >
      <AlertCircle className="w-4 h-4 mt-0.5 flex-shrink-0" />
      <span>{children}</span>
    </div>
  );
}

function EmptyState({ icon, title, body, children }: { icon: ReactNode; title: string; body: string; children?: ReactNode }) {
  return (
    <div
      className="rounded-3xl px-4 py-10 sm:px-6 sm:py-12 flex flex-col items-center text-center gap-4"
      style={{ background: "var(--bg-warm)", border: "1px solid var(--border-light)" }}
    >
      <div
        className="w-14 h-14 rounded-2xl flex items-center justify-center"
        style={{ background: "var(--green-pale)", color: "var(--green-primary)" }}
      >
        {icon}
      </div>
      <h2 className="font-display text-xl font-medium" style={{ color: "var(--text-dark)" }}>
        {title}
      </h2>
      <p className="max-w-md" style={{ color: "var(--text-medium)" }}>
        {body}
      </p>
      {children}
    </div>
  );
}

// ---- sync ---------------------------------------------------------------------------

function SyncProgress({ status }: { status: PulseStatus }) {
  const { phase, done, total } = status.sync;
  const share = total > 0 ? Math.min(100, Math.round((done / total) * 100)) : 0;
  return (
    <div className="w-full max-w-xs">
      <p className="text-xs mb-1.5" style={{ color: "var(--text-medium)" }}>
        {phase ? PHASE_LABEL[phase] : "Starting…"}
        {total > 0 && ` ${share}%`}
      </p>
      <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--border-light)" }}>
        <div
          className="h-full rounded-full transition-all duration-500"
          style={{ width: `${total > 0 ? share : 8}%`, background: "var(--green-primary)" }}
        />
      </div>
    </div>
  );
}

function SyncStatus({ status, onRefresh }: { status: PulseStatus | null; onRefresh: () => void }) {
  if (!status) return null;
  if (status.sync.status === "running") {
    return (
      <div className="w-full sm:w-64">
        <SyncProgress status={status} />
      </div>
    );
  }
  const builtAt = status.library.built_at;
  return (
    <div className="flex items-center justify-between gap-3 w-full sm:w-auto">
      {builtAt && (
        <span className="text-xs" style={{ color: "var(--text-light)" }}>
          {plural(status.library.tracks, "liked track")} · read {new Date(builtAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
        </span>
      )}
      <button
        onClick={onRefresh}
        className="flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-medium"
        style={{ background: "var(--bg-warm)", color: "var(--text-dark)", border: "1px solid var(--border-light)" }}
      >
        <RefreshCw className="w-4 h-4" />
        Refresh
      </button>
    </div>
  );
}

// ---- artist card --------------------------------------------------------------------

function Avatar({ src, name, size = 40 }: { src?: string | null; name: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  const style = { width: size, height: size };
  if (src && !broken) {
    return (
      <img
        src={src}
        alt=""
        loading="lazy"
        onError={() => setBroken(true)}
        className="rounded-full object-cover flex-shrink-0"
        style={{ ...style, background: "var(--border-light)" }}
      />
    );
  }
  return (
    <div
      className="rounded-full flex items-center justify-center flex-shrink-0 font-medium"
      style={{ ...style, background: "var(--green-pale)", color: "var(--green-primary)", fontSize: size * 0.4 }}
    >
      {name.charAt(0).toUpperCase()}
    </div>
  );
}

function Cover({ album, size = 40 }: { album: { cover?: string | null; title?: string | null }; size?: number }) {
  const [broken, setBroken] = useState(false);
  const style = { width: size, height: size };
  if (album.cover && !broken) {
    return (
      <img
        src={album.cover}
        alt=""
        loading="lazy"
        onError={() => setBroken(true)}
        className="rounded-lg object-cover flex-shrink-0"
        style={{ ...style, background: "var(--border-light)" }}
      />
    );
  }
  return <div className="rounded-lg flex-shrink-0" style={{ ...style, background: "var(--border-light)" }} />;
}

function Ext({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={`hover:underline ${className ?? ""}`}>
      {children}
    </a>
  );
}

function Section({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section className="pt-4 mt-4" style={{ borderTop: "1px solid var(--border-light)" }}>
      <h3
        className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider mb-3"
        style={{ color: "var(--text-medium)" }}
      >
        {icon}
        {title}
      </h3>
      {children}
    </section>
  );
}

function ArtistCard({ item, syncing }: { item: PulseFeedItem; syncing: boolean }) {
  const { artist } = item;
  const stillLooking = item.pending.similar || item.pending.credits || item.pending.people;
  const empty =
    item.similar_in_library.length === 0 && item.shared_credits.length === 0 && item.recommendations.length === 0;

  return (
    <article
      className="rounded-3xl p-4 sm:p-5"
      style={{ background: "var(--bg-warm)", border: "1px solid var(--border-light)" }}
    >
      <div className="flex items-start gap-3 sm:gap-4">
        <Avatar src={artist.image} name={artist.name} size={64} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="font-display text-xl font-semibold" style={{ color: "var(--text-dark)" }}>
              <Ext href={tidalUrl("artist", artist.id)}>{artist.name}</Ext>
            </h2>
            {item.is_new && <span className="tag tag-coral">New to you</span>}
          </div>
          <p className="text-sm" style={{ color: "var(--text-medium)" }}>
            Liked {timeAgo(item.last_like_at)}
            {!item.is_new && item.first_like_at && ` · in your library since ${new Date(item.first_like_at).getFullYear()}`}
            {item.library_track_count > 0 && ` · ${plural(item.library_track_count, "liked track")}`}
          </p>
        </div>
      </div>

      {item.liked.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2">
          {item.liked.map((liked) => (
            <li key={`${liked.type}-${liked.id}`} className="max-w-full">
              <Ext
                href={tidalUrl(liked.type, liked.id)}
                className="flex items-center gap-2 pl-1 pr-3 py-1 rounded-xl text-sm"
              >
                <Cover album={liked} size={32} />
                <span className="min-w-0">
                  <span className="block truncate max-w-[220px]" style={{ color: "var(--text-dark)" }}>
                    {liked.title}
                  </span>
                  <span className="block text-[11px] leading-tight" style={{ color: "var(--text-light)" }}>
                    {liked.type === "album" ? "Album" : `Track${liked.album_title ? ` · ${liked.album_title}` : ""}`}
                  </span>
                </span>
              </Ext>
            </li>
          ))}
          {item.liked_total > item.liked.length && (
            <li className="self-center text-xs" style={{ color: "var(--text-light)" }}>
              +{item.liked_total - item.liked.length} more
            </li>
          )}
        </ul>
      )}

      {item.about && <About about={item.about} />}

      {item.similar_in_library.length > 0 && (
        <Section icon={<AudioLines className="w-3.5 h-3.5" />} title="Sounds like what you already love">
          <ul className="flex flex-wrap gap-2">
            {item.similar_in_library.map((similar) => (
              <li key={similar.id}>
                <Ext
                  href={tidalUrl("artist", similar.id)}
                  className="flex items-center gap-2 pl-1 pr-3 py-1 rounded-full text-sm"
                >
                  <Avatar src={similar.image} name={similar.name} size={28} />
                  <span style={{ color: "var(--text-dark)" }}>{similar.name}</span>
                  <span className="text-xs" style={{ color: "var(--text-light)" }}>
                    {similar.track_count > 0
                      ? plural(similar.track_count, "track")
                      : similar.album_count > 0
                        ? plural(similar.album_count, "album")
                        : "followed"}
                  </span>
                </Ext>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {item.shared_credits.length > 0 && (
        <Section icon={<Users className="w-3.5 h-3.5" />} title="The people behind it">
          <ul className="space-y-4">
            {item.shared_credits.map((credit) => (
              <SharedCredit key={credit.person.id ?? credit.person.name} credit={credit} />
            ))}
          </ul>
        </Section>
      )}

      {item.recommendations.length > 0 && (
        <Section icon={<Sparkles className="w-3.5 h-3.5" />} title="You might also like">
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {item.recommendations.map((rec) => (
              <Recommendation key={rec.artist.id} rec={rec} from={artist.name} />
            ))}
          </ul>
        </Section>
      )}

      {stillLooking && syncing ? (
        <p className="mt-4 text-xs italic" style={{ color: "var(--text-light)" }}>
          Still looking up connections for this one…
        </p>
      ) : (
        empty &&
        !stillLooking && (
          <p className="mt-4 text-sm" style={{ color: "var(--text-light)" }}>
            Tidal has no similar artists or credits for this one yet.
          </p>
        )
      )}
    </article>
  );
}

function About({ about }: { about: NonNullable<PulseFeedItem["about"]> }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mt-4 text-sm" style={{ color: "var(--text-medium)" }}>
      {about.kind === "review" && about.album_title && (
        <span className="text-xs uppercase tracking-wider mr-2" style={{ color: "var(--text-light)" }}>
          On {about.album_title}
        </span>
      )}
      <span className={open ? "" : "line-clamp-2"}>{about.text}</span>
      {about.text.length > 180 && (
        <button className="ml-1 py-1 text-xs font-medium" style={{ color: "var(--green-primary)" }} onClick={() => setOpen(!open)}>
          {open ? "less" : "more"}
        </button>
      )}
    </div>
  );
}

/** "A", "A and B", or "A, B and 2 more". */
function albumList(albums: PulseAlbumRef[]): ReactNode {
  const extra = albums.length - 2;
  return (
    <>
      {albums.slice(0, 2).map((album, index) => (
        <span key={album.id}>
          {index > 0 && (extra > 0 ? ", " : " and ")}
          <Ext href={tidalUrl("album", album.id)} className="italic">
            {album.title}
          </Ext>
        </span>
      ))}
      {extra > 0 && ` and ${extra} more`}
    </>
  );
}

const SHARED_PREVIEW = 4;

function SharedCredit({ credit }: { credit: PulseSharedCredit }) {
  const [open, setOpen] = useState(false);
  const shown = open ? credit.also_on : credit.also_on.slice(0, SHARED_PREVIEW);
  const collapsed = credit.also_on.length - shown.length;
  const beyond = credit.also_on_total - credit.also_on.length;
  return (
    <li>
      <p className="text-sm" style={{ color: "var(--text-dark)" }}>
        <strong>{credit.person.name}</strong> {DID[credit.category]} {albumList(credit.on)}
        <span style={{ color: "var(--text-medium)" }}> — and is also behind these in your library:</span>
      </p>
      <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
        {shown.map((other) => (
          <li key={`${other.artist.id}-${other.album.id}`}>
            <Ext href={tidalUrl("album", other.album.id)} className="flex items-center gap-3">
              <Cover album={other.album} size={40} />
              <span className="min-w-0">
                <span className="block text-sm truncate" style={{ color: "var(--text-dark)" }}>
                  {other.artist.name}
                </span>
                <span className="block text-xs truncate" style={{ color: "var(--text-medium)" }}>
                  {other.album.title}
                </span>
                <span className="block text-[11px] truncate" style={{ color: "var(--text-light)" }}>
                  {other.roles.slice(0, 3).join(", ")}
                </span>
              </span>
            </Ext>
          </li>
        ))}
      </ul>
      {credit.also_on.length > SHARED_PREVIEW && (
        <button
          className="mt-1 py-1.5 text-xs font-medium"
          style={{ color: "var(--green-primary)" }}
          onClick={() => setOpen(!open)}
        >
          {open ? "Show fewer" : `Show ${collapsed} more`}
        </button>
      )}
      {beyond > 0 && collapsed === 0 && (
        <p className="mt-1 text-xs" style={{ color: "var(--text-light)" }}>
          +{plural(beyond, "more record")} in your library
        </p>
      )}
    </li>
  );
}

function Recommendation({ rec, from }: { rec: PulseRecommendation; from: string }) {
  const hidden = rec.also_similar_to_total - rec.also_similar_to.length;
  return (
    <li
      className="rounded-2xl p-3 flex gap-3"
      style={{ background: "var(--bg-cream)", border: "1px solid var(--border-light)" }}
    >
      <Avatar src={rec.artist.image} name={rec.artist.name} size={44} />
      <div className="min-w-0">
        <Ext href={tidalUrl("artist", rec.artist.id)} className="font-medium">
          <span style={{ color: "var(--text-dark)" }}>{rec.artist.name}</span>
        </Ext>
        <ul className="mt-1 space-y-1 text-xs" style={{ color: "var(--text-medium)" }}>
          {rec.similar && <li>Similar to {from}</li>}
          {rec.also_similar_to.length > 0 && (
            <li>
              {rec.similar ? "Also close to " : "Close to "}
              {listNames(rec.also_similar_to.map((a) => a.name), hidden)}, which you like
            </li>
          )}
          {rec.via_people.map((via) => (
            <li key={via.person.id ?? via.person.name}>
              <strong style={{ color: "var(--text-dark)" }}>{via.person.name}</strong>, the{" "}
              {ROLE_NOUN[via.category_here]} here, {DID[via.category_there]} {plural(via.tracks, "track")} of theirs
            </li>
          ))}
        </ul>
      </div>
    </li>
  );
}

// ---- key people ---------------------------------------------------------------------

function KeyPeople({ people }: { people: PulseKeyPerson[] }) {
  if (people.length === 0) return null;
  return (
    <aside
      className="rounded-3xl p-4 sm:p-5 xl:sticky xl:top-0"
      style={{ background: "var(--bg-warm)", border: "1px solid var(--border-light)" }}
    >
      <h3 className="font-display font-semibold" style={{ color: "var(--text-dark)" }}>
        Behind your library
      </h3>
      <p className="text-xs mb-4" style={{ color: "var(--text-light)" }}>
        People credited across the most artists you like.
      </p>
      <ul className="space-y-4">
        {people.map((entry) => (
          <li key={entry.person.id ?? entry.person.name}>
            <p className="text-sm font-medium" style={{ color: "var(--text-dark)" }}>
              {entry.person.name}
            </p>
            <p className="text-xs mb-1.5" style={{ color: "var(--text-medium)" }}>
              {ROLE_NOUN[entry.category]} · {plural(entry.artist_count, "artist")}, {plural(entry.album_count, "record")}
            </p>
            <div className="flex items-center">
              {entry.artists.slice(0, 6).map((artist, index) => (
                <a
                  key={artist.id}
                  href={tidalUrl("artist", artist.id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={artist.name}
                  style={{ marginLeft: index === 0 ? 0 : -6 }}
                >
                  <Avatar src={artist.image} name={artist.name} size={26} />
                </a>
              ))}
              <span className="ml-2 text-[11px] truncate" style={{ color: "var(--text-light)" }}>
                {listNames(entry.artists.slice(0, 2).map((a) => a.name), Math.max(0, entry.artist_count - 2))}
              </span>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-5 text-[11px]" style={{ color: "var(--text-light)" }}>
        Credits, bios and similar artists come from Tidal. <Link to="/settings" className="underline">Settings</Link>
      </p>
    </aside>
  );
}
