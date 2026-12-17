import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import sharp from 'sharp';
import { eq } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';

const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'b8hub-pause-'));
process.env.DATA_DIR = dataDir;
process.env.AUTH_DISABLED = 'true';

const { ensureDirs, config } = await import('../src/config.js');
const { openDb, schema } = await import('../src/db/index.js');
const { buildApp } = await import('../src/app.js');
const { saveLocalUpload } = await import('../src/lib/images.js');
const { getAssignments, getFrame } = await import('../src/lib/display.js');
const { overview } = await import('../src/lib/plan.js');
const { tick } = await import('../src/scheduler/index.js');
const { adminOnly } = await import('../src/auth/index.js');

ensureDirs();
const db = openDb(config.dbPath);
const { app, ctx } = await buildApp(db, { logger: false });
afterAll(async () => {
  await app.close();
});

const HOUR = 3600_000;
const cron = (expr: string) => ({ kind: 'cron' as const, expr });
const setNext = (id: number, nextChange: number | null) => db.update(schema.assignments).set({ nextChange }).where(eq(schema.assignments.id, id)).run();

/** A pull Canvas (Open Frame) that has had its welcome picture, with one schedule showing a red photo. */
async function pullCanvas(name: string) {
  const created = (await app.inject({ method: 'POST', url: '/api/frames', payload: { kind: 'openframe', name, width: 800, height: 480 } })).json();
  const poll = () => app.inject({ url: '/of/v1/display?w=800&h=480', headers: { authorization: `Bearer ${created.upstreamToken}`, host: 'hub.local:8080' } }).then((r) => r.json());
  await poll(); // the welcome picture
  const red = (await saveLocalUpload(db, await sharp({ create: { width: 800, height: 480, channels: 3, background: '#cc0000' } }).jpeg().toBuffer(), `${name}.jpg`)).id;
  const collectionId = (await app.inject({ method: 'POST', url: '/api/collections', payload: { name, type: 'manual', imageIds: [red] } })).json().id as number;
  const a = (await app.inject({ method: 'POST', url: `/api/frames/${created.id}/assignments`, payload: { collectionId, schedule: cron('0 7 * * *') } })).json().assignment;
  return { id: created.id as number, assignmentId: a.id as number, poll, red };
}
const pause = (id: number, until: unknown) => app.inject({ method: 'PUT', url: `/api/frames/${id}/pause`, payload: { until } });
const resume = (id: number) => app.inject({ method: 'DELETE', url: `/api/frames/${id}/pause` });

describe('pausing a Canvas', () => {
  it('only takes an end in the future, at most a year away', async () => {
    const { id } = await pullCanvas('Limits');
    for (const until of [Date.now() - 1000, Date.now() + 400 * 24 * HOUR, 'soon']) expect((await pause(id, until)).statusCode).toBe(400);
    const until = Date.now() + 2 * HOUR;
    const res = await pause(id, until);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ paused: true, pausedUntil: until });
    expect((await resume(id)).json()).toMatchObject({ paused: false, pausedUntil: null });
  });

  it('can be paused with no end, until resumed, leaving alone a schedule paused on its own', async () => {
    const c = await pullCanvas('No end');
    const collectionId = (await app.inject({ method: 'POST', url: '/api/collections', payload: { name: 'No end 2', type: 'manual' } })).json().id as number;
    const aside = (await app.inject({ method: 'POST', url: `/api/frames/${c.id}/assignments`, payload: { collectionId, schedule: cron('0 19 * * *') } })).json().assignment;
    await app.inject({ method: 'PATCH', url: `/api/assignments/${aside.id}`, payload: { enabled: false } });
    const find = (id: number) => getAssignments(db, c.id).find((a) => a.id === id)!;
    // Paused on its own only: the Canvas does not count as paused.
    expect((await app.inject({ url: `/api/frames/${c.id}` })).json()).toMatchObject({ paused: false });
    expect((await pause(c.id, null)).json()).toMatchObject({ paused: true, pausedUntil: null });
    expect(find(c.assignmentId)).toMatchObject({ enabled: false, pausedUntil: null, pausedWithCanvas: true });
    expect(find(aside.id).pausedWithCanvas).toBe(false);
    await tick(ctx); // no end: nothing resumes by itself
    expect(find(c.assignmentId).enabled).toBe(false);
    expect((await resume(c.id)).json()).toMatchObject({ paused: false });
    expect(find(c.assignmentId)).toMatchObject({ enabled: true, pausedWithCanvas: false });
    expect(find(aside.id).enabled).toBe(false);
  });

  it('takes in a schedule paused for a while, so nothing resumes before the Canvas does', async () => {
    const c = await pullCanvas('Take in');
    const collectionId = (await app.inject({ method: 'POST', url: '/api/collections', payload: { name: 'Take in 2', type: 'manual' } })).json().id as number;
    const timed = (await app.inject({ method: 'POST', url: `/api/frames/${c.id}/assignments`, payload: { collectionId, schedule: cron('0 19 * * *') } })).json().assignment;
    const own = Date.now() + 5 * HOUR;
    await app.inject({ method: 'PATCH', url: `/api/assignments/${timed.id}`, payload: { enabled: false, until: own } });
    const find = (id: number) => getAssignments(db, c.id).find((a) => a.id === id)!;
    // With no end: it no longer resumes by itself.
    await pause(c.id, null);
    expect(find(timed.id)).toMatchObject({ enabled: false, pausedUntil: null, pausedWithCanvas: true });
    await resume(c.id);
    expect(find(timed.id).enabled).toBe(true);
    // Until a set time: its own later end is kept.
    await app.inject({ method: 'PATCH', url: `/api/assignments/${timed.id}`, payload: { enabled: false, until: own } });
    await pause(c.id, Date.now() + HOUR);
    expect(find(timed.id)).toMatchObject({ pausedUntil: own, pausedWithCanvas: true });
  });

  it('a schedule resumed on its own is no longer tied to the Canvas pause', async () => {
    const c = await pullCanvas('Untie');
    await pause(c.id, null);
    await app.inject({ method: 'PATCH', url: `/api/assignments/${c.assignmentId}`, payload: { enabled: true } });
    await app.inject({ method: 'PATCH', url: `/api/assignments/${c.assignmentId}`, payload: { enabled: false } });
    expect(getAssignments(db, c.id)[0]).toMatchObject({ enabled: false, pausedWithCanvas: false });
    expect((await app.inject({ url: `/api/frames/${c.id}` })).json()).toMatchObject({ paused: false });
    await resume(c.id);
    expect(getAssignments(db, c.id)[0].enabled).toBe(false);
  });

  it('is an everyday action, not an admin one', () => {
    expect(adminOnly('PUT', '/api/frames/3/pause')).toBe(false);
    expect(adminOnly('DELETE', '/api/frames/pause')).toBe(false);
  });

  it('keeps a pull Canvas on its picture and wakes it when the pause ends', async () => {
    const c = await pullCanvas('Party');
    const until = Date.now() + 5 * HOUR;
    await pause(c.id, until);
    setNext(c.assignmentId, Date.now() - 1000); // the schedule is due
    expect((await c.poll()).action).toBe('none');
    expect(getAssignments(db, c.id)[0].lastChange).toBeNull();
    // Its schedule shows the pause, and the Canvas comes back for the first change after it.
    expect(getAssignments(db, c.id)[0]).toMatchObject({ enabled: false, pausedUntil: until });
    expect(getFrame(db, c.id).nextWake).toBeLessThanOrEqual(projectionAfter(until));
  });

  it('still shows a photo sent by hand', async () => {
    const c = await pullCanvas('By hand');
    await pause(c.id, Date.now() + 5 * HOUR);
    db.update(schema.frames).set({ pendingImageId: c.red }).where(eq(schema.frames.id, c.id)).run();
    expect((await c.poll()).action).toBe('show');
    expect(getAssignments(db, c.id)[0].lastChange).toBeNull(); // not a scheduled change
  });

  it('counts a change that fell due meanwhile again from the moment it is resumed', async () => {
    const c = await pullCanvas('Resume');
    await pause(c.id, Date.now() + 5 * HOUR);
    setNext(c.assignmentId, Date.now() - HOUR);
    await resume(c.id);
    const next = getAssignments(db, c.id)[0].nextChange!;
    expect(next).toBeGreaterThan(Date.now()); // the next 07:00, not right away
    expect(new Date(next).getHours()).toBe(7);
    expect((await c.poll()).action).toBe('none');
  });

  it('ends by itself when its time has come', async () => {
    const c = await pullCanvas('Expired');
    await pause(c.id, Date.now() + HOUR);
    setNext(c.assignmentId, Date.now() - 1000);
    // An hour later the scheduler sees the pause is over.
    const later = new Date(Date.now() + HOUR + 60_000);
    await tick(ctx, later);
    expect(getAssignments(db, c.id)[0]).toMatchObject({ enabled: true, pausedUntil: null });
    expect(getAssignments(db, c.id)[0].nextChange).toBeGreaterThan(later.getTime());
  });

  it('also ends on the first visit of a pull Canvas after its time', async () => {
    const c = await pullCanvas('Visit');
    await pause(c.id, Date.now() + HOUR);
    db.update(schema.assignments).set({ pausedUntil: Date.now() - 1000 }).where(eq(schema.assignments.id, c.assignmentId)).run();
    await c.poll();
    expect(getAssignments(db, c.id)[0]).toMatchObject({ enabled: true, pausedUntil: null });
  });

  it('leaves alone a schedule kept aside by hand, when pausing and when resuming', async () => {
    const c = await pullCanvas('Aside');
    const collectionId = (await app.inject({ method: 'POST', url: '/api/collections', payload: { name: 'Aside 2', type: 'manual' } })).json().id as number;
    const aside = (await app.inject({ method: 'POST', url: `/api/frames/${c.id}/assignments`, payload: { collectionId, schedule: cron('0 19 * * *') } })).json().assignment;
    await app.inject({ method: 'PATCH', url: `/api/assignments/${aside.id}`, payload: { enabled: false } });
    const until = Date.now() + HOUR;
    expect((await pause(c.id, until)).json().pausedUntil).toBe(until); // nothing runs any more
    const find = (id: number) => getAssignments(db, c.id).find((a) => a.id === id)!;
    expect(find(aside.id).pausedUntil).toBeNull();
    await resume(c.id);
    expect(find(c.assignmentId).enabled).toBe(true);
    expect(find(aside.id).enabled).toBe(false);
  });

  it('is not paused while one of its schedules runs', async () => {
    const c = await pullCanvas('Running');
    expect((await app.inject({ url: `/api/frames/${c.id}` })).json().pausedUntil).toBeNull();
  });

  it('lists no change in the week overview before the pause ends', async () => {
    const c = await pullCanvas('Overview');
    const now = new Date();
    const until = now.getTime() + 3 * 24 * HOUR;
    await pause(c.id, until);
    setNext(c.assignmentId, now.getTime() - 1000);
    const items = overview(db, c.id, 7, now).flatMap((d) => d.items);
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((it) => it.at >= until && !it.pending)).toBe(true);
  });
});

describe('pausing every Canvas', () => {
  it('pauses and resumes them all at once', async () => {
    const ids = [(await pullCanvas('All 1')).id, (await pullCanvas('All 2')).id];
    const until = Date.now() + 24 * HOUR;
    const paused = (await app.inject({ method: 'PUT', url: '/api/frames/pause', payload: { until } })).json<{ id: number; pausedUntil: number | null }[]>();
    // (Canvases paused earlier keep their own end: only running schedules are paused.)
    expect(paused.filter((f) => ids.includes(f.id)).map((f) => f.pausedUntil)).toEqual([until, until]);
    const resumed = (await app.inject({ method: 'DELETE', url: '/api/frames/pause' })).json<{ frames: { pausedUntil: number | null }[] }>();
    expect(resumed.frames.every((f) => f.pausedUntil === null)).toBe(true);
  });
});

describe('pausing every schedule', () => {
  it('pauses them all, and resumes all but one that would clash with a running one', async () => {
    const c = await pullCanvas('Plans');
    const collectionId = (await app.inject({ method: 'POST', url: '/api/collections', payload: { name: 'Plans clash', type: 'manual' } })).json().id as number;
    const other = (await app.inject({ method: 'POST', url: `/api/frames/${c.id}/assignments`, payload: { collectionId, schedule: cron('0 19 * * *') } })).json().assignment;
    expect((await app.inject({ method: 'POST', url: '/api/assignments/pause-all' })).statusCode).toBe(200);
    expect(getAssignments(db, c.id).every((a) => !a.enabled)).toBe(true);
    // While paused, the second one is moved to the minute of the first: they can't both run.
    db.update(schema.assignments).set({ schedule: cron('0 7 * * *') }).where(eq(schema.assignments.id, other.id)).run();
    const res = (await app.inject({ method: 'POST', url: '/api/assignments/resume-all' })).json<{ resumed: number; skipped: string[] }>();
    expect(res.skipped).toEqual(['Plans clash']);
    const after = getAssignments(db, c.id);
    expect(after.find((a) => a.id === c.assignmentId)!.enabled).toBe(true);
    expect(after.find((a) => a.id === other.id)!.enabled).toBe(false);
    expect(res.resumed).toBeGreaterThan(0);
  });
});

describe('pausing a schedule for a while', () => {
  const patch = (id: number, body: object) => app.inject({ method: 'PATCH', url: `/api/assignments/${id}`, payload: body });

  it('takes an end, or none, and clears it when resumed by hand', async () => {
    const c = await pullCanvas('Plan timed');
    expect((await patch(c.assignmentId, { enabled: false, until: Date.now() - 1000 })).statusCode).toBe(400);
    const until = Date.now() + 2 * HOUR;
    expect((await patch(c.assignmentId, { enabled: false, until })).json()).toMatchObject({ enabled: false, pausedUntil: until });
    expect((await patch(c.assignmentId, { enabled: true })).json()).toMatchObject({ enabled: true, pausedUntil: null });
    expect((await patch(c.assignmentId, { enabled: false })).json()).toMatchObject({ enabled: false, pausedUntil: null });
  });

  it('resumes by itself when its time has come, counting from then', async () => {
    const c = await pullCanvas('Plan expires');
    await patch(c.assignmentId, { enabled: false, until: Date.now() + HOUR });
    setNext(c.assignmentId, Date.now() - 1000);
    const later = new Date(Date.now() + HOUR + 60_000);
    await tick(ctx, later);
    const a = getAssignments(db, c.id)[0];
    expect(a).toMatchObject({ enabled: true, pausedUntil: null });
    expect(a.nextChange).toBeGreaterThan(later.getTime());
  });

  it('stays paused when it would clash with a schedule started meanwhile', async () => {
    const c = await pullCanvas('Plan kept');
    await patch(c.assignmentId, { enabled: false, until: Date.now() + HOUR });
    const collectionId = (await app.inject({ method: 'POST', url: '/api/collections', payload: { name: 'Plan kept 2', type: 'manual' } })).json().id as number;
    await app.inject({ method: 'POST', url: `/api/frames/${c.id}/assignments`, payload: { collectionId, schedule: cron('0 7 * * *') } });
    await tick(ctx, new Date(Date.now() + HOUR + 60_000));
    expect(getAssignments(db, c.id)[0]).toMatchObject({ enabled: false, pausedUntil: null });
  });

  it('wakes a pull Canvas for its first change after the pause, and lists it in the overview', async () => {
    const c = await pullCanvas('Plan wake');
    const until = Date.now() + 2 * 24 * HOUR;
    await patch(c.assignmentId, { enabled: false, until });
    await c.poll();
    const first = projectionAfter(until);
    expect(getFrame(db, c.id).nextWake).toBeLessThanOrEqual(first);
    const items = overview(db, c.id, 7).flatMap((d) => d.items);
    expect(items.length).toBeGreaterThan(0);
    expect(items[0].at).toBeGreaterThanOrEqual(until);
  });

  it('pause all leaves alone a schedule already paused by hand', async () => {
    const c = await pullCanvas('Plan aside');
    await patch(c.assignmentId, { enabled: false });
    await app.inject({ method: 'POST', url: '/api/assignments/pause-all', payload: { until: Date.now() + HOUR } });
    expect(getAssignments(db, c.id)[0].pausedUntil).toBeNull();
  });
});

/** The next 07:00 after a time (the schedules of `pullCanvas` change daily at 07:00). */
function projectionAfter(t: number) {
  const d = new Date(t);
  d.setHours(7, 0, 0, 0);
  if (d.getTime() <= t) d.setDate(d.getDate() + 1);
  return d.getTime();
}
