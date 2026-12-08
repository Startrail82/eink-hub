# Accessing the hub

The hub is designed to **run only on your local network**. That's enough for every frame: BLOOMIN8, TRMNL and DIY frames talk to it over your LAN, and the hub uploads pictures to [SwitchBot](/devices/switchbot)'s cloud itself. Nothing has to be reachable from the internet.

This page is about how **you** open it: from a computer or phone at home, or privately from anywhere.

## At home

### From a computer

Open `http://<server-ip>:8080` in any browser, for example `http://192.168.1.10:8080`. Nothing to set up, nothing exposed.

### From a phone

Open the same address in the phone's browser. The hub works as an app too: use **Add to Home screen** (Chrome on Android) or **Share → Add to Home Screen** (Safari on iPhone) to get an icon that opens it full screen.

Some things need the hub opened over **https**: waking a frame with the phone's Bluetooth ([Bluetooth wake](/guide/bluetooth)) and **Use my location** under **Settings → Location**. A plain `http://192.168.x.x:8080` address hides them. Use one of the options below to get an https address, even if you only use it at home.

## From anywhere, privately

To manage your frames from your phone while away, put the hub behind something that only **you** can reach. Then set that address as the [external URL](/guide/addresses#external-url-external-url), so the QR code on the frames opens it. The hub still isn't on the public internet.

### Tailscale

[Tailscale](https://tailscale.com) puts your devices in a private network (your *tailnet*). With **Tailscale Serve** the hub gets an https address such as `https://eink-hub.<your-tailnet>.ts.net` that only the devices in your tailnet can open. In your Tailscale account, **MagicDNS** and **HTTPS** must be on.

#### With Docker

Install Tailscale on the machine that runs the container, log in, and publish the hub's port:

```bash
tailscale serve --bg 8080
```

The hub is now at `https://<machine>.<your-tailnet>.ts.net`. Put that address in **Settings → External URL** (or `EXTERNAL_URL` in `.env`).

Frames keep talking to the hub over your LAN through `LOCAL_URL`. Tailscale is only for you.

#### With Unraid

Unraid 7 integrates [Tailscale](https://docs.unraid.net/go/tailscale-docker/) with Docker containers, and the hub works with it.

1. Install the **Tailscale** plugin from Apps and log in.
2. Edit the **eink-hub** container and turn on **Use Tailscale**. Set the hostname (e.g. `eink-hub`), **Serve** on port `8080`, and the state directory to `/data/.tailscale_state` so it is kept across updates.
3. Click **Apply**. The first time, open the container's logs and follow the login link to add it to your tailnet.
4. Open `https://eink-hub.<your-tailnet>.ts.net`.

Here the hub detects that address by itself and uses it as its external URL: the QR code on the frames opens it. **Settings** shows it greyed out in the field; type another address there only if you want to override it.

::: warning Funnel publishes the whole hub
Tailscale **Funnel** (an option in Unraid's integration too) makes the whole hub public on the internet, admin page included. No frame needs that, SwitchBot included: keep **Serve**.
:::

### Reverse proxy

If you already run a reverse proxy on your LAN or behind a VPN (Caddy, Nginx Proxy Manager, Traefik…), point a host name with a certificate at `http://<server-ip>:8080`, for example `https://hub.example.com`, and set it as the external URL.

Keep it reachable only from your LAN or VPN. The web UI should never be on the public internet without a VPN or an authenticating proxy in front. If you do expose it, [what each path is for](/guide/addresses#what-each-path-is-for) lists what is behind each one and how it is protected.

## Hub addresses

The local URL (for frames) and the external URL (for you) are explained in [Hub addresses](/guide/addresses).
