# Production Deployment Guide — مَعرِض (`mo7na.com/image`)

This platform follows the **exact same production architecture** used for `mo7na.com/story` and `mo7na.com/video`: a unified **Node.js 24 + Express + SQLite (`node:sqlite` WAL) + Vite React** app mounted at **`https://mo7na.com/image/`**.

---

## 1. HostGator VPS Architecture (AlmaLinux 9 + Apache Virtualmin)

Runs cleanly side-by-side with `mo7na-story` (`127.0.0.1:4000`) and `mo7na-video` (`127.0.0.1:4001`):

- **App directory**: `/var/www/mo7na-image`
- **Persistent data**: `/var/www/mo7na-image/data/` (`marid.db` + `uploads/`, ignored by git)
- **Isolated Node 24 LTS**: `/usr/local/node24/bin/node`
- **Systemd service**: `mo7na-image.service` listening on **`127.0.0.1:4002`** with `BASE_PATH=/image`
- **Apache reverse proxy** (in both `:80` and `:443` VirtualHost blocks for `mo7na.com` in `/etc/httpd/conf/httpd.conf`):
  ```apache
  # BEGIN MO7NA_IMAGE_NODE_PROXY
  RewriteRule ^/image$ /image/ [R=301,L,QSA]
  ProxyPass /image/ http://127.0.0.1:4002/image/ nocanon
  ProxyPassReverse /image/ http://127.0.0.1:4002/image/
  # END MO7NA_IMAGE_NODE_PROXY
  ```
  - All other paths on `mo7na.com` (`/`, `/story`, `/video`, etc.) remain 100% untouched.

### Systemd Service File (`/etc/systemd/system/mo7na-image.service`)
```ini
[Unit]
Description=Mo7na Image Gallery Platform (mo7na.com/image)
After=network.target

[Service]
Type=simple
User=root
WorkingDirectory=/var/www/mo7na-image
EnvironmentFile=/var/www/mo7na-image/.env
Environment=PATH=/usr/local/node24/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin
ExecStart=/usr/local/node24/bin/npm start
Restart=always
RestartSec=3
StandardOutput=journal
StandardError=journal
SyslogIdentifier=mo7na-image

[Install]
WantedBy=multi-user.target
```

---

## 2. GitHub Actions Auto-Deployment

Pushing to `main` automatically runs [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml):
1. Runs `npm ci` and `BASE_PATH=/image npm run build` in GitHub Actions.
2. Connects to the VPS over SSH and runs `scripts/deploy-server.sh`:
   - Pulls latest `main`
   - Installs dependencies & builds production bundle with Node 24
   - Restarts `mo7na-image.service`
   - Verifies `http://127.0.0.1:4002/image/api/health` returns `"ok":true`

### Required GitHub Repository Secrets
Add these under **GitHub Repo → Settings → Secrets and variables → Actions**:
- `VPS_HOST`: `129.121.148.66`
- `VPS_USER`: `root`
- `VPS_SSH_KEY`: Private SSH key whose public key is in `/root/.ssh/authorized_keys`
- `VPS_PORT`: `22` (optional)
