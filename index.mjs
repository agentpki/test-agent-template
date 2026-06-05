#!/usr/bin/env node
// AgentPKI test-agent-template — exercise the trust contract end-to-end.
//
// Three scenarios, all hitting live infra:
//   - allow:   mint clean token, verify → "allow"
//   - tamper:  mint, flip 4 chars of signature, verify → "deny" + bad_signature
//   - revoked: mint via ?revoked=1 (rotated kid), verify → "deny" + revoked_key
//
// Each scenario exits 0 on the expected outcome, 1 otherwise — so this doubles
// as a regression check you can wire into CI.

const DEMO_ISSUER = process.env.DEMO_ISSUER || 'https://demo.agentpki.dev';
const VERIFIER    = process.env.VERIFIER    || 'https://verify.agentpki.dev';

const mode = process.argv[2];
if (!['allow', 'tamper', 'revoked'].includes(mode)) {
  console.error('Usage: node index.mjs <allow|tamper|revoked>');
  console.error('   or: npm run demo:allow | demo:tamper | demo:revoked');
  process.exit(2);
}

console.log('');
console.log('  AgentPKI test-agent-template');
console.log('  -----------------------------');
console.log(`  Scenario: ${mode}`);
console.log('');

// ── Step 1: mint ─────────────────────────────────────────────────────
const mintUrl = mode === 'revoked' ? `${DEMO_ISSUER}/mint?revoked=1` : `${DEMO_ISSUER}/mint`;
console.log(`  [1/2] Minting at ${mintUrl} ...`);
const mintRes = await fetch(mintUrl);
if (!mintRes.ok) {
  console.error(`        Mint failed: HTTP ${mintRes.status}`);
  process.exit(1);
}
const mint = await mintRes.json();
let token = mint.token;
console.log(`        Got ${token.length}-char PASETO v4 token`);
console.log(`        kid: ${mint.passport?.kid ?? '(unknown)'}`);

// ── Maybe tamper ─────────────────────────────────────────────────────
if (mode === 'tamper') {
  const parts = token.split('.');
  // PASETO v4.public.<base64url(payload || sig)>.<footer>
  // Last 4 chars of parts[2] are part of the Ed25519 signature.
  // Replacing them with AAAA leaves the payload JSON intact but the
  // signature won't match.
  const p2 = parts[2];
  token = `${parts[0]}.${parts[1]}.${p2.slice(0, -4)}AAAA.${parts[3]}`;
  console.log('        Tampered: flipped last 4 chars of Ed25519 signature');
}

// ── Step 2: verify ────────────────────────────────────────────────────
console.log(`  [2/2] Verifying at ${VERIFIER}/v1/verify ...`);
const verifyRes = await fetch(`${VERIFIER}/v1/verify`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ token }),
});
const result = await verifyRes.json();

console.log('');
console.log(`        verdict:        ${result.verdict}`);
if (result.failure_reason) console.log(`        failure_reason: ${result.failure_reason}`);
if (result.failure_detail) console.log(`        failure_detail: ${result.failure_detail}`);
console.log(`        elapsed_ms:     ${result.elapsed_ms}`);
console.log('');

// ── Assert expected outcome ──────────────────────────────────────────
const expected = {
  allow:   { verdict: 'allow',  reason: null },
  tamper:  { verdict: 'deny',   reason: 'bad_signature' },
  revoked: { verdict: 'deny',   reason: 'revoked_key' },
}[mode];

const verdictOk = result.verdict === expected.verdict;
const reasonOk  = expected.reason == null || result.failure_reason === expected.reason;

if (verdictOk && reasonOk) {
  console.log(`  [pass] Got ${expected.verdict}${expected.reason ? ' + ' + expected.reason : ''} as expected.`);
  console.log('');
  process.exitCode = 0;
} else {
  console.log(`  [fail] Expected ${expected.verdict}${expected.reason ? ' + ' + expected.reason : ''}`);
  console.log(`         Got      ${result.verdict}${result.failure_reason ? ' + ' + result.failure_reason : ''}`);
  console.log('');
  process.exitCode = 1;
}
