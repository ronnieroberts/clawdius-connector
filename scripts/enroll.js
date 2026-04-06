#!/usr/bin/env node
'use strict';

/**
 * connector/scripts/enroll.js
 *
 * First-time enrollment script. Reads CLAWDIUS_BRIDGE_URL and
 * CLAWDIUS_ENROLLMENT_CODE from the environment, calls the Clawdius
 * bridge /v1/connectors/enroll endpoint, and saves the returned
 * connectorId + secret to .clawdius-credentials.json.
 *
 * Usage:
 *   CLAWDIUS_BRIDGE_URL=https://api.clawdius.com \
 *   CLAWDIUS_ENROLLMENT_CODE=abc123 \
 *   node scripts/enroll.js
 */

const fs = require('fs');
const https = require('https');
const http = require('http');
const path = require('path');
const { URL } = require('url');

const CREDENTIALS_FILE = path.resolve(process.cwd(), '.clawdius-credentials.json');

function required(name) {
  const v = process.env[name];
  if (!v || !v.trim()) {
    console.error(`Error: $${name} is required`);
    process.exit(1);
  }
  return v.trim();
}

function postJson(urlStr, body) {
  return new Promise((resolve, reject) => {
    const parsed = new URL(urlStr);
    const data = JSON.stringify(body);
    const options = {
      hostname: parsed.hostname,
      port: parsed.port || (parsed.protocol === 'https:' ? 443 : 80),
      path: parsed.pathname + parsed.search,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Content-Length': Buffer.byteLength(data),
      },
    };
    const client = parsed.protocol === 'https:' ? https : http;
    const req = client.request(options, (res) => {
      let buf = '';
      res.on('data', (c) => { buf += c; });
      res.on('end', () => {
        try {
          const parsed = JSON.parse(buf);
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve(parsed);
          } else {
            reject(new Error(`HTTP ${res.statusCode}: ${parsed.error || buf}`));
          }
        } catch {
          reject(new Error(`Non-JSON response (${res.statusCode}): ${buf.slice(0, 120)}`));
        }
      });
    });
    req.on('error', reject);
    req.write(data);
    req.end();
  });
}

async function main() {
  const bridgeUrl = required('CLAWDIUS_BRIDGE_URL');
  const enrollmentCode = required('CLAWDIUS_ENROLLMENT_CODE');

  console.log('Enrolling connector with Clawdius cloud...');
  console.log(`  Bridge: ${bridgeUrl}`);

  let result;
  try {
    result = await postJson(`${bridgeUrl}/v1/connectors/enroll`, { enrollmentCode });
  } catch (err) {
    console.error(`Enrollment failed: ${err.message}`);
    process.exit(1);
  }

  if (!result.ok || !result.connectorId || !result.secret) {
    console.error(`Unexpected response: ${JSON.stringify(result)}`);
    process.exit(1);
  }

  const credentials = {
    connectorId: result.connectorId,
    secret: result.secret,
    enrolledAt: new Date().toISOString(),
  };

  fs.writeFileSync(CREDENTIALS_FILE, JSON.stringify(credentials, null, 2) + '\n');
  console.log(`\nEnrollment successful!`);
  console.log(`  Connector ID : ${credentials.connectorId}`);
  console.log(`  Credentials  : ${CREDENTIALS_FILE}`);
  console.log(`\nSet these env vars before starting the connector:`);
  console.log(`  CLAWDIUS_CONNECTOR_ID=${credentials.connectorId}`);
  console.log(`  CLAWDIUS_CONNECTOR_SECRET=<value from ${CREDENTIALS_FILE}>`);
}

main();
