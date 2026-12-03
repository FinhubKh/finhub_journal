# Chart relay: VPS setup (for the person hosting it)

Purpose: a small always-on Node service that keeps ONE connection to the market-data provider
(AllTick) and fans live ticks out to browsers running the FinhubKH Journal chart. The provider
token lives only on this server, never in the browser.

Status: the relay application code is NOT written yet (needs the provider's API docs and a
token). This file covers only what can be prepared on the VPS now.

## 1. What we need from you (the VPS owner)
- A VPS with a public IP, Ubuntu 22.04/24.04 (or Debian 12), 1 vCPU / 1 GB RAM is enough.
- A DNS name pointing at it, e.g. `relay.finhubkh.com` (A record to the VPS IP). TLS is required:
  the site is https, so browsers only allow `wss://`.
- A non-root sudo user with SSH key login.
- Send back: the hostname, the SSH user, and confirmation that ports 80 and 443 are open.

## 2. Base setup (run as the sudo user)
```bash
sudo apt update && sudo apt -y upgrade
sudo apt -y install ufw git curl ca-certificates
sudo ufw allow OpenSSH && sudo ufw allow 80,443/tcp && sudo ufw enable
```

## 3. Node 22 and a service user
```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt -y install nodejs
sudo useradd --system --create-home --shell /usr/sbin/nologin chartrelay
node -v   # expect v22.x
```

## 4. Caddy (automatic HTTPS, reverse proxy to the relay on localhost:8787)
```bash
sudo apt -y install debian-keyring debian-archive-keyring apt-transport-https
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy.list
sudo apt update && sudo apt -y install caddy
```
`/etc/caddy/Caddyfile`:
```
relay.finhubkh.com {
    reverse_proxy 127.0.0.1:8787
}
```
```bash
sudo systemctl reload caddy
```
(Caddy proxies WebSocket upgrades automatically.)

## 5. Environment file (secrets stay here, never in git)
`/etc/chart-relay.env`, owner root, mode 600:
```
PORT=8787
HOST=127.0.0.1
ALLTICK_TOKEN=            # filled in once we have it
ALLOWED_ORIGINS=https://journal.finhubkh.com
```
```bash
sudo install -m 600 -o root -g root /dev/null /etc/chart-relay.env   # then edit it
```

## 6. systemd unit (used once the relay code is delivered)
`/etc/systemd/system/chart-relay.service`:
```
[Unit]
Description=FinhubKH chart relay
After=network-online.target
Wants=network-online.target

[Service]
User=chartrelay
WorkingDirectory=/home/chartrelay/relay
EnvironmentFile=/etc/chart-relay.env
ExecStart=/usr/bin/node server.mjs
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=strict
ReadWritePaths=/home/chartrelay
PrivateTmp=true

[Install]
WantedBy=multi-user.target
```
```bash
sudo systemctl daemon-reload
sudo systemctl enable chart-relay      # start it after the code is in place
journalctl -u chart-relay -f           # logs
```

## 7. Security rules
- Relay listens on 127.0.0.1 only; Caddy is the only public entry.
- Reject WebSocket connections whose `Origin` is not in `ALLOWED_ORIGINS`.
- The provider token never goes to the browser or into the git repo.
- Keep the VPS patched: `sudo apt -y install unattended-upgrades`.

## 8. Planned protocol (for reference; may change when the provider docs arrive)
Browser connects to `wss://relay.finhubkh.com/ws`, sends
`{"type":"subscribe","symbol":"XAUUSD"}`, receives
`{"type":"tick","symbol":"XAUUSD","price":2650.12,"ts":1764720000000}`.
The relay keeps one upstream connection and a symbol → subscribers map.

## 9. Still needed from the app owner before this can go live
- AllTick API token and the docs for its WebSocket/REST endpoints.
- Then: the relay code (`server.mjs`) is added to the repo and deployed to
  `/home/chartrelay/relay` on this VPS.
