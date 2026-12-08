# Docker

E-Ink Hub is a single Docker container (Node.js + SQLite) with a web UI. Any Linux machine, NAS or mini-PC that runs Docker will do. On Unraid, use the [Unraid](/guide/unraid) template instead.

## Install

```bash
mkdir eink-hub && cd eink-hub
curl -O https://raw.githubusercontent.com/yayitazale/eink-hub/main/docker-compose.yml
curl -o .env https://raw.githubusercontent.com/yayitazale/eink-hub/main/.env.example
# Edit .env: LOCAL_URL is this machine's LAN address, e.g. http://192.168.1.10:8080
docker compose up -d
```

This pulls `ghcr.io/yayitazale/eink-hub:latest`, the latest release. Your data (database, originals and render cache) lives in `./data`.

Open `http://<host>:8080`, choose an admin password and you're in. Then carry on with [Getting started](/guide/getting-started#add-a-frame). To open the hub from your phone or from outside your home, see [Accessing the hub](/guide/access).

## Networking

The compose file uses Docker's default **bridge networking**, publishing port 8080. **Search the network** finds BLOOMIN8 frames by scanning the subnet of your `LOCAL_URL`, so set it to this machine's LAN address. You can always add a frame by IP too. See [Hub addresses](/guide/addresses) for what `LOCAL_URL` is used for.

### mDNS discovery with host networking

Multicast (mDNS) doesn't cross Docker's bridge. To also discover frames by mDNS, use host networking (Linux hosts only; Docker Desktop on Windows/macOS doesn't support it): in `docker-compose.yml` uncomment `network_mode: host` and remove the `ports` section. The hub then listens directly on the host's port 8080.

### Bluetooth

To let the hub wake BLOOMIN8 frames with the host's Bluetooth, mount `/run/dbus` into the container. See [Bluetooth wake](/guide/bluetooth#setting-up-the-hub-linux).

## Update

```bash
docker compose pull && docker compose up -d
```

### Update check

When someone opens it, the hub checks whether there is a newer release (at most every couple of hours, from the list of versions published with these docs; a hub nobody opens never checks). When there is one, the sidebar (on a phone, the top bar and **Settings**) shows it with links to what's new and to its documentation. The version number at the bottom of the sidebar opens the changelog, next to links to these docs and to the source code. To turn the check off, set `UPDATE_CHECK_DISABLED=true` in `.env`.

### Image tags

| Image tag | What it is |
| --- | --- |
| `:latest` | The latest release (recommended) |
| `:vX.Y.Z` | A specific release, to pin a version |
