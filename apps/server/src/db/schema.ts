import { sqliteTable, integer, text, real, primaryKey, blob } from 'drizzle-orm/sqlite-core';
import type { Schedule } from '../lib/schedule.js';
import type { FrameKind, ImageFormat } from '../device/drivers/types.js';
import type { Place } from '../lib/location.js';

// Mirrors DEFAULT_SCHEDULE in lib/schedule.ts (inlined to avoid an import cycle).
const defaultSchedule = (): Schedule => ({ kind: 'days', days: 1, at: '07:00' });

export interface DisplayOptions {
  fit?: FitMode;
  bg?: string;
  crop?: { x: number; y: number; w: number; h: number } | null;
  /** Overlay the photo's date as a caption. */
  showDate?: boolean;
  /** "On this day" memories: caption reads "X years ago today" instead of the date. */
  memories?: boolean;
  /** Overlay where the photo was taken (Immich photos, or uploads with GPS data). */
  showLocation?: LocationMode;
  /** Leave the country out of the location when it is the hub's home country (Settings). */
  hideHomeCountry?: boolean;
  /** Add the weather at the Canvas's location to the label. Missing or null = no weather. */
  weather?: WeatherLabel | null;
  /** Draw the picture's title, description and credit (when its source gave them) as a plate. */
  showText?: boolean;
}

/** What the weather part of the label shows (lib/weather/caption.ts). */
export interface WeatherLabel {
  /** A symbol for the sky at that moment, before the temperatures. Missing in labels saved before it existed. */
  icon?: boolean;
  /** The day's lowest and highest temperature. */
  highLow: boolean;
  /** The day's chance of rain. */
  rain: boolean;
  /** Hours ahead, 0 to 47: which moment, and so which day, the weather is for. */
  hours: number;
}

/** Per-kind settings that don't deserve a column. */
export interface FrameConfig {
  /** Colour of the veil behind the labels on pictures: "black", "white" or "auto". Missing = black. Older configs hold a "#rrggbb" plus text and opacity (see resolvePill). */
  pill?: { bg?: string; text?: string; opacity?: number };
  /** Where this Canvas is, when not where the hub is (lib/location.ts). Missing = the hub's location. */
  location?: Place;
  /** SwitchBot: OpenAPI token + secret and the frame's device id. */
  token?: string;
  secret?: string;
  deviceId?: string;
  /** DIY: the image format the frame asked for in its last poll. */
  format?: ImageFormat;
  /** DIY (always on): where to poke it when there is something new. */
  notifyUrl?: string;
  /** DIY / TRMNL / Virtual: longest sleep between polls, so manual photos don't wait for the next rotation. */
  maxPollMinutes?: number;
  /** Virtual: `auto` takes the size of the browser window showing it; `manual` keeps the one set by hand. */
  sizeMode?: 'auto' | 'manual';
  /** Virtual: until when (ms) the kiosk link pairs the first browser that opens it. */
  pairUntil?: number;
  /** Virtual: SHA-256 of the key the paired browser keeps in a cookie. Only that browser is served. */
  kioskKeyHash?: string;
  /** Virtual: when the screen was paired, and its browser (user agent), to recognise it. */
  pairedAt?: number;
  pairedAgent?: string;
  /** Virtual: token of the optional image link (/v/img/<token>), for clients that can't keep a cookie. */
  imageToken?: string;
}

/** How the frame around the screen looks in the app's mockups. Empty = defaults. */
export interface FrameAppearance {
  /** Passepartout (white mat) between frame and screen. */
  mat?: boolean;
  color?: FrameColor;
  style?: FrameStyle;
}
export const FRAME_COLORS = ['black', 'white', 'walnut', 'oak', 'natural'] as const;
export const FRAME_STYLES = ['thin', 'thick', 'classic'] as const;
export type FrameColor = (typeof FRAME_COLORS)[number];
export type FrameStyle = (typeof FRAME_STYLES)[number];

/** Secrets never leave the hub. */
export const SECRET_CONFIG_KEYS = ['token', 'secret', 'kioskKeyHash'] as const;

export const frames = sqliteTable('frames', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  host: text('host').notNull(),
  deviceId: text('device_id'),
  model: text('model'),
  firmware: text('firmware'),
  width: integer('width').notNull().default(1200),
  height: integer('height').notNull().default(1600),
  /** How the frame hangs on the wall. Landscape images are rotated to the native portrait buffer. */
  orientation: text('orientation', { enum: ['portrait', 'landscape'] }).notNull().default('portrait'),
  rotate: integer('rotate').notNull().default(90),
  battery: integer('battery'),
  online: integer('online', { mode: 'boolean' }).notNull().default(false),
  lastSeen: integer('last_seen'),
  lastInfo: text('last_info', { mode: 'json' }).$type<Record<string, unknown>>(),
  mode: text('mode', { enum: ['push', 'pull'] }).notNull().default('push'),
  upstreamToken: text('upstream_token').notNull(),
  /** How often a pull-mode frame wakes when it has no rotation assigned (to pick up queued photos). */
  pullSchedule: text('pull_schedule', { mode: 'json' }).$type<Schedule>().notNull().$defaultFn(defaultSchedule),
  pendingImageId: integer('pending_image_id'),
  pendingOpts: text('pending_opts', { mode: 'json' }).$type<DisplayOptions>(),
  currentImageId: integer('current_image_id'),
  currentRender: text('current_render'),
  /** False until the welcome picture has been delivered (reset by "Limpiar"). */
  welcomeShown: integer('welcome_shown', { mode: 'boolean' }).notNull().default(false),
  nextWake: integer('next_wake'),
  createdAt: integer('created_at').notNull(),
  /** Bluetooth address for waking the frame ("AA:BB:CC:DD:EE:FF"), from deviceInfo.bt_mac. */
  bleMac: text('ble_mac'),
  /** Wake over Bluetooth before sending when the frame is asleep. Off by default: it costs battery. */
  bleAutoWake: integer('ble_auto_wake', { mode: 'boolean' }).notNull().default(false),
  /** Which driver talks to it (see device/drivers). */
  kind: text('kind').$type<FrameKind>().notNull().default('bloomin8'),
  config: text('config', { mode: 'json' }).$type<FrameConfig>().notNull().default({}),
  /** Screen diagonal in inches, set by hand. Null = inferred from model/resolution (device/sizes). */
  diagonal: real('diagonal'),
  appearance: text('appearance', { mode: 'json' }).$type<FrameAppearance>().notNull().default({}),
  /** Where it goes in every list of Canvases, lowest first (set by hand; new ones go last). */
  position: integer('position').notNull().default(0),
  /** When the battery first fell under the alert threshold. Null: not low (or recovered). */
  batteryLowSince: integer('battery_low_since'),
});

export const images = sqliteTable('images', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  source: text('source', { enum: ['local', 'immich'] }).notNull(),
  immichAssetId: text('immich_asset_id').unique(),
  filePath: text('file_path'),
  originalName: text('original_name'),
  width: integer('width'),
  height: integer('height'),
  takenAt: integer('taken_at'),
  /** Where the photo was taken, as Immich reverse-geocoded it. NULL = not looked up yet, '' = no location. */
  city: text('city'),
  country: text('country'),
  /** What a source says about the picture, drawn as a plate (imaging/caption.ts). NULL = none. */
  title: text('title'),
  description: text('description'),
  /** Author, copyright and/or licence, e.g. "© NASA/ESA". */
  credit: text('credit'),
  favorite: integer('favorite', { mode: 'boolean' }).notNull().default(false),
  createdAt: integer('created_at').notNull(),
});

export const imageCrops = sqliteTable(
  'image_crops',
  {
    imageId: integer('image_id').notNull(),
    aspect: text('aspect').notNull(),
    x: real('x').notNull(),
    y: real('y').notNull(),
    w: real('w').notNull(),
    h: real('h').notNull(),
  },
  (t) => [primaryKey({ columns: [t.imageId, t.aspect] })],
);

/**
 * What a collection is: `manual` (your own pictures) or the type of a dynamic source. The list of
 * valid types comes from the source registry (`collectionTypes()` in lib/sources), so a new source
 * needs no change here and no migration: the column is free text.
 */
export type CollectionType = string;

export const collections = sqliteTable('collections', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  name: text('name').notNull(),
  type: text('type').$type<CollectionType>().notNull(),
  config: text('config', { mode: 'json' }).$type<Record<string, unknown>>().notNull().default({}),
  lastSync: integer('last_sync'),
  syncError: text('sync_error'),
  itemCount: integer('item_count').notNull().default(0),
  createdAt: integer('created_at').notNull(),
});

export const collectionItems = sqliteTable(
  'collection_items',
  {
    collectionId: integer('collection_id').notNull(),
    imageId: integer('image_id').notNull(),
    position: integer('position').notNull().default(0),
  },
  (t) => [primaryKey({ columns: [t.collectionId, t.imageId] })],
);

export const orderModes = ['random', 'sequential', 'newest'] as const;
export type OrderMode = (typeof orderModes)[number];
export const locationModes = ['off', 'city', 'city_country'] as const;
export type LocationMode = (typeof locationModes)[number];
export const fitModes = ['cover', 'contain', 'blur'] as const;
export type FitMode = (typeof fitModes)[number];

export const assignments = sqliteTable('assignments', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  /** A Canvas can have several schedules; each one runs on its own. */
  frameId: integer('frame_id').notNull(),
  collectionId: integer('collection_id').notNull(),
  /** A name of its own; NULL = called after its collection. */
  name: text('name'),
  orderMode: text('order_mode', { enum: orderModes }).notNull().default('random'),
  schedule: text('schedule', { mode: 'json' }).$type<Schedule>().notNull().$defaultFn(defaultSchedule),
  nextChange: integer('next_change'),
  activeFrom: text('active_from'),
  activeTo: text('active_to'),
  fit: text('fit', { enum: fitModes }).notNull().default('cover'),
  bg: text('bg').notNull().default('#ffffff'),
  showDate: integer('show_date', { mode: 'boolean' }).notNull().default(false),
  showLocation: text('show_location', { enum: locationModes }).notNull().default('off'),
  hideHomeCountry: integer('hide_home_country', { mode: 'boolean' }).notNull().default(false),
  /** The weather in the label; NULL = none. */
  showWeather: text('show_weather', { mode: 'json' }).$type<WeatherLabel>(),
  /** The picture's title and description, as a plate (DisplayOptions.showText). */
  showText: integer('show_text', { mode: 'boolean' }).notNull().default(false),
  /** Only pick pictures that suit the Canvas: upright ones for a portrait Canvas, wide ones for a landscape one. */
  matchOrientation: integer('match_orientation', { mode: 'boolean' }).notNull().default(false),
  enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
  /** Paused (`enabled` false) until this time (ms), when it resumes by itself. Null = until resumed by hand. */
  pausedUntil: integer('paused_until'),
  /** Paused by pausing its Canvas: resuming the Canvas resumes it. */
  pausedWithCanvas: integer('paused_with_canvas', { mode: 'boolean' }).notNull().default(false),
  lastChange: integer('last_change'),
});

export const history = sqliteTable('history', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  frameId: integer('frame_id').notNull(),
  imageId: integer('image_id').notNull(),
  shownAt: integer('shown_at').notNull(),
  method: text('method', { enum: ['push', 'pull'] }).notNull(),
  pullId: text('pull_id'),
  success: integer('success', { mode: 'boolean' }),
  battery: integer('battery'),
});

export const batterySamples = sqliteTable('battery_samples', {
  frameId: integer('frame_id').notNull(),
  at: integer('at').notNull(),
  level: integer('level').notNull(),
});

/** A failure of an outside service, shown in Logs; repeats within a day share the row (lib/servicelog.ts). */
export const serviceErrors = sqliteTable('service_errors', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  service: text('service').notNull(),
  /** What the Hub was doing: collection_sync, ai_generation, schedule, request… */
  action: text('action').notNull(),
  /** For a request from the app, its method and route ("POST /api/frames/:id/show"). */
  context: text('context'),
  frameId: integer('frame_id'),
  collectionId: integer('collection_id'),
  /** storeError()'s text: JSON with the message key, variables and technical detail, or plain text. */
  error: text('error').notNull(),
  fingerprint: text('fingerprint').notNull(),
  count: integer('count').notNull().default(1),
  firstAt: integer('first_at').notNull(),
  lastAt: integer('last_at').notNull(),
});
export type ServiceErrorRow = typeof serviceErrors.$inferSelect;

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

export const roles = ['admin', 'member'] as const;
export type Role = (typeof roles)[number];

export const users = sqliteTable('users', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  username: text('username').notNull(),
  /** Null: signs in with passkeys only. */
  passwordHash: text('password_hash'),
  role: text('role', { enum: roles }).notNull().default('member'),
  createdAt: integer('created_at').notNull(),
  lastLoginAt: integer('last_login_at'),
});

export const sessions = sqliteTable('sessions', {
  id: text('id').primaryKey(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
  createdAt: integer('created_at').notNull(),
  expiresAt: integer('expires_at').notNull(),
});

/** One-time sign-up links. With userId, a reset link for an existing account instead. */
export const invites = sqliteTable('invites', {
  tokenHash: text('token_hash').primaryKey(),
  role: text('role', { enum: roles }).notNull(),
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
  createdBy: integer('created_by').references(() => users.id, { onDelete: 'set null' }),
  createdAt: integer('created_at').notNull(),
  expiresAt: integer('expires_at').notNull(),
});

export const passkeys = sqliteTable('passkeys', {
  /** Credential ID, base64url. */
  id: text('id').primaryKey(),
  userId: integer('user_id')
    .notNull()
    .references(() => users.id, { onDelete: 'cascade' }),
  publicKey: blob('public_key', { mode: 'buffer' }).notNull(),
  counter: integer('counter').notNull().default(0),
  transports: text('transports', { mode: 'json' }).$type<string[]>(),
  /** Hostname it was registered on: a passkey only works there. */
  rpId: text('rp_id').notNull(),
  name: text('name').notNull(),
  createdAt: integer('created_at').notNull(),
  lastUsedAt: integer('last_used_at'),
});

/** A browser's Web Push subscription, for low-battery alerts. */
export const pushSubscriptions = sqliteTable('push_subscriptions', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  // NULL with AUTH_DISABLED: the implicit admin (id 0) has no users row.
  userId: integer('user_id').references(() => users.id, { onDelete: 'cascade' }),
  endpoint: text('endpoint').notNull().unique(),
  p256dh: text('p256dh').notNull(),
  auth: text('auth').notNull(),
  createdAt: integer('created_at').notNull(),
});

export type Frame = typeof frames.$inferSelect;
export type Image = typeof images.$inferSelect;
export type Collection = typeof collections.$inferSelect;
export type Assignment = typeof assignments.$inferSelect;
export type User = typeof users.$inferSelect;
export type Invite = typeof invites.$inferSelect;
export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;
