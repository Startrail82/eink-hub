import { catalogues, tr, type Lang, type MsgKey, type MsgVars } from '../i18n.js';

/** Outside services whose failures get their own record in Settings > Logs. */
export type Service = 'immich' | 'canvas' | 'switchbot' | 'ai' | 'weather' | 'apod' | 'commons' | 'unsplash' | 'gphotos' | 'notifications';

/** What the user reads: a message key and its variables, translated when shown. */
export interface Translation {
  key: MsgKey;
  vars?: MsgVars;
}

/**
 * A failure of an outside service. `message` is the technical text (English, with the status and
 * body), kept as a detail for troubleshooting; `key` and `vars`, when set, give the message the user
 * reads, in their language. Without a key the technical text is all there is.
 */
export class ServiceError extends Error {
  readonly key?: MsgKey;
  readonly vars?: MsgVars;

  constructor(
    readonly service: Service,
    message: string,
    t?: Translation,
  ) {
    super(message);
    this.key = t?.key;
    this.vars = t?.vars;
  }
}

/** Why a request to `name` could not be made at all: no answer in time, or no connection. */
export function networkFailure(name: string, err: unknown): Translation {
  const e = err as Error | undefined;
  return { key: e?.name === 'TimeoutError' ? 'service_timeout' : 'service_unreachable', vars: { service: name } };
}

/** What an HTTP error status from `name` means for the user. */
export function httpFailure(name: string, status: number): Translation {
  if (status === 401 || status === 403) return { key: 'service_auth', vars: { service: name } };
  if (status === 404) return { key: 'service_not_found', vars: { service: name } };
  return { key: 'service_http', vars: { service: name, status } };
}

/** An answer that is not what the service should send (not JSON, no image, no forecast). */
export const badAnswer = (name: string): Translation => ({ key: 'service_bad_answer', vars: { service: name } });

/** The message for the user: translated when the error has a key, else its own text. */
export function userMessage(lang: Lang, err: unknown): string {
  if (err instanceof ServiceError && err.key) return tr(lang, err.key, err.vars);
  return (err as Error)?.message ?? String(err);
}

/** The technical text, when it says more than the translated message (else undefined). */
export function errorDetail(err: unknown): string | undefined {
  return err instanceof ServiceError && err.key ? err.message : undefined;
}

/** `{ error, detail }` for an API answer: the message in `lang`, and the technical text when there is one. */
export function errorBody(lang: Lang, err: unknown): { error: string; detail?: string } {
  const detail = errorDetail(err);
  return { error: userMessage(lang, err), ...(detail ? { detail } : {}) };
}

/**
 * A failure kept to be shown later (a collection's last sync): JSON with the key, variables and
 * technical text, so it is translated in the language of whoever looks at it. Plain text when the
 * error has no key.
 */
export function storeError(err: unknown): string {
  if (err instanceof ServiceError && err.key) return JSON.stringify({ key: err.key, vars: err.vars ?? {}, detail: err.message });
  return (err as Error)?.message ?? String(err);
}

/** Reads what `storeError` kept. Older rows hold plain text and come back as they are. */
export function readStoredError(lang: Lang, stored: string | null): { error: string; detail?: string } | null {
  if (!stored) return null;
  let o: { key?: MsgKey; vars?: MsgVars; detail?: string } | null = null;
  try {
    if (stored.startsWith('{')) o = JSON.parse(stored);
  } catch {
    /* plain text that starts with a brace */
  }
  if (!o) return { error: stored };
  // A key that a later version dropped falls back to the technical text.
  if (o.key && o.key in catalogues.en) return { error: tr(lang, o.key, o.vars ?? {}), ...(o.detail ? { detail: o.detail } : {}) };
  return { error: o.detail ?? stored };
}
