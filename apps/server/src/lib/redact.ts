import type { FastifyRequest } from 'fastify';

/**
 * Paths whose first segment after the prefix is a secret: a frame's token (`/u/img/…`, the Virtual
 * frame's kiosk link `/v/…`) or an image-link token (`/v/img/…`). Logs are shown in the app and
 * exported with bug reports, so the secret is replaced before anything is written.
 */
const SECRET_PATH = /^\/(v\/img|u\/img|v)\/[^/?#]+/;

export const redactUrl = (url: string) => url.replace(SECRET_PATH, '/$1/<token>');

/** Fastify's request log line, with the secret part of the URL hidden. */
export function logRequest(req: FastifyRequest) {
  return {
    method: req.method,
    url: redactUrl(req.url),
    host: req.host,
    remoteAddress: req.ip,
    remotePort: req.socket?.remotePort,
  };
}
