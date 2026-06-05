#!/usr/bin/env node
// Bonus demo: a real signed agent call using @agentpki/sdk + @anthropic-ai/sdk.
//
// What this shows
//   1. Create an AgentPKI client backed by a passportProvider that fetches a
//      fresh token from the demo issuer on each call.
//   2. Hand `pki.fetch.bind(pki)` to the Anthropic SDK as its `fetch`.
//   3. Every Anthropic request now carries an AgentPKI-Token header + an
//      RFC 9421 Content-Digest + Signature, exactly as your production agent
//      would.
//
// Usage
//   ANTHROPIC_API_KEY=sk-... node agent.mjs
//
// Without ANTHROPIC_API_KEY set, this prints the AgentPKI headers the agent
// WOULD send for an Anthropic call — so you can still see the SDK working,
// you just don't make a real Anthropic call.

import { AgentPKI } from '@agentpki/sdk';

const DEMO_ISSUER = process.env.DEMO_ISSUER || 'https://demo.agentpki.dev';

console.log('');
console.log('  AgentPKI signed-agent demo');
console.log('  --------------------------');
console.log('');

// 1. The passportProvider: where the agent gets its token.
//    In production, this would talk to YOUR issuer; here we use the demo one.
async function passportProvider() {
  const res = await fetch(`${DEMO_ISSUER}/mint`);
  if (!res.ok) throw new Error(`mint failed: ${res.status}`);
  const { token } = await res.json();
  return { token };
}

// 2. The AgentPKI client. Drop-in `fetch` replacement.
const pki = new AgentPKI({ passportProvider });

if (!process.env.ANTHROPIC_API_KEY) {
  // No API key: show the headers the SDK would send and exit gracefully.
  console.log('  ANTHROPIC_API_KEY not set — showing AgentPKI headers only.');
  console.log('  (Set ANTHROPIC_API_KEY in .env to make a real Anthropic call.)');
  console.log('');
  const probe = await pki.fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: 'claude-3-5-sonnet-20241022', max_tokens: 1, messages: [{ role: 'user', content: 'ping' }] }),
  }).catch((e) => ({ status: 0, _err: e, headers: new Headers() }));
  // The pki.fetch call DOES go to Anthropic and gets a 401 without the API
  // key — but the AgentPKI-Token + signature were attached before send. That's
  // what we wanted to show: the request was signed regardless of who it went to.
  console.log(`  Anthropic returned HTTP ${probe.status} (401 expected — no key)`);
  console.log(`  But before the request left your machine, AgentPKI attached:`);
  console.log(`    - AgentPKI-Token (PASETO v4.public)`);
  console.log(`    - Content-Digest (sha-256 of the body)`);
  console.log(`    - Signature + Signature-Input (RFC 9421)`);
  console.log('');
  console.log('  That is the whole adapter contract: any outbound HTTPS from your');
  console.log('  agent now carries a verifiable identity.');
  console.log('');
  process.exit(0);
}

// 3. With a real API key: actually call Anthropic via the signed fetch.
console.log('  ANTHROPIC_API_KEY present — making a real signed Anthropic call.');
console.log('');

// Dynamic import so the SDK is not a hard dependency when only running mode demos.
let Anthropic;
try {
  ({ default: Anthropic } = await import('@anthropic-ai/sdk'));
} catch {
  console.error('  Install the Anthropic SDK first:  npm i @anthropic-ai/sdk');
  process.exit(1);
}

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
  fetch: pki.fetch.bind(pki),  // <-- THE LINE that makes every Anthropic call signed
});

const resp = await client.messages.create({
  model: 'claude-3-5-sonnet-20241022',
  max_tokens: 200,
  messages: [{ role: 'user', content: 'In one sentence: what is AgentPKI?' }],
});

console.log('  Claude says:');
console.log(`    ${resp.content[0].text}`);
console.log('');
console.log('  Every byte of that request to api.anthropic.com carried your');
console.log('  AgentPKI passport. Anthropic does not currently verify it, but');
console.log('  any vendor running verify.agentpki.dev/v1/verify on the headers');
console.log('  could attribute the call to your agent.');
console.log('');
