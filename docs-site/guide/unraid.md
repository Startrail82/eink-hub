# Unraid

E-Ink Hub is in Unraid's **Community Applications** (CA), so you can install it from the **Apps** tab without writing a compose file.

## Install

1. In Unraid, open **Apps** and search for **eink-hub**.
2. Click **Install** and fill in:
   - **LOCAL_URL**: your Unraid server's LAN address and the port, e.g. `http://192.168.1.10:8080`. Frames use it to reach the hub, and **Search the network** scans its subnet.
   - Optionally **ADMIN_PASSWORD** and your **Immich** address and API key (both can also be set later in **Settings**).
3. Click **Apply**, then open the **WebUI** from the container's menu, choose an admin password and add your frames: see [Getting started](/guide/getting-started#add-a-frame).

Your data (database, photos and render cache) lives in `/mnt/user/appdata/eink-hub`.

To open the hub from your phone or from anywhere, with an https address, the template works with Unraid's Tailscale integration: see [Accessing the hub → Tailscale with Unraid](/guide/access#with-unraid).

## Network

The template uses **bridge** networking, which is enough: add frames by IP or with **Search the network**. To also find BLOOMIN8 frames by mDNS, set **Network Type** to `br0` (or your custom network) so the container gets its own LAN IP. Then use that IP in `LOCAL_URL`.

## Bluetooth wake

Unraid ships without BlueZ, the Linux Bluetooth service the hub uses, so the server's Bluetooth cannot wake frames out of the box. Wake them **from your phone** instead, over the hub's https address, or install BlueZ yourself. See [Bluetooth wake on Unraid](/guide/bluetooth#unraid).

## Update

Unraid tells you when a new release is out: in the **Docker** tab click **Check for updates**, then **apply update** on the container. The template follows `:latest`, which is always the latest release. To pin a version, change **Repository** to e.g. `ghcr.io/yayitazale/eink-hub:v0.3.5`.

## Help

Ask in the [Unraid forum support thread](https://forums.unraid.net/topic/200820-support-yayitazale-eink-hub/), or open an issue on [GitHub](https://github.com/yayitazale/eink-hub/issues).
