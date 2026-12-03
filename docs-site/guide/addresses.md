# Hub addresses

The hub has up to two addresses, both set in **Settings** (or as environment variables).

## Local URL (`LOCAL_URL`)

The address frames on your LAN use to reach the hub, e.g. `http://192.168.1.10:8080`. It is needed by every frame that downloads pictures by itself: BLOOMIN8 in pull mode, TRMNL firmware and DIY frames.

When it is not set, the hub guesses it from the address you browse it at (except a Tailscale `*.ts.net` one), or from the machine's LAN IP. It can't be `localhost`: the frame must be able to reach it. `PUBLIC_URL` is still accepted as its old name.

## External URL (`EXTERNAL_URL`)

Optional. The address people use to open the hub from outside, through a reverse proxy or Tailscale, e.g. `https://hub.example.com`.

The QR code on the welcome picture opens it (otherwise the local URL).

When Tailscale runs inside the container, as with [Unraid's Tailscale integration](/guide/unraid#tailscale), the hub detects the address Tailscale Serve gives it and uses it while this setting is empty.

## Local, remote, or exposed

The hub is designed to **run only on your local network**. That's enough for every frame: BLOOMIN8, TRMNL and DIY frames talk to it over your LAN, and the hub uploads pictures to [SwitchBot](/devices/switchbot)'s cloud itself. Nothing has to be reachable from the internet.

From there, pick only what you need:

### 1. Local only (default)

Open `http://<server-ip>:8080` from home. Nothing to set up, nothing exposed.

### 2. Reach the UI from outside, privately

To manage your frames from your phone while away, put the hub behind something that only **you** can reach:

- **[Tailscale Serve](https://tailscale.com/kb/1312/serve)**: `tailscale serve --bg 8080` publishes the hub as `https://<machine>.<tailnet>.ts.net` to the devices in your tailnet only. You also get https, which the phone's Bluetooth wake needs.
- **A reverse proxy on your LAN or VPN** (Caddy, Nginx Proxy Manager, Traefik…) with a certificate.

Set that address as the **external URL** so the QR code on the frames opens it. The hub still isn't on the public internet.

### What each path is for

If you ever do expose the hub, this is what each path does and how it's protected:

| Path | Used by | Auth |
| --- | --- | --- |
| `/` and `/api/*` | The web UI | Admin password (session cookie) |
| `/u/img/<token>/<file>` | Picture downloads (pull frames) | Unguessable per-frame token in the URL |
| `/eink_pull`, `/eink_signal` | BLOOMIN8 scheduled pull | `X-Access-Token` header |
| `/of/v1/*` | DIY frames (Open Frame) | `Authorization: Bearer <token>` |
| `/api/setup`, `/api/display`, `/api/log` | TRMNL firmware | `ID` (MAC) / `Access-Token` headers |

Frames only need the device paths, and only on the LAN. The web UI should never be on the public internet without a VPN or an authenticating proxy in front.
