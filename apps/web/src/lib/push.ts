import { api } from './api';

/** The user (or the browser) refused the notification permission. */
export class PushDeniedError extends Error {
  constructor() {
    super('permission denied');
    this.name = 'PushDeniedError';
  }
}

export type PushSupport = 'ok' | 'insecure' | 'ios-install' | 'unsupported';

export function pushSupport(): PushSupport {
  if (!window.isSecureContext) return 'insecure';
  const ios =
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  // iOS only allows web push from an installed home-screen app.
  if (ios && !window.matchMedia('(display-mode: standalone)').matches) return 'ios-install';
  if (!('PushManager' in window) || !('serviceWorker' in navigator)) return 'unsupported';
  return 'ok';
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}

// applicationServerKey wants bytes, the server hands out base64url.
function keyToBytes(key: string): Uint8Array<ArrayBuffer> {
  const b64 = key.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(key.length / 4) * 4, '=');
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

export async function subscribePush(): Promise<void> {
  if ((await Notification.requestPermission()) !== 'granted') throw new PushDeniedError();
  const { publicKey } = await api.get<{ publicKey: string }>('/api/push/key');
  const reg = await navigator.serviceWorker.ready;
  const key = keyToBytes(publicKey);
  let sub = await reg.pushManager.getSubscription();
  // A subscription made for another VAPID key (the hub's keys changed) can never receive: start over.
  const old = sub?.options.applicationServerKey;
  if (sub && old && !sameBytes(new Uint8Array(old), key)) {
    await sub.unsubscribe();
    sub = null;
  }
  sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await api.post('/api/push/subscribe', sub.toJSON());
}

export async function unsubscribePush(): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  await api.del('/api/push/subscribe', { endpoint: sub.endpoint });
  await sub.unsubscribe();
}
