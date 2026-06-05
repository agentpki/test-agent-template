# AgentPKI test-agent-template

A minimal Node project that exercises the **[AgentPKI](https://agentpki.dev)** trust
contract end-to-end against the live demo issuer and verifier. Fork it in
StackBlitz or Codespaces, hit Run, and watch the verdict come back.

## What you get

- `@agentpki/sdk` installed and ready to use
- Three demo commands that hit `demo.agentpki.dev` and `verify.agentpki.dev`:
  - `npm run demo:allow` — mint a real token, verify, expect `verdict: allow`
  - `npm run demo:tamper` — mint, flip 4 chars of the Ed25519 signature, expect `deny + bad_signature`
  - `npm run demo:revoked` — mint with a revoked kid, expect `deny + revoked_key`
- A bonus signed-Anthropic agent demo (`npm run demo:agent`)
- Exit codes that make this a CI regression check too — if any verdict differs from expectation, the script exits 1

## One-click open

| Tool | Link |
|---|---|
| StackBlitz | [stackblitz.com/fork/github/agentpki/test-agent-template](https://stackblitz.com/fork/github/agentpki/test-agent-template) |
| Codespaces | [codespaces.new/agentpki/test-agent-template?quickstart=1](https://codespaces.new/agentpki/test-agent-template?quickstart=1) |
| Local | `git clone https://github.com/agentpki/test-agent-template && cd test-agent-template && npm install` |

## Run the three trust scenarios

```sh
npm install
npm run demo:allow      # → verdict: allow
npm run demo:tamper     # → verdict: deny, reason: bad_signature
npm run demo:revoked    # → verdict: deny, reason: revoked_key
```

Or run all three back-to-back:

```sh
npm run demo:all
```

## Bonus: a real signed-Anthropic agent

The `agent.mjs` example shows the **5-line drop-in** that makes every outbound
HTTP call from your Anthropic-backed agent carry an AgentPKI passport:

```js
import { AgentPKI } from '@agentpki/sdk';
import Anthropic from '@anthropic-ai/sdk';

const pki = new AgentPKI({
  passportProvider: async () => ({ token: await mintFromYourIssuer() }),
});

const client = new Anthropic({
  apiKey: process.env.ANTHROPIC_API_KEY,
  fetch: pki.fetch.bind(pki),
});

// Every request to api.anthropic.com is now signed with your agent's identity.
await client.messages.create({ ... });
```

Run it:

```sh
# Without an API key — see the AgentPKI headers anyway
npm run demo:agent

# With an API key — make a real signed Claude call
ANTHROPIC_API_KEY=sk-... npm run demo:agent
```

## How tampering works

The `tamper` mode takes a real PASETO v4.public token like:

```
v4.public.<base64url(payload || signature)>.<footer>
```

and replaces the last 4 characters of the middle segment with `AAAA`. The
inner JSON payload bytes are untouched, so the verifier parses them fine —
but the Ed25519 signature no longer matches and verification fails with
`failure_reason: bad_signature`.

This is intentionally a simple corruption. The point is that even a 4-char
diff at the signature tail is caught instantly (typically <10ms on a warm
cache), because the verifier does the signature math locally before any
network round-trip to the issuer's directory.

## How revoked-key signing works

`mint?revoked=1` asks `demo.agentpki.dev` to sign the token with `kid =
demo-2026-q1-rotated`. That kid is listed in the issuer's directory under
`revoked_keys`. The signature is mathematically valid — the rotated key did
sign it — but the verifier consults the CRL, sees the kid is dead, and
returns `failure_reason: revoked_key` with full detail of when and why.

## Customizing the endpoints

By default this template hits the live demo infra. Override either endpoint
with environment variables:

```sh
DEMO_ISSUER=https://issuer.example.com VERIFIER=https://verify.example.com npm run demo:allow
```

## License

MIT. Fork freely.

## Learn more

- Live verifier: <https://agentpki.dev/check>
- Spec v0.2: <https://agentpki.dev/spec>
- Claim a real issuer: <https://agentpki.dev/dashboard>
- SDK: [`@agentpki/sdk` on npm](https://www.npmjs.com/package/@agentpki/sdk)
