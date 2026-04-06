# Clawdius Connector

Local subscriber-side connector for Clawdius.

## Current MVP capabilities
- loads config from environment
- validates required settings
- performs HTTP registration to hosted bridge
- emits periodic HTTP heartbeats
- polls hosted bridge for work
- validates inbound request envelopes
- dispatches supported request types
- forwards supported sync requests to local OpenClaw
- submits result envelopes back to hosted bridge
- returns normalized sync / async / error response shapes

## Environment variables
- `CLAWDIUS_TENANT_ID`
- `CLAWDIUS_CONNECTOR_ID`
- `CLAWDIUS_BRIDGE_URL`
- `CLAWDIUS_CONNECTOR_SECRET` (optional bootstrap/override path for a connector-scoped secret; if set, the connector will persist it locally for future runs)
- `CLAWDIUS_ENROLLMENT_CODE` (optional bootstrap alternative; used only when `CLAWDIUS_CONNECTOR_SECRET` is not already set and no persisted secret is available)
- `CLAWDIUS_CONNECTOR_SECRET_STORE` (optional: `auto`, `keychain`, `file`, or `none`; defaults to `auto`)
- `CLAWDIUS_CONNECTOR_SECRET_PATH` (optional file-store override path; used when the resolved store is `file`)
- `OPENCLAW_LOCAL_URL` (optional, defaults to `http://127.0.0.1:18789`)
- `CLAWDIUS_HEARTBEAT_MS` (optional)

`auto` prefers the macOS Keychain on Darwin hosts and otherwise uses a local file store under `~/.config/clawdius/connectors/<tenant>/<connector>.json` (or `XDG_CONFIG_HOME` when set). File-store entries are written with `0700` directory permissions and `0600` file permissions.

## Expected bridge endpoints
- `POST /onboard/connectors`
- `POST /onboard/connectors/revoke`
- `POST /v1/connectors/enroll`
- `POST /v1/connectors/register`
- `POST /v1/connectors/heartbeat`
- `POST /v1/connectors/poll`
- `POST /v1/connectors/result`

## Local OpenClaw endpoint
Current forwarding target:
- `POST /hooks/clawdius`

## Supported request types
- `assistant.text.sync`
- `assistant.text.async`

## Notes
- async requests currently return accepted status only
- polling is a simple first transport and can be replaced later
- local forwarding assumes the `/hooks/clawdius` contract already exists
- hosted bridge auth uses a per-connector secret issued from a one-time enrollment code
- newly enrolled secrets can be persisted locally so operators do not need to keep exporting them as environment variables after first bootstrap
- connector secret refresh / rotation is not implemented yet; operators still need to reprovision when the hosted bridge rotates or revokes the credential
- dev connector endpoints should stay disabled unless explicitly enabled in a development environment
- bridge auth failures return structured JSON errors with codes such as `UNAUTHENTICATED`, `CONNECTOR_REVOKED`, and `CREDENTIAL_EXPIRED`
- the connector exits on terminal bridge auth failures (`CONNECTOR_REVOKED`, `CREDENTIAL_EXPIRED`) instead of continuing to poll

## Validation and tests
- request envelope validation lives in `src/requestSchema.js`
- run unit tests with:

```bash
npm test
```
