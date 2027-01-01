

const API_BASE = import.meta.env.VITE_API_URL || "http://127.0.0.1:5000";

const SESSION_TOKEN_KEY = "session_token";

export function getSessionToken(): string | null {
  return localStorage.getItem(SESSION_TOKEN_KEY);
}

export function setSessionToken(token: string) {
  localStorage.setItem(SESSION_TOKEN_KEY, token);
}

export function clearSessionToken() {
  localStorage.removeItem(SESSION_TOKEN_KEY);
}

/** A refused request. `message` is the server's `error` field, as before; routes that
 *  also send a sentence for people (`message`) have it in `detail`. */
export class ApiError extends Error {
  status: number;
  detail?: string;
  /** The whole error answer, for routes that send more than a code and a sentence. */
  body?: Record<string, unknown>;
  constructor(message: string, status: number, detail?: string, body?: Record<string, unknown>) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
    this.body = body;
  }
}

async function fetchApi<T>(endpoint: string, options?: RequestInit): Promise<T> {
  const token = getSessionToken();
  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options?.headers,
    },
  });

  if (response.status === 401) {
    // Session invalid/expired — drop it so the app can route back to login.
    clearSessionToken();
  }

  if (!response.ok) {
    const error = await response.json().catch(() => ({ error: "Request failed" }));
    throw new ApiError(
      error.error || `HTTP ${response.status}`,
      response.status,
      typeof error.message === "string" ? error.message : undefined,
      error
    );
  }

  return response.json();
}

// ==================== SESSION AUTH (refactored) ====================

export interface TidalUser {
  id: string;
  name: string;
}

/** Who is signed in. A provider is `null` when it is not connected (or, for Spotify,
 *  when its API is refusing the app). */
export interface AuthMePayload {
  spotify_user: SpotifyUser | null;
  tidal_user: TidalUser | null;
  app_user: AppUser;
}

/** Fetch the current authed user's profile + tier + usage (session via Bearer). */
export async function getAuthMe(): Promise<AuthMePayload> {
  return fetchApi("/auth/me", { method: "POST", body: JSON.stringify({}) });
}

/** Revoke the current session server-side and clear the local token. */
export async function logoutSession(): Promise<{ success: boolean }> {
  try {
    return await fetchApi("/auth/logout", { method: "POST", body: JSON.stringify({}) });
  } finally {
    clearSessionToken();
  }
}

// ==================== SPOTIFY USER ====================

export interface SpotifyUser {
  id: string;
  display_name: string;
  email?: string;
  image?: string;
  country?: string;
  product?: string;
  followers: number;
}

// ==================== DATABASE USER TRACKING ====================

export interface AppUser {
  id: string;
  email?: string;
  display_name?: string;
  avatar_url?: string;
  tier: string;
  is_active: boolean;
  created_at?: string;
  last_login_at?: string;
  usage?: {
    migrations_today: number;
    migrations_limit: number;
  };
}

// ==================== SPOTIFY PLAYLISTS ====================

export interface Playlist {
  id: string;
  name: string;
  tracks_total: number;
  image?: string;
  owner: string;
}

export interface Track {
  id: string;
  uri?: string;
  name: string;
  artist: string;
  artists: string[];
  album: string;
  duration_ms: number;
  image?: string;
  is_local?: boolean;
}

export async function fetchPlaylists(code: string): Promise<Playlist[]> {
  return fetchApi("/fetch_playlists", {
    method: "POST",
    body: JSON.stringify({ code }),
  });
}

// ==================== SPOTIFY PLAYLIST MANAGEMENT ====================

export interface PlaylistDetails {
  id: string;
  name: string;
  snapshot_id: string;
  image?: string;
  owner?: string;
  is_owner: boolean;
  tracks_total: number;
  tracks: Track[];
}

export async function fetchPlaylistDetails(code: string, playlistId: string): Promise<PlaylistDetails> {
  return fetchApi("/playlist/details", {
    method: "POST",
    body: JSON.stringify({ code, playlist_id: playlistId }),
  });
}

export interface CreatedPlaylist {
  id: string;
  name: string;
  snapshot_id?: string;
  image?: string;
  owner?: string;
  tracks_total: number;
}

export async function createSpotifyPlaylist(
  code: string,
  name: string,
  description = "",
  isPublic = false
): Promise<CreatedPlaylist> {
  return fetchApi("/playlist/create", {
    method: "POST",
    body: JSON.stringify({ code, name, description, public: isPublic }),
  });
}

export interface MutationResult {
  success: boolean;
  snapshot_id?: string;
}

export async function reorderPlaylistTracks(
  code: string,
  playlistId: string,
  rangeStart: number,
  insertBefore: number,
  rangeLength = 1,
  snapshotId?: string
): Promise<MutationResult> {
  return fetchApi("/playlist/reorder", {
    method: "POST",
    body: JSON.stringify({
      code,
      playlist_id: playlistId,
      range_start: rangeStart,
      insert_before: insertBefore,
      range_length: rangeLength,
      snapshot_id: snapshotId,
    }),
  });
}

export interface MoveTracksOptions {
  code: string;
  sourcePlaylistId: string;
  targetPlaylistId: string;
  trackUris: string[];
  sourceSnapshotId?: string;
  targetPosition?: number;
  copyOnly?: boolean;
}

export interface MoveTracksResult {
  success: boolean;
  added: number;
  removed: number;
  source_snapshot_id?: string;
  target_snapshot_id?: string;
}

export async function moveTracksBetweenPlaylists(opts: MoveTracksOptions): Promise<MoveTracksResult> {
  return fetchApi("/playlist/move_tracks", {
    method: "POST",
    body: JSON.stringify({
      code: opts.code,
      source_playlist_id: opts.sourcePlaylistId,
      target_playlist_id: opts.targetPlaylistId,
      track_uris: opts.trackUris,
      source_snapshot_id: opts.sourceSnapshotId,
      target_position: opts.targetPosition,
      copy_only: opts.copyOnly,
    }),
  });
}

export async function deleteSpotifyPlaylist(code: string, playlistId: string): Promise<{ success: boolean }> {
  return fetchApi("/playlist/delete", {
    method: "POST",
    body: JSON.stringify({ code, playlist_id: playlistId }),
  });
}

export interface PlaylistGenre {
  genre: string;
  count: number;
  sample_artists: string[];
}

export interface PlaylistGenresResponse {
  genres: PlaylistGenre[];
  total_artists: number;
}

export async function fetchPlaylistGenres(code: string, playlistId: string): Promise<PlaylistGenresResponse> {
  return fetchApi("/playlist/genres", {
    method: "POST",
    body: JSON.stringify({ code, playlist_id: playlistId }),
  });
}

// ==================== TIDAL ====================

export interface TidalLoginResponse {
  /** Opaque handle for this pending login; send it back on every poll. */
  login_id: string;
  verification_uri: string;
  user_code: string;
  expires_in: number;
  /** Seconds Tidal asks us to wait between polls. */
  interval: number;
}

export type TidalPollResult =
  | { authenticated: false; expired?: boolean; error?: string }
  | ({ authenticated: true; session_token: string } & AuthMePayload);

/** Start a Tidal device-link login: the user approves it on the returned Tidal page. */
export async function startTidalLogin(): Promise<TidalLoginResponse> {
  return fetchApi("/auth/tidal/start", { method: "POST", body: JSON.stringify({}) });
}

/** Ask once whether the link was approved. On approval the session token is stored. */
export async function pollTidalLogin(loginId: string): Promise<TidalPollResult> {
  const result = await fetchApi<TidalPollResult>("/auth/tidal/poll", {
    method: "POST",
    body: JSON.stringify({ login_id: loginId }),
  });
  if (result.authenticated && result.session_token) setSessionToken(result.session_token);
  return result;
}

export async function disconnectTidal(): Promise<{ success: boolean } & AuthMePayload> {
  return fetchApi("/auth/tidal/disconnect", { method: "POST", body: JSON.stringify({}) });
}

// ==================== PULSE ====================

export interface PulseArtistRef {
  id: string;
  name: string;
  image?: string | null;
}

export interface PulseAlbumRef {
  id: string;
  title: string;
  cover?: string | null;
}

export interface PulsePersonRef {
  id: string | null;
  name: string;
}

/** What a person did on a record, bucketed. */
export type PulseRoleCategory = "production" | "engineering" | "writing" | "performance" | "mastering";

export interface PulseLikedItem {
  type: "track" | "album";
  id: string;
  title: string;
  album_id?: string | null;
  album_title?: string | null;
  cover?: string | null;
  liked_at: string;
}

export interface PulseSimilarInLibrary extends PulseArtistRef {
  track_count: number;
  album_count: number;
  /** Tidal lists each as similar to the other. */
  mutual: boolean;
}

export interface PulseSharedCredit {
  person: PulsePersonRef;
  roles: string[];
  category: PulseRoleCategory;
  /** This artist's records the person worked on. */
  on: PulseAlbumRef[];
  /** Other records in the library the same person worked on. */
  also_on: { artist: PulseArtistRef; album: PulseAlbumRef; roles: string[]; category: PulseRoleCategory }[];
  also_on_total: number;
}

export interface PulseRecommendation {
  artist: PulseArtistRef;
  /** Tidal lists them as similar to the card's artist. */
  similar: boolean;
  /** Artists already in the library that they are also similar to. */
  also_similar_to: { id: string; name: string }[];
  also_similar_to_total: number;
  via_people: {
    person: PulsePersonRef;
    roles_here: string[];
    category_here: PulseRoleCategory;
    roles_there: string[];
    category_there: PulseRoleCategory;
    tracks: number;
    albums: PulseAlbumRef[];
  }[];
}

export interface PulseFeedItem {
  artist: PulseArtistRef;
  /** First liked inside the selected window. */
  is_new: boolean;
  first_like_at: string | null;
  last_like_at: string | null;
  library_track_count: number;
  liked: PulseLikedItem[];
  liked_total: number;
  about: { kind: "bio" | "review"; text: string; album_title?: string | null } | null;
  similar_in_library: PulseSimilarInLibrary[];
  shared_credits: PulseSharedCredit[];
  recommendations: PulseRecommendation[];
  /** Which connections have not been looked up yet (a sync fills them in). */
  pending: { similar: boolean; credits: boolean; people: boolean };
}

export interface PulseKeyPerson {
  person: PulsePersonRef;
  category: PulseRoleCategory;
  roles: string[];
  artist_count: number;
  album_count: number;
  artists: PulseArtistRef[];
  albums: PulseAlbumRef[];
}

export interface PulseFeed {
  window_days: number;
  items: PulseFeedItem[];
  summary: { artists_in_window: number; new_artists: number; likes_in_window: number };
  key_people: PulseKeyPerson[];
}

export interface PulseStatus {
  library: { built_at: string | null; truncated: boolean; tracks: number; albums: number; artists: number };
  sync: {
    status: "idle" | "running" | "done" | "error" | "interrupted";
    phase: "library" | "focus" | "people" | "catalog" | null;
    done: number;
    total: number;
    error: string | null;
  };
}

export const PULSE_WINDOWS = [30, 60, 90, 180, 365] as const;

export type PulseWindow = (typeof PULSE_WINDOWS)[number];

export async function fetchPulseStatus(): Promise<PulseStatus> {
  return fetchApi("/pulse/status", { method: "POST", body: JSON.stringify({}) });
}

/** Refresh the library from Tidal and look up missing connections, in the background. */
export async function startPulseSync(force = false): Promise<PulseStatus & { started: boolean }> {
  return fetchApi("/pulse/sync", { method: "POST", body: JSON.stringify({ force }) });
}

/** The feed, or `null` when the library has never been synced. */
export async function fetchPulseFeed(windowDays: PulseWindow): Promise<PulseFeed | null> {
  try {
    return await fetchApi<PulseFeed>("/pulse/feed", {
      method: "POST",
      body: JSON.stringify({ window_days: windowDays }),
    });
  } catch (error) {
    if (error instanceof Error && error.message === "no_library") return null;
    throw error;
  }
}

// ==================== PLAYLIST MANAGER (TIDAL) ====================

export interface ManagerPlaylist {
  id: string;
  name: string;
  description: string;
  image: string | null;
  tracks_total: number;
  editable: boolean;
  updated_at: number | null;
  version: string | null;
}

export interface ManagerTrack {
  /** Identifies this entry of the playlist; the same song twice has two uids. */
  uid: string;
  id: string;
  kind: "track" | "video";
  name: string;
  artist: string;
  album: string;
  duration_ms: number;
  image: string | null;
  explicit: boolean;
  available: boolean;
}

export interface ManagerPlaylistDetails extends ManagerPlaylist {
  tracks: ManagerTrack[];
  /** True when the playlist is longer than the Manager loads. */
  truncated: boolean;
}

/** A song named by where it sits and what it is. The server checks both before changing
 *  anything, and refuses with `playlist_changed` (409) if the playlist moved on. */
export interface ManagerItemRef {
  index: number;
  id: string;
}

export interface ManagerTransferResult {
  added: string[];
  already_in_target: string[];
  failed: string[];
  position: number;
  target: ManagerPlaylist;
  source: ManagerPlaylist | null;
  removed_indices: number[];
  remove_failed: boolean;
}

function managerPost<T>(path: string, body: object = {}): Promise<T> {
  return fetchApi(`/manager/${path}`, { method: "POST", body: JSON.stringify(body) });
}

export const managerApi = {
  playlists: () => managerPost<{ playlists: ManagerPlaylist[] }>("playlists").then((r) => r.playlists),
  playlist: (playlistId: string) => managerPost<ManagerPlaylistDetails>("playlist", { playlist_id: playlistId }),
  /** Puts the items, in their current order, before the item now at `toIndex`. */
  reorder: (playlistId: string, items: ManagerItemRef[], toIndex: number) =>
    managerPost<{ playlist: ManagerPlaylist; moved: number; position: number }>("reorder", {
      playlist_id: playlistId,
      items,
      to_index: toIndex,
    }),
  transfer: (opts: { sourceId: string; targetId: string; items: ManagerItemRef[]; copy: boolean; toIndex?: number }) =>
    managerPost<ManagerTransferResult>("transfer", {
      source_id: opts.sourceId,
      target_id: opts.targetId,
      items: opts.items,
      copy: opts.copy,
      ...(opts.toIndex === undefined ? {} : { to_index: opts.toIndex }),
    }),
  remove: (playlistId: string, items: ManagerItemRef[]) =>
    managerPost<{ playlist: ManagerPlaylist; removed: number }>("remove", { playlist_id: playlistId, items }),
  create: (name: string) => managerPost<ManagerPlaylist>("create", { name }),
  delete: (playlistId: string) => managerPost<{ deleted: string; name: string }>("delete", { playlist_id: playlistId }),
};

// ==================== RECORD SHELF (physical collection) ====================

export type ShelfMedium = "vinyl" | "cd" | "cassette" | "other";

/** A record on the user's shelf. */
export interface ShelfRecord {
  id: string;
  source: "musicbrainz" | "manual";
  source_id: string | null;
  barcode: string | null;
  title: string;
  artist: string;
  year: number | null;
  label: string | null;
  catalog_number: string | null;
  /** As printed in the record database, e.g. `12" Vinyl`. */
  format: string | null;
  medium: ShelfMedium | null;
  country: string | null;
  /** This pressing's cover, then any pressing's. Either may not exist (404). */
  cover: string | null;
  cover_alt: string | null;
  notes: string | null;
  added_at: string | null;
}

/** One pressing found in the record database. */
export interface ShelfMatch {
  source: "musicbrainz";
  source_id: string;
  release_group_id: string | null;
  title: string;
  artist: string;
  year: number | null;
  country: string | null;
  label: string | null;
  catalog_number: string | null;
  format: string | null;
  medium: ShelfMedium | "digital" | null;
  barcode: string | null;
  track_count: number | null;
  note: string | null;
  cover: string | null;
  cover_alt: string | null;
}

/** What the user can type or change. */
export interface ShelfFields {
  title: string;
  artist: string;
  year: number | null;
  medium: ShelfMedium | null;
  label: string | null;
  catalog_number: string | null;
  notes: string | null;
}

export interface ShelfMatches {
  matches: ShelfMatch[];
  /** `source_id`s of the matches already on the shelf. */
  owned: string[];
}

function shelfPost<T>(path: string, body: object = {}): Promise<T> {
  return fetchApi(`/shelf/${path}`, { method: "POST", body: JSON.stringify(body) });
}

export const shelfApi = {
  records: () => shelfPost<{ records: ShelfRecord[]; limit: number }>("records"),
  /** Refuses a mistyped barcode (`bad_barcode`, 400); 503 `catalog_unavailable` when the
   *  record database is busy. No match is an empty list, not an error. */
  lookup: (barcode: string) => shelfPost<ShelfMatches & { barcode: string }>("lookup", { barcode }),
  search: (artist: string, title: string) => shelfPost<ShelfMatches>("search", { artist, title }),
  /** 409 `duplicate` (with `existing`) unless `allowDuplicate`. */
  add: (record: ShelfMatch | (ShelfFields & { barcode?: string | null }), allowDuplicate = false) =>
    shelfPost<ShelfRecord>("add", { record, allow_duplicate: allowDuplicate }),
  update: (id: string, fields: Partial<ShelfFields>) => shelfPost<ShelfRecord>("update", { id, fields }),
  remove: (id: string) => shelfPost<{ removed: string; title: string }>("remove", { id }),
};
