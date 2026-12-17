import type { FastifyInstance } from 'fastify';
import sharp from 'sharp';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { requestLang, tr, type Lang } from '../i18n.js';
import { schema } from '../db/index.js';
import { fitModes, locationModes, orderModes, type Assignment, type CollectionType, type DisplayOptions } from '../db/schema.js';
import { assertSourceEnabled, fillOf, isCollectionType, showsNewest, sourceOf, typeEnabled } from '../lib/sources/index.js';
import { uploadsEnabled, uploadsOnly } from '../lib/sources/uploads.js';
import { addItems, dropItems, getCollection, manualCollection, refreshCount, syncCollection } from '../lib/collections.js';
import { HttpError, type Ctx } from '../lib/context.js';
import { firstAssignment, getAssignmentById, getAssignments, getFrame } from '../lib/display.js';
import { checkSchedule, overview } from '../lib/plan.js';
import { parsePauseEnd, pausePlans } from '../lib/pause.js';
import { DEFAULT_SCHEDULE, MEMORIES_SCHEDULE, firstRun, isFrequent, parseSchedule, upcoming, type Schedule } from '../lib/schedule.js';
import { deleteImage, frameAspect, getCrop, getImage, imageThumbnail, isCropRect, loadSource, readRender, renderFor, saveLocalUpload, setCrop } from '../lib/images.js';
import { formatMime, thumbnail } from '../imaging/pipeline.js';
import { cleanWeatherLabel } from '../lib/weather/caption.js';
import { renderTarget } from '../device/drivers/index.js';
import { readStoredError, userMessage } from '../lib/errors.js';
import type { Collection } from '../db/schema.js';

/** A collection for the UI: its last sync failure in the reader's language, with the technical text apart. */
function presentCollection<C extends Collection>(c: C, lang: Lang) {
  const e = readStoredError(lang, c.syncError);
  return { ...c, syncError: e?.error ?? null, syncErrorDetail: e?.detail ?? null };
}

export function libraryRoutes(app: FastifyInstance, ctx: Ctx) {
  const { db } = ctx;

  // --- Images -----------------------------------------------------------------------------
  app.get<{ Querystring: { collectionId?: string; source?: 'local' | 'immich'; origin?: string; offset?: string; limit?: string } }>(
    '/api/images',
    async (req) => {
      const limit = Math.min(Number(req.query.limit ?? 120), 500);
      const offset = Number(req.query.offset ?? 0);
      const filters = [];
      if (req.query.source) filters.push(eq(schema.images.source, req.query.source));
      // `origin=uploads`: the pictures of the Uploads source, i.e. local files that no source made.
      if (req.query.origin === 'uploads') filters.push(uploadsOnly(db));
      if (req.query.collectionId) {
        filters.push(
          inArray(
            schema.images.id,
            db
              .select({ id: schema.collectionItems.imageId })
              .from(schema.collectionItems)
              .where(eq(schema.collectionItems.collectionId, +req.query.collectionId)),
          ),
        );
      }
      const where = filters.length ? and(...filters) : undefined;
      const items = db.select().from(schema.images).where(where).orderBy(desc(schema.images.createdAt), desc(schema.images.id)).limit(limit).offset(offset).all();
      const total = db.select({ n: sql<number>`count(*)` }).from(schema.images).where(where).get()?.n ?? 0;
      return { items, total };
    },
  );

  app.post('/api/images', async (req) => {
    if (!uploadsEnabled(db)) throw new HttpError(403, 'uploads_disabled');
    // Check the collection before saving anything.
    const collectionId = Number((req.query as Record<string, string>).collectionId);
    if (collectionId) manualCollection(db, collectionId);
    const created = [];
    for await (const part of req.files({ limits: { fileSize: 80 * 1024 * 1024 } })) {
      created.push(await saveLocalUpload(db, await part.toBuffer(), part.filename));
    }
    if (collectionId) addItems(db, collectionId, created.map((i) => i.id));
    return created;
  });

  app.delete<{ Params: { id: string } }>('/api/images/:id', async (req) => {
    const img = getImage(db, +req.params.id);
    const ids = db.select({ c: schema.collectionItems.collectionId }).from(schema.collectionItems).where(eq(schema.collectionItems.imageId, img.id)).all();
    await deleteImage(db, img);
    for (const { c } of ids) refreshCount(db, c);
    return { ok: true };
  });

  app.get<{ Params: { id: string } }>('/api/images/:id/thumb', async (req, reply) => {
    const buf = await imageThumbnail(ctx, getImage(db, +req.params.id));
    return reply.header('content-type', 'image/jpeg').header('cache-control', 'private, max-age=604800').send(buf);
  });

  /** Large preview (≤1600px) used by the crop editor. */
  app.get<{ Params: { id: string } }>('/api/images/:id/preview', async (req, reply) => {
    const buf = await thumbnail(await loadSource(ctx, getImage(db, +req.params.id)), 1600);
    return reply.header('content-type', 'image/jpeg').header('cache-control', 'private, max-age=86400').send(buf);
  });

  app.get<{ Params: { id: string }; Querystring: { frameId: string } }>('/api/images/:id/crop', async (req) => {
    const frame = getFrame(db, +req.query.frameId);
    return { aspect: frameAspect(frame), crop: getCrop(db, +req.params.id, frameAspect(frame)) };
  });
  app.put<{ Params: { id: string }; Body: { frameId: number; crop: { x: number; y: number; w: number; h: number } | null } }>(
    '/api/images/:id/crop',
    async (req) => {
      // A crop the web cropper measured before it had a size arrives as NaN (null in JSON): don't keep it (#78).
      if (req.body.crop !== null && !isCropRect(req.body.crop)) throw new HttpError(400, 'crop_invalid');
      const frame = getFrame(db, req.body.frameId);
      setCrop(db, getImage(db, +req.params.id).id, frameAspect(frame), req.body.crop);
      return { ok: true };
    },
  );

  /** Exactly what the frame would receive. */
  app.post<{ Body: { imageId: number; frameId: number } & DisplayOptions }>('/api/render/preview', async (req, reply) => {
    const { imageId, frameId, ...opts } = req.body;
    const frame = getFrame(db, frameId);
    const r = await renderFor(ctx, getImage(db, imageId), frame, opts);
    // Landscape renders for portrait-buffer panels are stored rotated; rotate back so the UI shows it as hung.
    if (frame.orientation === 'landscape' && renderTarget(frame).rotateBuffer) {
      return reply.header('content-type', 'image/jpeg').send(await sharp(r.buf).rotate(360 - frame.rotate).jpeg().toBuffer());
    }
    return reply.header('content-type', formatMime(r.ext)).send(r.buf);
  });
  app.get<{ Params: { hash: string } }>('/api/renders/:hash', async (req, reply) => {
    if (!/^[a-f0-9]{40}$/.test(req.params.hash)) throw new HttpError(400, 'bad_hash');
    const r = await readRender(req.params.hash);
    if (!r) throw new HttpError(404, 'render_not_found');
    return reply.header('content-type', formatMime(r.ext)).header('cache-control', 'private, max-age=604800').send(r.buf);
  });

  // --- Collections ------------------------------------------------------------------------
  app.get('/api/collections', async (req) => {
    const cols = db.select().from(schema.collections).orderBy(schema.collections.name).all();
    const covers = db
      .select({ collectionId: schema.collectionItems.collectionId, imageId: sql<number>`MIN(${schema.collectionItems.imageId})` })
      .from(schema.collectionItems)
      .groupBy(schema.collectionItems.collectionId)
      .all();
    const coverOf = new Map(covers.map((c) => [c.collectionId, c.imageId]));
    const lang = requestLang(req, db);
    return cols.map((c) => ({ ...presentCollection(c, lang), coverImageId: coverOf.get(c.id) ?? null, generating: fillOf(c.type)?.isBusy?.(c.id) ?? false, showsNewest: showsNewest(c.type) }));
  });

  app.post<{ Body: { name: string; type: CollectionType; config?: Record<string, unknown>; imageIds?: number[] } }>(
    '/api/collections',
    async (req) => {
      const { name, type, config = {}, imageIds = [] } = req.body ?? ({} as never);
      if (!name?.trim()) throw new HttpError(400, 'name_missing');
      if (!isCollectionType(type)) throw new HttpError(400, 'collection_type_invalid');
      // Only a hand-picked collection starts with pictures; an automatic one is filled by its source.
      if (imageIds.length && type !== 'manual') throw new HttpError(400, 'manual_only');
      const owner = sourceOf(type);
      if (owner) assertSourceEnabled(db, owner.id);
      const lang = requestLang(req, db);
      fillOf(type)?.checkConfig?.(config, lang);
      const col = db.insert(schema.collections).values({ name: name.trim(), type, config, createdAt: Date.now() }).returning().get();
      if (imageIds.length) addItems(db, col.id, imageIds);
      return presentCollection(type === 'manual' ? getCollection(db, col.id) : await syncCollection(ctx, col), lang);
    },
  );

  app.patch<{ Params: { id: string }; Body: { name?: string; config?: Record<string, unknown> } }>('/api/collections/:id', async (req) => {
    const col = getCollection(db, +req.params.id);
    const name = typeof req.body.name === 'string' ? req.body.name.trim() : '';
    const lang = requestLang(req, db);
    if (req.body.config) fillOf(col.type)?.checkConfig?.(req.body.config, lang);
    db.update(schema.collections)
      .set({ ...(name ? { name } : {}), ...(req.body.config ? { config: req.body.config } : {}) })
      .where(eq(schema.collections.id, col.id))
      .run();
    const updated = getCollection(db, col.id);
    // Editing a generated collection (AI, weather) must not cost a new picture; "Generate now" does that.
    const regenerates = !!req.body.config && updated.type !== 'manual' && !fillOf(updated.type)?.generated && typeEnabled(db, updated.type);
    return presentCollection(regenerates ? await syncCollection(ctx, updated) : updated, lang);
  });

  app.delete<{ Params: { id: string } }>('/api/collections/:id', async (req) => {
    const id = +req.params.id;
    const type = db.select({ type: schema.collections.type }).from(schema.collections).where(eq(schema.collections.id, id)).get()?.type;
    db.delete(schema.assignments).where(eq(schema.assignments.collectionId, id)).run();
    // The pictures an automatic collection downloaded belong to it: they leave the hub with it, unless
    // another collection holds them or a Canvas shows them (else they would turn up among the uploads).
    // Immich pictures are only references to Immich, and stay.
    if (type && type !== 'manual') {
      const members = db
        .select({ img: schema.images })
        .from(schema.collectionItems)
        .innerJoin(schema.images, eq(schema.images.id, schema.collectionItems.imageId))
        .where(and(eq(schema.collectionItems.collectionId, id), eq(schema.images.source, 'local')))
        .all()
        .map((r) => r.img);
      await dropItems(db, id, members);
    }
    db.delete(schema.collectionItems).where(eq(schema.collectionItems.collectionId, id)).run();
    db.delete(schema.collections).where(eq(schema.collections.id, id)).run();
    if (type) fillOf(type)?.forget?.(db, id);
    return { ok: true };
  });

  /** Make a new picture for a generated collection (AI, weather) right away (runs in the background). */
  app.post<{ Params: { id: string } }>('/api/collections/:id/generate', async (req) => {
    const col = getCollection(db, +req.params.id);
    const source = fillOf(col.type);
    if (!source?.generated) throw new HttpError(400, 'collection_type_invalid');
    assertSourceEnabled(db, sourceOf(col.type)!.id);
    if (source.isBusy?.(col.id)) return { ok: true, running: true };
    void source.refresh(ctx, col);
    return { ok: true, running: true };
  });

  app.post<{ Params: { id: string } }>('/api/collections/:id/sync', async (req) =>
    presentCollection(await syncCollection(ctx, getCollection(db, +req.params.id)), requestLang(req, db)),
  );

  app.post<{ Params: { id: string }; Body: { imageIds: number[] } }>('/api/collections/:id/items', async (req) => {
    const col = manualCollection(db, +req.params.id);
    addItems(db, col.id, req.body.imageIds ?? []);
    return presentCollection(getCollection(db, col.id), requestLang(req, db));
  });
  app.delete<{ Params: { id: string }; Body: { imageIds: number[] } }>('/api/collections/:id/items', async (req) => {
    const col = getCollection(db, +req.params.id);
    db.delete(schema.collectionItems)
      .where(and(eq(schema.collectionItems.collectionId, col.id), inArray(schema.collectionItems.imageId, req.body.imageIds ?? [])))
      .run();
    refreshCount(db, col.id);
    return presentCollection(getCollection(db, col.id), requestLang(req, db));
  });

  // --- Assignments (collection → frame rotation) -----------------------------------------
  app.get('/api/assignments', async () => db.select().from(schema.assignments).all());

  interface AssignmentBody {
    collectionId: number;
    /** Empty or null: called after its collection. Left out: keep the one it has. */
    name?: string | null;
    orderMode?: (typeof orderModes)[number];
    schedule?: unknown;
    activeFrom?: string | null;
    activeTo?: string | null;
    fit?: (typeof fitModes)[number];
    bg?: string;
    showDate?: boolean;
    showLocation?: (typeof locationModes)[number];
    hideHomeCountry?: boolean;
    weather?: unknown;
    showText?: boolean;
    matchOrientation?: boolean;
    enabled?: boolean;
  }

  const collectionName = (id: number) => db.select({ name: schema.collections.name }).from(schema.collections).where(eq(schema.collections.id, id)).get()?.name ?? '';
  /** What a schedule is called: its own name, or its collection's. */
  const planName = (a: Pick<Assignment, 'name' | 'collectionId'>) => a.name || collectionName(a.collectionId);
  /** A schedule's own name as saved: trimmed, at most 120 characters; empty = none. */
  const cleanName = (v: unknown) => (typeof v === 'string' ? v.trim().slice(0, 120) : '') || null;

  /** Throws 409 when the schedule would change at the same minute as another one of the Canvas. */
  function assertNoClash(frameId: number, candidate: Parameters<typeof checkSchedule>[2], lang: Lang) {
    const check = checkSchedule(db, frameId, candidate);
    if (check.clash) {
      const name = planName(check.clash.other);
      throw new HttpError(409, 'schedule_conflict', { name, time: new Date(check.clash.at).toLocaleString(lang, { dateStyle: 'short', timeStyle: 'short' }) });
    }
    return check;
  }

  /**
   * The change time a schedule gets when saved. New rotation or new collection: change right away.
   * New timing: start counting from now. Anything else (fit, order…): keep the pending change time.
   * A schedule added next to others starts counting from now too, so it does not replace the
   * picture the moment it is saved.
   */
  function plannedNextChange(frameId: number, prev: Assignment | undefined, collectionId: number | undefined, schedule: Schedule, window: { activeFrom: string | null; activeTo: string | null }) {
    const fromNow = () => firstRun(schedule, new Date(), window)?.getTime() ?? null;
    if (!prev) return getAssignments(db, frameId).length ? fromNow() : null;
    if (prev.collectionId !== collectionId) return null;
    const retimed = JSON.stringify(prev.schedule) !== JSON.stringify(schedule) || prev.activeFrom !== window.activeFrom || prev.activeTo !== window.activeTo;
    return retimed ? fromNow() : prev.nextChange;
  }

  const hhmm = (v?: string | null) => (v && /^\d{2}:\d{2}$/.test(v) ? v : null);
  /** Active hours only make sense for hourly schedules; longer ones already pick a time. */
  const windowFor = (schedule: Schedule, from?: string | null, to?: string | null) =>
    schedule.kind === 'interval' ? { activeFrom: hhmm(from), activeTo: hhmm(to) } : { activeFrom: null, activeTo: null };

  /** Create (no `prev`) or change one schedule of a Canvas. Two schedules may not change at the same minute. */
  function saveAssignment(frameId: number, prev: Assignment | undefined, b: AssignmentBody, lang: Lang) {
    const collection = getCollection(db, b.collectionId);
    // "On this day" is a daily feed: one random memory per day, changing at midnight.
    const isMemories = collection.type === 'immich_memories';
    const schedule = isMemories ? MEMORIES_SCHEDULE : b.schedule === undefined ? DEFAULT_SCHEDULE : parseSchedule(b.schedule);
    const window = windowFor(schedule, b.activeFrom, b.activeTo);
    const enabled = b.enabled ?? prev?.enabled ?? true;
    const weather = cleanWeatherLabel(b.weather);

    const nextChange = plannedNextChange(frameId, prev, b.collectionId, schedule, window);
    // Compared at the times it will really run once saved (hourly ones run relative to nextChange).
    const check = enabled ? assertNoClash(frameId, { id: prev?.id, schedule, ...window, nextChange }, lang) : {};
    const values = {
      collectionId: b.collectionId,
      name: b.name === undefined ? (prev?.name ?? null) : cleanName(b.name),
      orderMode: isMemories ? ('random' as const) : orderModes.includes(b.orderMode!) ? b.orderMode! : ('random' as const),
      schedule,
      nextChange,
      ...window,
      fit: fitModes.includes(b.fit!) ? b.fit! : ('cover' as const),
      bg: /^#[0-9a-f]{6}$/i.test(b.bg ?? '') ? b.bg! : '#ffffff',
      showDate: b.showDate ?? isMemories,
      // Clients that predate the location options leave them out: keep what was set.
      showLocation: locationModes.includes(b.showLocation!) ? b.showLocation! : (prev?.showLocation ?? 'off'),
      hideHomeCountry: typeof b.hideHomeCountry === 'boolean' ? b.hideHomeCountry : (prev?.hideHomeCountry ?? false),
      showWeather: weather === undefined ? (prev?.showWeather ?? null) : weather,
      showText: typeof b.showText === 'boolean' ? b.showText : (prev?.showText ?? false),
      matchOrientation: typeof b.matchOrientation === 'boolean' ? b.matchOrientation : (prev?.matchOrientation ?? false),
      enabled,
    };
    const assignment = prev
      ? db.update(schema.assignments).set(values).where(eq(schema.assignments.id, prev.id)).returning().get()
      : db.insert(schema.assignments).values({ frameId, ...values }).returning().get();
    const close = check.close && {
      minutes: check.close.minutes,
      at: check.close.at,
      otherAt: check.close.otherAt,
      otherAssignmentId: check.close.other.id,
      otherCollectionId: check.close.other.collectionId,
    };
    return { assignment, warnings: close ? [{ kind: 'close' as const, ...close }] : [] };
  }

  // Clients that only know one schedule per Canvas: they work on its oldest schedule, which
  // stays the same between calls (the one that changes next moves around during the day).
  app.put<{ Params: { frameId: string }; Body: AssignmentBody }>('/api/frames/:frameId/assignment', async (req) => {
    const frameId = getFrame(db, +req.params.frameId).id;
    return saveAssignment(frameId, firstAssignment(db, frameId), req.body, requestLang(req, db)).assignment;
  });

  // Several schedules per Canvas.
  app.get<{ Params: { frameId: string } }>('/api/frames/:frameId/assignments', async (req) => getAssignments(db, getFrame(db, +req.params.frameId).id));
  app.post<{ Params: { frameId: string }; Body: AssignmentBody }>('/api/frames/:frameId/assignments', async (req) => {
    const frameId = getFrame(db, +req.params.frameId).id;
    return saveAssignment(frameId, undefined, req.body, requestLang(req, db));
  });
  app.put<{ Params: { id: string }; Body: AssignmentBody }>('/api/assignments/:id', async (req) => {
    const prev = getAssignmentById(db, +req.params.id);
    return saveAssignment(prev.frameId, prev, req.body, requestLang(req, db));
  });
  // Pausing takes an optional `until` (ms): the schedule then resumes by itself at that time.
  // With only `name`, it is renamed and nothing else changes (empty: called after its collection).
  app.patch<{ Params: { id: string }; Body: { enabled?: boolean; until?: unknown; name?: string | null } }>('/api/assignments/:id', async (req) => {
    const prev = getAssignmentById(db, +req.params.id);
    if (req.body && 'name' in req.body && req.body.enabled === undefined)
      return db.update(schema.assignments).set({ name: cleanName(req.body.name) }).where(eq(schema.assignments.id, prev.id)).returning().get();
    const enabled = req.body?.enabled === true;
    return setEnabled(prev, enabled, requestLang(req, db), enabled ? null : parsePauseEnd(req.body?.until));
  });
  app.delete<{ Params: { id: string } }>('/api/assignments/:id', async (req) => {
    db.delete(schema.assignments).where(eq(schema.assignments.id, getAssignmentById(db, +req.params.id).id)).run();
    return { ok: true };
  });

  /** The coming changes of a Canvas, per day. */
  app.get<{ Params: { frameId: string }; Querystring: { days?: string } }>('/api/frames/:frameId/overview', async (req) => {
    const days = Math.min(31, Math.max(1, Math.floor(Number(req.query.days)) || 7));
    return overview(db, getFrame(db, +req.params.frameId).id, days);
  });

  /**
   * Pause or resume one schedule; paused until `until` (ms), or until resumed by hand when null.
   * A change that fell due while paused starts counting again from now.
   */
  function setEnabled(prev: Assignment, enabled: boolean, lang: Lang, until: number | null = null) {
    const window = { activeFrom: prev.activeFrom, activeTo: prev.activeTo };
    const resumed = enabled && !prev.enabled;
    const stale = resumed && prev.nextChange !== null && prev.nextChange <= Date.now();
    const nextChange = stale ? (firstRun(prev.schedule, new Date(), window)?.getTime() ?? null) : prev.nextChange;
    // It cannot be resumed on top of another schedule of the Canvas.
    if (resumed) assertNoClash(prev.frameId, { id: prev.id, schedule: prev.schedule, ...window, nextChange }, lang);
    return db
      .update(schema.assignments)
      // Paused or resumed on its own: no longer tied to a pause of its Canvas.
      .set({ enabled, pausedUntil: enabled ? null : until, pausedWithCanvas: false, ...(stale ? { nextChange } : {}) })
      .where(eq(schema.assignments.id, prev.id))
      .returning()
      .get();
  }

  // Pause or resume every schedule at once (Programación › Pausar todas / Reanudar todas).
  // With `until` (ms) they resume by themselves at that time. Those paused already are left as
  // they are: one kept aside by hand (an alternative) must not start by itself.
  app.post<{ Body: { until?: unknown } }>('/api/assignments/pause-all', async (req) => {
    pausePlans(db, parsePauseEnd(req.body?.until), { withCanvas: false });
    return { ok: true };
  });
  /**
   * Oldest first. One that would change at the same minute as another schedule of its Canvas
   * that is already running stays paused, and is named in `skipped`.
   */
  app.post('/api/assignments/resume-all', async (req) => {
    const lang = requestLang(req, db);
    const paused = db.select().from(schema.assignments).where(eq(schema.assignments.enabled, false)).orderBy(schema.assignments.id).all();
    let resumed = 0;
    const skipped: string[] = [];
    for (const a of paused) {
      try {
        setEnabled(a, true, lang);
        resumed++;
      } catch (err) {
        if (!(err instanceof HttpError)) throw err;
        skipped.push(planName(a));
      }
    }
    return { resumed, skipped };
  });

  // Pause / resume the oldest schedule (one-schedule clients).
  app.patch<{ Params: { frameId: string }; Body: { enabled?: boolean } }>('/api/frames/:frameId/assignment', async (req) => {
    const prev = firstAssignment(db, getFrame(db, +req.params.frameId).id);
    return prev ? setEnabled(prev, req.body?.enabled === true, requestLang(req, db)) : null;
  });

  /**
   * Validates a schedule and returns its next runs, so the UI shows exactly what will happen.
   * With `frameId` (and `assignmentId` when editing one) it is also compared with the other
   * schedules of that Canvas: the same minute is an error, less than 12 hours apart a warning.
   */
  app.post<{
    Body: { schedule: unknown; activeFrom?: string | null; activeTo?: string | null; frameId?: number; assignmentId?: number; collectionId?: number; enabled?: boolean };
  }>('/api/schedule/preview', async (req) => {
    try {
      const b = req.body ?? {};
      const schedule = parseSchedule(b.schedule);
      const window = windowFor(schedule, b.activeFrom, b.activeTo);
      let close: { minutes: number; otherAt: number; collection: string } | undefined;
      if (b.frameId && b.enabled !== false) {
        const frameId = getFrame(db, +b.frameId).id;
        const prev = b.assignmentId ? getAssignmentById(db, +b.assignmentId) : undefined;
        const nextChange = plannedNextChange(frameId, prev?.frameId === frameId ? prev : undefined, b.collectionId, schedule, window);
        const check = assertNoClash(frameId, { id: prev?.id, schedule, ...window, nextChange }, requestLang(req, db));
        if (check.close) close = { minutes: check.close.minutes, otherAt: check.close.otherAt, collection: planName(check.close.other) };
      }
      return {
        ok: true,
        next: upcoming(schedule, new Date(), 3, window).map((d) => d.getTime()),
        frequent: isFrequent(schedule),
        close,
      };
    } catch (err) {
      if (err instanceof HttpError) return { ok: false, error: tr(requestLang(req, db), err.key, err.vars) };
      throw err;
    }
  });

  // One-schedule clients: removes the oldest schedule only, like PUT and PATCH above, not all of them.
  app.delete<{ Params: { frameId: string } }>('/api/frames/:frameId/assignment', async (req) => {
    const first = firstAssignment(db, +req.params.frameId);
    if (first) db.delete(schema.assignments).where(eq(schema.assignments.id, first.id)).run();
    return { ok: true };
  });
}
