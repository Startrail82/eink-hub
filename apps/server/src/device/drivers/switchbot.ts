import crypto from 'node:crypto';
import type { Frame, FrameConfig } from '../../db/schema.js';
import { HttpError } from '../../lib/context.js';
import type { Rendered } from '../../lib/images.js';
import { DeviceError } from '../client.js';
import { JPEG, type DeviceAction, type DriverLog, type FrameDriver } from './types.js';
import { badAnswer, httpFailure, networkFailure } from '../../lib/errors.js';

/**
 * SwitchBot AI Art Frame (and Art Frame 2) through the SwitchBot OpenAPI v1.1 cloud: SwitchBot
 * publishes no LAN API. The hub uploads the JPEG itself as base64, so nothing has to be public;
 * the cloud queues it and the frame shows it on its next check-in. 10 000 calls a day per account.
 * https://github.com/OpenWonderLabs/SwitchBotAPI/blob/main/devices/others/ai-art-frame-2.md
 */
export const SWITCHBOT_API = 'https://api.switch-bot.com/v1.1';
/** "AI Art Frame Luma" was the Art Frame 2's name before SwitchBot renamed it. */
export const ART_FRAME_TYPES = ['AI Art Frame', 'AI Art Frame 2', 'AI Art Frame Luma'];

/** Panel sizes per model, portrait-first like everything else in the hub. */
export const SWITCHBOT_SIZES = {
  '7.3': { width: 480, height: 800 },
  '13.3': { width: 1200, height: 1600 },
  '31.5': { width: 1440, height: 2560 },
} as const;
export type SwitchBotSize = keyof typeof SWITCHBOT_SIZES;

/** Business codes the cloud returns in the body when the frame (or its hub) can't be reached. */
const OFFLINE_CODES = new Set([161, 171]);
/** uploadImage: the frame's album is full. */
export const ALBUM_FULL = 402;
/** A 31.5" JPEG as base64 can pass 1 MB: give the upload more time than a status read. */
const UPLOAD_TIMEOUT = 60_000;

const offlineError = (message: string, status?: number) =>
  new DeviceError(message, true, status, { service: 'switchbot', t: { key: 'canvas_offline' } });

export interface SwitchBotStatus {
  battery?: number;
  /** What the frame shows now (a SwitchBot URL). */
  imageUrl?: string;
  version?: string;
  deviceType?: string;
  /** Art Frame 2: "online" or "offline". */
  onlineStatus?: string;
  /** 0 = static image, 1 = slideshow. */
  displayMode?: number;
}

export interface SwitchBotDevice {
  deviceId: string;
  deviceName: string;
  deviceType: string;
}

/** Headers for one call: HMAC-SHA256 of token + t + nonce with the secret, base64. */
export function signHeaders(token: string, secret: string, t = Date.now(), nonce: string = crypto.randomUUID()) {
  const sign = crypto.createHmac('sha256', secret).update(`${token}${t}${nonce}`).digest('base64');
  return { Authorization: token, sign, t: String(t), nonce, 'Content-Type': 'application/json; charset=utf8' };
}

export class SwitchBotApi {
  constructor(
    private token: string,
    private secret: string,
  ) {}

  async request<T>(method: 'GET' | 'POST', path: string, body?: unknown, timeoutMs = 15_000): Promise<T> {
    let res: Response;
    try {
      res = await fetch(SWITCHBOT_API + path, {
        method,
        headers: signHeaders(this.token, this.secret),
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      throw new DeviceError(`SwitchBot cloud unreachable: ${(err as Error).message}`, true, undefined, { service: 'switchbot', t: networkFailure('SwitchBot', err) });
    }
    const text = await res.text();
    if (!res.ok) throw new DeviceError(`SwitchBot ${method} ${path} → HTTP ${res.status}: ${text.slice(0, 200)}`, false, res.status, { service: 'switchbot', t: httpFailure('SwitchBot', res.status) });
    let json: { statusCode: number; message?: string; body: T };
    try {
      json = JSON.parse(text);
    } catch {
      throw new DeviceError(`SwitchBot ${path}: not JSON: ${text.slice(0, 200)}`, false, res.status, { service: 'switchbot', t: badAnswer('SwitchBot') });
    }
    if (json.statusCode !== 100) {
      const message = `SwitchBot ${path}: ${json.message ?? 'error'} (${json.statusCode})`;
      if (OFFLINE_CODES.has(json.statusCode)) throw offlineError(message, json.statusCode);
      throw new DeviceError(message, false, json.statusCode, {
        service: 'switchbot',
        t: { key: 'service_http', vars: { service: 'SwitchBot', status: json.statusCode } },
      });
    }
    return json.body;
  }

  async artFrames(): Promise<SwitchBotDevice[]> {
    const body = await this.request<{ deviceList: SwitchBotDevice[] }>('GET', '/devices');
    return (body.deviceList ?? []).filter((d) => ART_FRAME_TYPES.includes(d.deviceType));
  }

  status(deviceId: string) {
    return this.request<SwitchBotStatus>('GET', `/devices/${deviceId}/status`);
  }

  command<T = unknown>(deviceId: string, command: string, parameter: unknown = 'default', timeoutMs?: number) {
    return this.request<T>('POST', `/devices/${deviceId}/commands`, { commandType: 'command', command, parameter }, timeoutMs);
  }
}

export const SWITCHBOT_CAPABILITIES = {
  push: true,
  pull: false,
  deviceNext: true,
  sleep: false,
  reboot: false,
  identify: false,
  galleries: false,
  deviceSettings: false,
  pullToggle: false,
  bleWake: false,
};

export class SwitchBotDriver implements FrameDriver {
  readonly kind = 'switchbot' as const;
  readonly capabilities = SWITCHBOT_CAPABILITIES;
  readonly wakeModel = 'cloud' as const;
  readonly format = JPEG;
  readonly layout = 'as-hung' as const;
  private api: SwitchBotApi;
  private deviceId: string;

  constructor(
    private frame: Pick<Frame, 'config'> & Partial<Pick<Frame, 'id'>>,
    private log?: DriverLog,
  ) {
    const c: FrameConfig = frame.config ?? {};
    if (!c.token || !c.secret || !c.deviceId) throw new HttpError(400, 'switchbot_not_configured');
    this.api = new SwitchBotApi(c.token, c.secret);
    this.deviceId = c.deviceId;
  }

  async info() {
    const s = await this.api.status(this.deviceId);
    if (s.onlineStatus === 'offline') throw offlineError('SwitchBot: the frame is offline');
    return {
      battery: typeof s.battery === 'number' ? s.battery : null,
      firmware: s.version ?? null,
      lastInfo: s as Record<string, unknown>,
    } satisfies Partial<Frame>;
  }

  /**
   * Uploads the JPEG itself (base64). A full album loses its oldest picture, then one retry.
   * SwitchBot's answers are logged: its size and album limits are only known from real frames.
   */
  async show(r: Rendered) {
    const imageBase64 = r.buf.toString('base64');
    const upload = async () => {
      const answer = await this.api.command(this.deviceId, 'uploadImage', { imageBase64 }, UPLOAD_TIMEOUT);
      this.log?.info({ frame: this.frame.id, bytes: r.buf.length, base64Bytes: imageBase64.length, answer }, 'SwitchBot accepted the picture (uploadImage)');
    };
    try {
      await upload();
    } catch (err) {
      if (!(err instanceof DeviceError) || err.status !== ALBUM_FULL) throw err;
      const deleted = await this.api.command(this.deviceId, 'deleteImage', 'oldest');
      this.log?.info({ frame: this.frame.id, answer: deleted }, 'SwitchBot album full: deleted the oldest picture (deleteImage)');
      try {
        await upload();
      } catch (again) {
        if (!(again instanceof DeviceError) || again.status !== ALBUM_FULL) throw again;
        throw new DeviceError(again.message, false, ALBUM_FULL, { service: 'switchbot', t: { key: 'switchbot_album_full' } });
      }
    }
  }

  async action(a: DeviceAction) {
    if (a !== 'next') throw new DeviceError(`SwitchBot frames can't ${a}`, false, undefined, { service: 'switchbot', t: { key: 'unsupported_for_kind' } });
    await this.api.command(this.deviceId, 'next');
  }
}
