import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { Activity, LayoutDashboard, ArrowRightLeft, Heart, Settings, LogOut, Disc3, LayoutGrid, Library, ScanSearch, Menu, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import ThemeToggle from "./ThemeToggle";

// `spotify: true` marks sections that read the Spotify account; they are hidden while
// Spotify is not connected instead of bouncing the user back to the start page.
// `tidal: true` marks sections that work on Tidal (and fall back to Spotify without it).
const navItems = [
  { to: "/pulse", icon: Activity, label: "Pulse" },
  { to: "/dashboard", icon: LayoutDashboard, label: "Dashboard", spotify: true },
  { to: "/migrate", icon: ArrowRightLeft, label: "Migrate", spotify: true },
  { to: "/playlist-manager", icon: LayoutGrid, label: "Playlist Manager", tidal: true },
  { to: "/shelf", icon: Library, label: "Shelf" },
  { to: "/archaeologist", icon: ScanSearch, label: "Archaeologist", spotify: true },
  { to: "/liked-songs", icon: Heart, label: "Liked Songs", spotify: true },
  { to: "/settings", icon: Settings, label: "Settings" },
];

export default function Layout() {
  const { spotifyUser, tidalUser, appUser, logout, isAuthenticated, isSpotifyConnected, isTidalConnected } = useAuth();
  const visibleNav = navItems.filter((item) => {
    if (item.tidal) return isTidalConnected || isSpotifyConnected;
    return !item.spotify || isSpotifyConnected;
  });
  const displayName = spotifyUser?.display_name || tidalUser?.name || appUser?.display_name || "You";
  const accountLine = [isSpotifyConnected && "Spotify", tidalUser && "Tidal"].filter(Boolean).join(" · ") || "No service connected";

  // On phones the sidebar is a drawer that slides in over the page; from `md` up it is
  // always visible and this state does nothing.
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  const closeMenu = () => {
    setMenuOpen(false);
    menuButtonRef.current?.focus();
  };

  useEffect(() => {
    if (!menuOpen) return;
    closeButtonRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [menuOpen]);

  return (
    <div className="app-shell flex flex-col md:flex-row" style={{ background: 'var(--bg-cream)' }}>
      {/* Top bar (phones only) */}
      <header
        className="md:hidden flex items-center gap-2 h-14 px-2 flex-shrink-0"
        style={{ background: 'var(--bg-warm)', borderBottom: '1px solid var(--border-light)' }}
      >
        <button
          ref={menuButtonRef}
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-label="Open menu"
          aria-expanded={menuOpen}
          aria-controls="app-sidebar"
          className="w-11 h-11 rounded-xl flex items-center justify-center"
          style={{ color: 'var(--text-dark)' }}
        >
          <Menu className="w-5 h-5" />
        </button>
        <div
          className="w-8 h-8 rounded-xl flex items-center justify-center flex-shrink-0"
          style={{ background: 'var(--green-primary)' }}
        >
          <Disc3 className="w-4 h-4 text-white" />
        </div>
        <span className="font-display font-semibold truncate" style={{ color: 'var(--text-dark)' }}>
          Audiora
        </span>
      </header>

      {/* Dimmed backdrop behind the open drawer */}
      {menuOpen && (
        <div
          className="md:hidden fixed inset-0 z-30"
          style={{ background: 'rgba(0, 0, 0, 0.45)' }}
          onClick={closeMenu}
          aria-hidden="true"
        />
      )}

      {/* Sidebar: a drawer on phones, a fixed column from `md` up */}
      <aside
        id="app-sidebar"
        className={`flex flex-col flex-shrink-0 fixed inset-y-0 left-0 z-40 w-72 max-w-[85vw] overflow-y-auto duration-200 md:static md:z-auto md:w-64 md:max-w-none md:translate-x-0 md:visible ${
          // Closed, it is also hidden from the keyboard and screen readers. Hiding waits for
          // the slide-out to finish; showing must not wait, or the close button cannot take focus.
          menuOpen
            ? "translate-x-0 visible transition-[translate] shadow-2xl md:shadow-none"
            : "-translate-x-full invisible transition-[translate,visibility]"
        }`}
        style={{
          background: 'var(--bg-warm)',
          borderRight: '1px solid var(--border-light)'
        }}
      >
        {/* Logo & Theme Toggle */}
        <div
          className="p-4"
          style={{ borderBottom: '1px solid var(--border-light)' }}
        >
          {/* Theme Toggle */}
          <div className="mb-4 flex items-center justify-between">
            <ThemeToggle />
            <button
              ref={closeButtonRef}
              type="button"
              onClick={closeMenu}
              aria-label="Close menu"
              className="md:hidden w-11 h-11 -mr-2 rounded-xl flex items-center justify-center"
              style={{ color: 'var(--text-medium)' }}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Logo */}
          <div className="flex items-center gap-3">
            <div
              className="w-10 h-10 rounded-2xl flex items-center justify-center"
              style={{ background: 'var(--green-primary)' }}
            >
              <Disc3 className="w-5 h-5 text-white" />
            </div>
            <div>
              <p className="font-display font-semibold text-lg" style={{ color: 'var(--text-dark)' }}>
                Audiora
              </p>
              <p className="text-xs" style={{ color: 'var(--text-medium)' }}>
                Move your music
              </p>
            </div>
          </div>
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-4">
          <ul className="space-y-2">
            {visibleNav.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  onClick={() => setMenuOpen(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-4 py-3 rounded-xl transition-all font-medium ${
                      isActive ? "nav-active" : "nav-inactive"
                    }`
                  }
                  style={({ isActive }) => ({
                    background: isActive ? 'var(--green-pale)' : 'transparent',
                    color: isActive ? 'var(--green-primary)' : 'var(--text-medium)',
                  })}
                >
                  <item.icon className="w-5 h-5" />
                  <span>{item.label}</span>
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>

        {/* User section */}
        {isAuthenticated && (
          <div
            className="p-4"
            style={{ borderTop: '1px solid var(--border-light)' }}
          >
            <div className="flex items-center gap-3 mb-3">
              {spotifyUser?.image ? (
                <img
                  src={spotifyUser.image}
                  alt={displayName}
                  className="w-10 h-10 rounded-full"
                />
              ) : (
                <div
                  className="w-10 h-10 rounded-full flex items-center justify-center"
                  style={{ background: 'var(--green-pale)' }}
                >
                  <span className="font-medium" style={{ color: 'var(--green-primary)' }}>
                    {displayName.charAt(0).toUpperCase()}
                  </span>
                </div>
              )}
              <div className="flex-1 min-w-0">
                <p className="font-medium truncate" style={{ color: 'var(--text-dark)' }}>
                  {displayName}
                </p>
                <p className="text-xs" style={{ color: 'var(--text-medium)' }}>
                  {accountLine}
                </p>
              </div>
            </div>
            <button
              onClick={logout}
              className="flex items-center gap-2 w-full px-4 py-2 rounded-xl transition-colors"
              style={{ color: 'var(--coral)' }}
              onMouseOver={(e) => {
                e.currentTarget.style.background = 'var(--peach)';
              }}
              onMouseOut={(e) => {
                e.currentTarget.style.background = 'transparent';
              }}
            >
              <LogOut className="w-4 h-4" />
              <span className="text-sm font-medium">Logout</span>
            </button>
          </div>
        )}
      </aside>

      {/* Main content */}
      <main className="flex-1 min-w-0 min-h-0 overflow-auto">
        <Outlet />
      </main>
    </div>
  );
}
