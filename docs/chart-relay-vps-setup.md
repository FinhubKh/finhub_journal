# Chart relay: VPS setup (for the person hosting it)

Purpose: a small always-on Node service that keeps ONE connection to the market-data provider
(AllTick) and fans live ticks out to browsers running the Finhub Desk chart. The provider
token lives only on this server, never in the browser.

Status: relay application code lives in `finhubkh-chart-relay/` (see that README).

**Live deployment (Dec 2026):** GCP **Cloud Run** `finhubkh-chart-relay` in `asia-southeast1`
(project `project-ea5b541d-4e8a-4905-be8`). Public `https://relay.finhubkh.com` via Cloudflare
Worker `finhubkh-relay-proxy` → Cloud Run. Token in Secret Manager `alltick-token`.

The Ubuntu/Caddy sections below remain a valid alternate to Cloud Run.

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
ALLOWED_ORIGINS=https://desk.finhubkh.com,https://journal.finhubkh.com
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

## 9. Deploy the app code
```bash
# on the VPS, as a sudo user — example rsync from your laptop:
# rsync -avz --delete finhubkh-chart-relay/ chartrelay@relay.finhubkh.com:/home/chartrelay/relay/
sudo -u chartrelay bash -lc 'cd /home/chartrelay/relay && npm ci --omit=dev'
# put ALLTICK_TOKEN in /etc/chart-relay.env, then:
sudo systemctl restart chart-relay
curl -sS http://127.0.0.1:8787/health
```

## 10. Still needed before live market data
- AllTick API token in `/etc/chart-relay.env` (`MOCK_UPSTREAM=0`).
- DNS + Caddy for `relay.finhubkh.com` (sections 1 and 4).
- Journal env: `VITE_CHART_RELAY_URL=wss://relay.finhubkh.com/ws`.
