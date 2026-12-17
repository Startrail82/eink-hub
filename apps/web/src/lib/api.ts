import { currentLang } from '../i18n';

export type FitMode = 'cover' | 'contain' | 'blur';
export type OrderMode = 'random' | 'sequential' | 'newest';
export type CollectionType = 'manual' | 'immich_album' | 'immich_person' | 'immich_favorites' | 'immich_smart' | 'immich_memories' | 'ai' | 'apod' | 'commons' | 'unsplash' | 'gphotos' | 'weather';

export type Schedule =
  | { kind: 'interval'; hours: 1 | 3 | 6 | 12 }
  | { kind: 'days'; days: 1 | 2 | 3; at: string }
  | { kind: 'weeks'; weeks: 1 | 2; weekday: number; at: string }
  | { kind: 'monthly'; day: number; at: string }
  | { kind: 'cron'; expr: string };

export interface Crop {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type LocationMode = 'off' | 'city' | 'city_country';

/** The weather part of the photo label (apps/server/src/db/schema.ts). */
export interface WeatherLabel {
  /** A symbol for the sky at that moment, before the temperatures. */
  icon?: boolean;
  highLow: boolean;
  rain: boolean;
  /** Hours ahead, 0 to 47. */
  hours: number;
}

/** The weather part of the label as a Canvas would get it now (/api/weather/label). */
export interface WeatherLabelPreview {
  place: Place | null;
  text: string | null;
  error: string | null;
  detail?: string;
}

/** A place with coordinates (apps/server/src/lib/location.ts). */
export interface Place {
  name: string;
  /** First-level region ("Basque Country"), '' when unknown. */
  region: string;
  /** English name, '' when unknown. */
  country: string;
  countryCode: string;
  latitude: number;
  longitude: number;
}

export interface Assignment {
  id: number;
  frameId: number;
  collectionId: number;
  /** A name of its own; null = called after its collection (see `planName`). */
  name: string | null;
  orderMode: OrderMode;
  schedule: Schedule;
  nextChange: number | null;
  activeFrom: string | null;
  activeTo: string | null;
  fit: FitMode;
  bg: string;
  showDate: boolean;
  showLocation: LocationMode;
  hideHomeCountry: boolean;
  /** The weather in the label, or null for none. */
  showWeather: WeatherLabel | null;
  /** The picture's title and description (when its source gave them), as a plate. */
  showText: boolean;
  /** Only pick pictures that suit the way the Canvas hangs. */
  matchOrientation: boolean;
  enabled: boolean;
  /** Paused (`enabled` false) until this time, when it resumes by itself; null = until resumed by hand. */
  pausedUntil: number | null;
  /** Paused by pausing its Canvas: resuming the Canvas resumes it. */
  pausedWithCanvas: boolean;
  lastChange: number | null;
}

/** Another schedule of the Canvas changes less than 12 hours from this one (allowed, but worth a warning). */
export interface CloseWarning {
  kind: 'close';
  minutes: number;
  at: number;
  otherAt: number;
  otherAssignmentId: number;
  otherCollectionId: number;
}
export interface SavedAssignment {
  assignment: Assignment;
  warnings: CloseWarning[];
}
export interface OverviewItem {
  at: number;
  assignmentId: number;
  collectionId: number;
  /** What the schedule is called: its own name, or its collection's. */
  collection: string;
  /** Already due: it happens as soon as the Canvas responds or wakes. */
  pending?: boolean;
}
export interface OverviewDay {
  /** Local date, YYYY-MM-DD. */
  date: string;
  items: OverviewItem[];
}

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
export interface LogEntry {
  t: number;
  level: LogLevel;
  msg: string;
  frame?: number;
  data?: Record<string, unknown>;
}

export type ServiceName = 'immich' | 'canvas' | 'switchbot' | 'ai' | 'weather' | 'apod' | 'commons' | 'unsplash' | 'gphotos' | 'notifications';
export type ServiceAction =
  | 'collection_sync'
  | 'ai_generation'
  | 'ai_test'
  | 'weather_test'
  | 'weather_check'
  | 'weather_preview'
  | 'photo_label'
  | 'schedule'
  | 'pull'
  | 'status'
  | 'immich_test'
  | 'unsplash_test'
  | 'battery_alert'
  | 'alert_test'
  | 'request';

/** A failure of an outside service, repeats grouped (apps/server/src/lib/servicelog.ts). */
export interface ServiceErrorEntry {
  id: number;
  service: ServiceName;
  action: ServiceAction;
  /** For a request from the app: its method and route. */
  context: string | null;
  frameId: number | null;
  frameName: string | null;
  collectionId: number | null;
  collectionName: string | null;
  message: string;
  detail: string | null;
  count: number;
  firstAt: number;
  lastAt: number;
}

export type FrameKind = 'bloomin8' | 'switchbot' | 'openframe' | 'trmnl' | 'virtual';
export type Palette = 'bw' | 'gray4' | 'spectra6' | 'acep7';
export interface ImageFormat {
  type: 'jpeg' | 'png' | 'bmp';
  palette?: Palette;
}

/** What a kind of frame can do (server: device/drivers/types.ts). */
export interface Capabilities {
  push: boolean;
  pull: boolean;
  deviceNext: boolean;
  sleep: boolean;
  reboot: boolean;
  identify: boolean;
  galleries: boolean;
  deviceSettings: boolean;
  pullToggle: boolean;
  bleWake: boolean;
}

export interface Frame {
  id: number;
  kind: FrameKind;
  /** Per-kind settings; secrets (SwitchBot token/secret) are never sent. */
  config: { deviceId?: string; format?: ImageFormat; notifyUrl?: string; maxPollMinutes?: number; sizeMode?: 'auto' | 'manual'; pairUntil?: number; pairedAt?: number; pairedAgent?: string; imageToken?: string; pill?: { bg?: string }; location?: Place };
  capabilities: Capabilities;
  /** How a sleeping frame gets a new picture: ble, cloud, scheduled-pull or notify. */
  wakeModel: 'ble' | 'cloud' | 'scheduled-pull' | 'notify';
  /** Token DIY / TRMNL frames authenticate with. */
  upstreamToken: string;
  name: string;
  host: string;
  deviceId: string | null;
  model: string | null;
  firmware: string | null;
  width: number;
  height: number;
  orientation: 'portrait' | 'landscape';
  rotate: number;
  battery: number | null;
  /** When the battery crossed the alert threshold (ms); null while it is fine. */
  batteryLowSince: number | null;
  online: boolean;
  lastSeen: number | null;
  lastInfo: Record<string, unknown> | null;
  mode: 'push' | 'pull';
  pullSchedule: Schedule;
  pendingImageId: number | null;
  /** False while the welcome picture waits to be delivered (first contact, or after "Clear"). */
  welcomeShown: boolean;
  currentImageId: number | null;
  currentRender: string | null;
  nextWake: number | null;
  /** The schedule that changes next (kept for older code); all of them are in `assignments`. */
  assignment: Assignment | null;
  assignments: Assignment[];
  /** Bluetooth address used to wake it ("AA:BB:CC:DD:EE:FF"). */
  bleMac: string | null;
  /** Wake over the hub's Bluetooth before sending when asleep. */
  bleAutoWake: boolean;
  /** Screen diagonal in inches (null if unknown). */
  diagonal: number | null;
  /** part: from the panel part number, detected and fixed; set: chosen by the user; guess: from the model name or resolution. */
  diagonalSource: 'part' | 'set' | 'guess' | null;
  /** The device told the hub its resolution: it can't be changed by hand or by the size. */
  resolutionReported: boolean;
  /** How the frame around it looks in the mockups. */
  appearance: FrameAppearance;
  /** Paused: no schedule runs and some were paused with the Canvas. */
  paused: boolean;
  /** While paused, when the first of them resumes by itself (ms); null with no end. */
  pausedUntil: number | null;
}

export type FrameColor = 'black' | 'white' | 'walnut' | 'oak' | 'natural';
export type FrameStyle = 'thin' | 'thick' | 'classic';
export interface FrameAppearance {
  mat?: boolean;
  color?: FrameColor;
  style?: FrameStyle;
}

/** Whether the hub itself can use the host's Bluetooth. */
export type BleStatus =
  | { available: true; adapter: string }
  | { available: false; reason: 'disabled' | 'no_dbus' | 'no_bluez' | 'no_adapter' | 'powered_off'; detail?: string };

export interface Image {
  id: number;
  source: 'local' | 'immich';
  immichAssetId: string | null;
  originalName: string | null;
  width: number | null;
  height: number | null;
  takenAt: number | null;
  favorite: boolean;
  createdAt: number;
}

export interface Collection {
  id: number;
  name: string;
  type: CollectionType;
  config: Record<string, unknown>;
  lastSync: number | null;
  /** The last sync or generation failure, in the user's language. */
  syncError: string | null;
  /** Its technical text, when there is more than the message. */
  syncErrorDetail?: string | null;
  itemCount: number;
  coverImageId: number | null;
  /** An AI collection is busy making a picture. */
  generating?: boolean;
  /** A Canvas shows its newest picture not shown yet, so a schedule's order does not apply (AI, picture of the day). */
  showsNewest?: boolean;
}

/** A source as `GET /api/sources` describes it. */
/** Where a source's pictures come from, which groups the sources in Settings (in this order). */
export const sourceGroups = ['yours', 'web', 'hub'] as const;
export type SourceGroup = (typeof sourceGroups)[number];

export interface SourceInfo {
  id: string;
  /** Its group in Settings → Photo sources. `GET /api/sources` lists the sources in the order to show them. */
  group: SourceGroup;
  capabilities: ('browse' | 'fill')[];
  collectionTypes: string[];
  /** Whether the admin left it on (Settings → Photo sources). */
  enabled: boolean;
  configured: boolean;
}

export interface ImmichAssetLite {
  id: string;
  /** Thumbnail path, given by the generic browse API. */
  thumb?: string;
  name?: string;
  takenAt?: string;
  favorite?: boolean;
  orientation?: 'landscape' | 'portrait' | 'square' | null;
}

export interface HistoryEntry {
  id: number;
  imageId: number;
  shownAt: number;
  method: 'push' | 'pull';
  success: boolean | null;
  battery: number | null;
}

export interface SwitchBotDevice {
  deviceId: string;
  deviceName: string;
  deviceType: string;
}

export interface DiscoveredFrame {
  host: string;
  name: string;
  info: Record<string, unknown>;
}

export interface Settings {
  immichUrl: string;
  immichApiKeySet: boolean;
  /** LAN address Canvases use (pull mode), plus how it was obtained. */
  localUrl: string;
  localUrlSource: 'settings' | 'env' | 'browser' | 'interface' | 'none';
  /** Optional reverse-proxy / Tailscale address as configured; the welcome QR opens it. */
  externalUrl: string;
  /** What is actually used: externalUrl, else the address Tailscale Serve publishes the hub at. */
  externalUrlEffective: string;
  externalUrlSource: 'settings' | 'env' | 'tailscale' | 'none';
  language: 'es' | 'eu' | 'en' | null;
  /** Where the hub is; null until one is picked. */
  location: Place | null;
  /** Country left out of photo locations when "leave out the home country" is on: the location's, or one chosen before locations existed. */
  homeCountry: string;
  defaultFit: FitMode;
  /** Per-Canvas statistics tab on, and battery samples recorded. */
  statsEnabled: boolean;
  /** Low-battery alerts on, and the level (%) they fire at. */
  batteryAlerts: boolean;
  batteryAlertThreshold: number;
  /** People may upload pictures (Settings > Photo sources > Uploads). */
  uploadsEnabled: boolean;
  /** An AI image service is set up (Settings > Photo sources), so AI collections can be made. */
  aiConfigured: boolean;
  /** The image service that is set up, e.g. 'comfyui'. */
  aiProvider: string;
  /** A NASA API key of its own is saved for the picture of the day (else NASA's DEMO_KEY). */
  apodApiKeySet: boolean;
  /** Whether an Unsplash Access Key is saved (needed for Unsplash collections). */
  unsplashAccessKeySet: boolean;
}

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    /** An outside service's technical text (status, body), when the message is a translated summary. */
    readonly detail?: string,
  ) {
    super(message);
  }
}

async function request<T>(method: string, url: string, body?: unknown): Promise<T> {
  const isForm = body instanceof FormData;
  const res = await fetch(url, {
    method,
    credentials: 'same-origin',
    headers: { 'x-hub-lang': currentLang(), ...(body !== undefined && !isForm ? { 'content-type': 'application/json' } : {}) },
    body: body === undefined ? undefined : isForm ? body : JSON.stringify(body),
  });
  if (res.status === 401 && !url.startsWith('/api/auth')) {
    window.dispatchEvent(new Event('hub:unauthorized'));
  }
  if (!res.ok) {
    const err = await res.json().catch(() => ({ error: res.statusText }));
    throw new ApiError(err.error ?? res.statusText, res.status, err.detail);
  }
  const type = res.headers.get('content-type') ?? '';
  if (type.includes('application/json')) return res.json();
  return (await res.blob()) as T;
}

export const api = {
  get: <T>(url: string) => request<T>('GET', url),
  post: <T>(url: string, body?: unknown) => request<T>('POST', url, body ?? {}),
  put: <T>(url: string, body?: unknown) => request<T>('PUT', url, body ?? {}),
  patch: <T>(url: string, body?: unknown) => request<T>('PATCH', url, body ?? {}),
  del: <T>(url: string, body?: unknown) => request<T>('DELETE', url, body),
};

export const thumbUrl = (imageId: number) => `/api/images/${imageId}/thumb`;
export const immichThumb = (assetId: string, size: 'thumbnail' | 'preview' = 'thumbnail') =>
  `/api/immich/assets/${assetId}/thumbnail?size=${size}`;
export const renderUrl = (hash: string) => `/api/renders/${hash}`;

/** A settings field a provider asks for; Settings draws it from this. */
export interface AiProviderField {
  key: 'url' | 'apiKey' | 'username' | 'model' | 'size' | 'workflow';
  type: 'text' | 'password' | 'textarea';
  label?: string;
  text?: string;
  hint?: string;
  placeholder?: string;
  /** Shown under "Advanced options". */
  advanced?: boolean;
}
export interface AiProviderInfo {
  id: string;
  /** Translation key of the name, else `label` as it is. */
  label: string;
  labelKey?: string;
  fields: AiProviderField[];
  /** Put in the model field when the provider is chosen. */
  defaultModel?: string;
  /** The connection test lists the image models. */
  listsModels: boolean;
}
/** Result of "Test connection". */
export interface AiTestResult {
  ok: boolean;
  server?: string;
  error?: string;
  detail?: string;
  models?: string[];
}
/** The id of one of the providers, or empty when none is chosen. */
export type AiProvider = string;
export interface AiSettings {
  provider: AiProvider;
  providers: AiProviderInfo[];
  url: string;
  apiKeySet: boolean;
  username: string;
  model: string;
  size: string;
  workflow: string;
  configured: boolean;
}

export type AiSource = 'prompt' | 'rss';
export interface AiCollectionConfig {
  source: AiSource;
  prompt: string;
  negative: string;
  feedUrl: string;
  keep: number;
  /** Panel resolution "shortxlong" the pictures are made for, and how that panel hangs. */
  panel: string | null;
  orientation: 'portrait' | 'landscape';
  /** Hours ahead (0 to 47) the picture is made for: date, time, season and weather of then. 0 = when it is made. */
  hoursAhead: number;
}

/** A NASA picture-of-the-day collection: today's picture or random days, and how many to keep (1–60). */
export interface ApodCollectionConfig {
  mode: 'today' | 'random';
  keep: number;
  /** Today's picture only: on a video day, a random day of the archive instead of the last picture. */
  randomOnVideo: boolean;
}

/** An Unsplash collection: random photos of a topic, an Unsplash collection or a search, a new batch each day. */
export interface UnsplashCollectionConfig {
  mode: 'topic' | 'collection' | 'search';
  /** The topic (slug or address), the collection (id or address) or the search words; may be empty for a search (any photo). */
  value: string;
  /** `any`: no filter. */
  orientation: 'any' | 'landscape' | 'portrait';
  /** Photos asked for each day (1–30, one request). */
  batch: number;
  /** How many to keep, newest first; 0 keeps them all. */
  keep: number;
}

/** A Google Photos collection: the photos of a shared album ("anyone with the link"), kept in step with it. */
export interface GPhotosCollectionConfig {
  url: string;
  /** Only the album's wide or upright photos; `all` takes them all. */
  orientation: 'all' | 'landscape' | 'portrait';
}

/** A Wikimedia Commons picture-of-the-day collection: today's picture or random days since 2016, and how many to keep (1–60). */
export interface CommonsCollectionConfig {
  mode: 'today' | 'random';
  keep: number;
  /** Today's picture only: on a video day, a random day of the archive instead of the last picture. */
  randomOnVideo: boolean;
}

export interface WeatherProviderInfo {
  id: string;
  name: string;
  /** Whether the service needs an API key: never, may use one, or cannot work without. */
  key: 'none' | 'optional' | 'required';
}

export interface WeatherSettings {
  provider: string;
  /** °C or °F, for the whole hub. */
  unit: 'c' | 'f';
  apiKeySet: boolean;
  providers: WeatherProviderInfo[];
}

/** The answer of a weather source test (/api/settings/weather/test). */
export interface WeatherTestResult {
  ok: boolean;
  provider: string;
  place: string;
  temperature: number | null;
  error: string | null;
  detail?: string;
}

/** The weather at the hub's location right now (/api/weather). */
export interface WeatherNow {
  place: Place | null;
  weather: { temperature: number; high: number | null; low: number | null; rain: number | null } | null;
  error: string | null;
  detail?: string;
}
