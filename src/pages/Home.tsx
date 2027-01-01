import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { Activity, AudioLines, Disc3, LayoutGrid, Library, Sparkles, Users, type LucideIcon } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import ThemeToggle from "../components/ThemeToggle";
import TidalConnect from "../components/TidalConnect";

const SURFACE = { background: "var(--bg-warm)", border: "1px solid var(--border-light)" };
const INSET = { background: "var(--bg-cream)", border: "1px solid var(--border-light)" };
const MUTED = { color: "var(--text-medium)" };
// The text colour made for the accent, so the button stays readable in both themes.
const CONNECT_BUTTON = { color: "var(--on-accent)" };

export default function Home() {
  const { isAuthenticated, homePath } = useAuth();

  // `replace`, so Back from the app leaves the site instead of bouncing here again.
  if (isAuthenticated) return <Navigate to={homePath} replace />;

  return (
    <div className="min-h-screen" style={{ background: "var(--bg-cream)", color: "var(--text-dark)" }}>
      <header className="px-5 sm:px-8 py-5">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-2xl flex items-center justify-center"
              style={{ background: "var(--green-primary)" }}
            >
              <Disc3 className="w-5 h-5 text-white" aria-hidden="true" />
            </div>
            <span className="font-display font-semibold text-lg">Audiora</span>
          </div>
          <ThemeToggle />
        </div>
      </header>

      <main>
        <section className="px-5 sm:px-8 pt-10 pb-16 sm:pt-20 sm:pb-24 text-center">
          <div className="max-w-2xl mx-auto">
            <h1 className="heading-xl text-balance mb-5">
              Get closer to{" "}
              <span className="italic" style={{ color: "var(--green-primary)" }}>
                the music you love
              </span>
            </h1>
            <p className="text-lg text-balance mb-8" style={MUTED}>
              Audiora connects to your Tidal account. See what your latest likes lead to, sort your playlists side
              by side, and keep a shelf of the records you own.
            </p>
            <div className="flex flex-col items-center gap-3">
              <TidalConnect buttonStyle={CONNECT_BUTTON} />
              <p className="text-sm text-balance" style={MUTED}>
                You approve access on Tidal's own page. Audiora never sees your password.
              </p>
            </div>
          </div>
        </section>

        <section aria-labelledby="tools-title" className="px-5 sm:px-8 pb-16 sm:pb-24">
          <h2 id="tools-title" className="sr-only">
            What you can do with Audiora
          </h2>
          <div className="max-w-5xl mx-auto space-y-16 sm:space-y-24">
            <Tool
              icon={Activity}
              name="Pulse"
              title="See what your latest likes connect to"
              text="Like something on Tidal and Pulse shows the artists it sounds like in your library, the people who made it, and where to go next. Every suggestion says why."
              caption="An example Pulse card"
            >
              <PulseExample />
            </Tool>
            <Tool
              icon={LayoutGrid}
              name="Playlist Manager"
              title="Sort your playlists side by side"
              text="Open up to eight playlists at once and drag tracks between them. Vault mode keeps a long playlist intact while you build smaller ones from it."
              caption="A long playlist next to one built from it"
              flip
            >
              <ManagerExample />
            </Tool>
            <Tool
              icon={Library}
              name="Shelf"
              title="Keep the records you own"
              text="Scan the barcode on a sleeve with your phone, search by name, or add a record by hand. Vinyl, CDs and cassettes all fit."
              caption="Three records on a shelf"
            >
              <ShelfExample />
            </Tool>
          </div>
        </section>

        <section aria-labelledby="start-title" className="px-5 sm:px-8 pb-16 sm:pb-24">
          <div className="max-w-3xl mx-auto rounded-3xl px-6 py-10 sm:py-14 text-center" style={SURFACE}>
            <h2 id="start-title" className="heading-lg text-balance mb-2">
              Start with your Tidal account
            </h2>
            <p className="text-balance mb-6" style={MUTED}>
              You can disconnect it in Settings at any time.
            </p>
            <TidalConnect buttonStyle={CONNECT_BUTTON} />
          </div>
        </section>
      </main>

      <footer className="px-5 sm:px-8 py-8" style={{ borderTop: "1px solid var(--border-light)" }}>
        <div className="max-w-5xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Disc3 className="w-5 h-5" style={{ color: "var(--green-primary)" }} aria-hidden="true" />
            <span className="font-display font-medium">Audiora</span>
          </div>
          <p className="text-sm text-center" style={MUTED}>
            An independent project, not affiliated with Tidal.
          </p>
        </div>
      </footer>
    </div>
  );
}

// ---- one tool: what it is, next to an example of it -----------------------------------

interface ToolProps {
  icon: LucideIcon;
  name: string;
  title: string;
  text: string;
  /** Says what the example shows. */
  caption: string;
  /** Puts the example on the left on wide screens. */
  flip?: boolean;
  children: ReactNode;
}

function Tool({ icon: Icon, name, title, text, caption, flip, children }: ToolProps) {
  return (
    <article className="grid items-center gap-8 lg:grid-cols-2 lg:gap-14">
      <div className={flip ? "lg:order-last" : undefined}>
        <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider mb-3" style={MUTED}>
          <Icon className="w-4 h-4" style={{ color: "var(--green-primary)" }} aria-hidden="true" />
          {name}
        </p>
        <h3 className="heading-lg text-balance mb-3">{title}</h3>
        <p className="text-lg" style={MUTED}>
          {text}
        </p>
      </div>
      <figure className="m-0 min-w-0">
        {children}
        <figcaption className="mt-3 text-xs text-center" style={MUTED}>
          {caption}
        </figcaption>
      </figure>
    </article>
  );
}

// ---- the examples: what each tool looks like, with sample records ----------------------

function Initials({ name, size }: { name: string; size: number }) {
  const letters = name
    .replace(/^The /, "")
    .split(" ")
    .map((word) => word[0])
    .slice(0, 2)
    .join("");
  return (
    <span
      aria-hidden="true"
      className="rounded-full flex items-center justify-center font-semibold shrink-0"
      style={{ width: size, height: size, fontSize: size * 0.36, background: "var(--green-pale)", color: "var(--green-primary)" }}
    >
      {letters}
    </span>
  );
}

/** Stands in for a cover. */
function Sleeve({ size }: { size?: number }) {
  return (
    <span
      aria-hidden="true"
      className={`flex items-center justify-center shrink-0 ${size ? "rounded-lg" : "rounded-xl aspect-square w-full"}`}
      style={{ ...(size ? { width: size, height: size } : {}), background: "var(--green-pale)", color: "var(--green-primary)" }}
    >
      <Disc3 style={{ width: size ? size * 0.5 : "38%", height: size ? size * 0.5 : "38%" }} />
    </span>
  );
}

function ExampleSection({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <div className="pt-4 mt-4" style={{ borderTop: "1px solid var(--border-light)" }}>
      <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider mb-3" style={MUTED}>
        <Icon className="w-3.5 h-3.5" aria-hidden="true" />
        {title}
      </p>
      {children}
    </div>
  );
}

function PulseExample() {
  return (
    <div className="rounded-3xl p-4 sm:p-5 text-left" style={SURFACE}>
      <div className="flex items-start gap-3">
        <Initials name="The Stooges" size={56} />
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <p className="font-display text-xl font-semibold">The Stooges</p>
            <span className="tag tag-coral">New to you</span>
          </div>
          <p className="text-sm" style={MUTED}>
            Liked 2 days ago
          </p>
        </div>
      </div>

      <ExampleSection icon={AudioLines} title="Sounds like what you already love">
        <ul className="flex flex-wrap gap-2">
          {[
            { name: "MC5", count: "14 tracks" },
            { name: "The Velvet Underground", count: "9 tracks" },
          ].map((artist) => (
            <li key={artist.name} className="flex items-center gap-2 pl-1 pr-3 py-1 rounded-full text-sm" style={INSET}>
              <Initials name={artist.name} size={28} />
              <span>{artist.name}</span>
              <span className="text-xs" style={MUTED}>
                {artist.count}
              </span>
            </li>
          ))}
        </ul>
      </ExampleSection>

      <ExampleSection icon={Users} title="The people behind it">
        <p className="text-sm">
          <strong>John Cale</strong> produced The Stooges
          <span style={MUTED}> — and is also behind these in your library:</span>
        </p>
        <ul className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {[
            { artist: "Patti Smith", album: "Horses" },
            { artist: "The Modern Lovers", album: "The Modern Lovers" },
          ].map((record) => (
            <li key={record.album} className="flex items-center gap-3 min-w-0">
              <Sleeve size={40} />
              <span className="min-w-0">
                <span className="block text-sm truncate">{record.artist}</span>
                <span className="block text-xs truncate" style={MUTED}>
                  {record.album}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </ExampleSection>

      <ExampleSection icon={Sparkles} title="You might also like">
        <div className="rounded-2xl p-3 flex gap-3" style={INSET}>
          <Initials name="Radio Birdman" size={44} />
          <div className="min-w-0">
            <p className="font-medium">Radio Birdman</p>
            <ul className="mt-1 space-y-1 text-xs" style={MUTED}>
              <li>Similar to The Stooges</li>
              <li>Also close to MC5, which you like</li>
            </ul>
          </div>
        </div>
      </ExampleSection>
    </div>
  );
}

const VAULT_TRACKS = [
  { title: "Kick Out the Jams", artist: "MC5" },
  { title: "Down on the Street", artist: "The Stooges" },
  { title: "Aloha Steve and Danno", artist: "Radio Birdman" },
  { title: "(I'm) Stranded", artist: "The Saints" },
];

function ExampleBoard({ name, count, vault, tracks }: { name: string; count: string; vault?: boolean; tracks: typeof VAULT_TRACKS }) {
  return (
    <div className="rounded-2xl p-3 min-w-0" style={INSET}>
      <p className="text-sm font-semibold truncate">{name}</p>
      <p className="flex items-center gap-2 text-xs mb-2" style={MUTED}>
        {count}
        {vault && <span className="mgr-tag">Vault</span>}
      </p>
      <ul>
        {tracks.map((track) => (
          <li key={track.title} className="flex items-center gap-2 py-1.5 min-w-0">
            <Sleeve size={28} />
            <span className="min-w-0">
              <span className="block text-sm truncate">{track.title}</span>
              <span className="block text-xs truncate" style={MUTED}>
                {track.artist}
              </span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ManagerExample() {
  return (
    <div className="rounded-3xl p-3 sm:p-4 text-left grid grid-cols-2 items-start gap-3" style={SURFACE}>
      <ExampleBoard name="Everything" count="275 tracks" vault tracks={VAULT_TRACKS} />
      <ExampleBoard name="Proto-punk" count="2 tracks" tracks={VAULT_TRACKS.slice(0, 2)} />
    </div>
  );
}

function ShelfExample() {
  return (
    <ul className="rounded-3xl p-4 sm:p-5 text-left grid grid-cols-3 gap-3 sm:gap-4" style={SURFACE}>
      {[
        { title: "Fun House", artist: "The Stooges", line: '1970 · 12" Vinyl' },
        { title: "Horses", artist: "Patti Smith", line: '1975 · 12" Vinyl' },
        { title: "Divididos por la felicidad", artist: "Sumo", line: "2003 · CD" },
      ].map((record) => (
        <li key={record.title} className="min-w-0">
          <Sleeve />
          <p className="mt-2 text-sm font-medium truncate">{record.title}</p>
          <p className="text-xs truncate" style={MUTED}>
            {record.artist}
          </p>
          <p className="text-xs truncate" style={MUTED}>
            {record.line}
          </p>
        </li>
      ))}
    </ul>
  );
}
