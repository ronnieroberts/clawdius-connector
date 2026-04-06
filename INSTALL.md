# Clawdius Connector — Installation Guide

The Clawdius connector is a lightweight daemon that runs on your OpenClaw host.
It polls the Clawdius cloud bridge for Alexa voice commands and executes them
against your local OpenClaw instance at `http://127.0.0.1:18789`.

---

## Prerequisites

- Node.js 18 or higher
- OpenClaw running locally (default: `http://127.0.0.1:18789`)
- A Clawdius account at [clawdius.com](https://clawdius.com) with an active subscription
- An enrollment code from your Clawdius dashboard

---

## Option A — Install as an OpenClaw Add-on (recommended)

```bash
# From your OpenClaw add-on directory:
openclaw addon install clawdius-connector

# Or from a local clone:
openclaw addon install /path/to/clawdius-connector
```

OpenClaw will read `openclaw-addon.json` and prompt you for configuration values.

---

## Option B — Standalone install

```bash
git clone https://github.com/ronnieroberts/Clawdius.git
cd Clawdius/connector
npm install
```

---

## First-Time Enrollment

1. Log in to [clawdius.com](https://clawdius.com) and go to **Dashboard → Connectors**
2. Click **Add Connector** to generate a one-time enrollment code
3. Run the enrollment script on your OpenClaw host:

```bash
CLAWDIUS_BRIDGE_URL=https://api.clawdius.com \
CLAWDIUS_ENROLLMENT_CODE=<paste-code-here> \
node scripts/enroll.js
```

This creates `.clawdius-credentials.json` with your connector ID and secret.

---

## Starting the Connector

Set environment variables and start:

```bash
export CLAWDIUS_TENANT_ID=<your-tenant-id>
export CLAWDIUS_BRIDGE_URL=https://api.clawdius.com
export CLAWDIUS_CONNECTOR_ID=<from .clawdius-credentials.json>
export CLAWDIUS_CONNECTOR_SECRET=<from .clawdius-credentials.json>

npm start
```

The connector will register, begin heartbeating, and poll for voice commands every 30 seconds.

---

## Running as a service (systemd)

```ini
[Unit]
Description=Clawdius Connector
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/clawdius-connector
EnvironmentFile=/opt/clawdius-connector/.env
ExecStart=/usr/bin/node src/index.js
Restart=on-failure
RestartSec=10

[Install]
WantedBy=multi-user.target
```

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| `Missing required environment variable` | Check all `CLAWDIUS_*` vars are set |
| `terminal connector auth failure` | Re-run `enroll.js` — your secret may have been rotated |
| `ECONNREFUSED 127.0.0.1:18789` | Ensure OpenClaw is running locally |
| Connector registered but commands not executing | Check OpenClaw logs; verify `OPENCLAW_LOCAL_URL` |

---

## Configuration Reference

| Variable | Required | Description |
|---|---|---|
| `CLAWDIUS_TENANT_ID` | Yes | Your tenant ID from the dashboard |
| `CLAWDIUS_BRIDGE_URL` | Yes | Cloud bridge URL (e.g. `https://api.clawdius.com`) |
| `CLAWDIUS_CONNECTOR_ID` | Yes (after enroll) | Assigned during enrollment |
| `CLAWDIUS_CONNECTOR_SECRET` | Yes (after enroll) | Assigned during enrollment |
| `CLAWDIUS_ENROLLMENT_CODE` | First run only | One-time code from dashboard |
| `OPENCLAW_LOCAL_URL` | No | Default: `http://127.0.0.1:18789` |
| `CLAWDIUS_HEARTBEAT_MS` | No | Default: `30000` |
