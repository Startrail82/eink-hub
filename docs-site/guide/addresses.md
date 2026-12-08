# Hub addresses

The hub has up to two addresses, both set in **Settings** (or as environment variables): one for the frames, one for you. How to get an address you can open from anywhere is in [Accessing the hub](/guide/access).

## Local URL (`LOCAL_URL`)

The address frames on your LAN use to reach the hub, e.g. `http://192.168.1.10:8080`. It is needed by every frame that downloads pictures by itself: BLOOMIN8 in pull mode, TRMNL firmware and DIY frames.

When it is not set, the hub guesses it from the address you browse it at (except a Tailscale `*.ts.net` one), or from the machine's LAN IP. It can't be `localhost`: the frame must be able to reach it. `PUBLIC_URL` is still accepted as its old name.

## External URL (`EXTERNAL_URL`)

Optional. The address people use to open the hub from outside, through a [reverse proxy or Tailscale](/guide/access#from-anywhere-privately), e.g. `https://hub.example.com`.

The QR code on the welcome picture opens it (otherwise the local URL).

When Tailscale runs inside the container, as with [Unraid's Tailscale integration](/guide/access#with-unraid), the hub detects the address Tailscale Serve gives it and uses it while this setting is empty. **Settings** shows it greyed out in the field; type another address there only to override it.

## What each path is for

Nothing has to be reachable from the internet. If you ever do expose the hub, this is what each path does and how it's protected:

| Path | Used by | Auth |
| --- | --- | --- |
| `/` and `/api/*` | The web UI | Admin password (session cookie) |
| `/u/img/<token>/<file>` | Picture downloads (pull frames) | Unguessable per-frame token in the URL |
| `/eink_pull`, `/eink_signal` | BLOOMIN8 scheduled pull | `X-Access-Token` header |
| `/of/v1/*` | DIY frames (Open Frame) | `Authorization: Bearer <token>` |
| `/api/setup`, `/api/display`, `/api/log` | TRMNL firmware | `ID` (MAC) / `Access-Token` headers |

The [API](/api/) section describes them in detail: the [device endpoints](/api/#device-endpoints-stable) and the [management endpoints](/api/#management-endpoints) of the web UI.

Frames only need the device paths, and only on the LAN. The web UI should never be on the public internet without a VPN or an authenticating proxy in front.
