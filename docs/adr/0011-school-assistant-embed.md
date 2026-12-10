# ADR-0011 — School assistant inside the Dar site (signed server-to-server, read-only)

**Status:** Accepted — partially implemented (API side done; SPA drawer pending)
**Date:** 10 Dec 2026
**Decider:** owner (granted the assistant work full access)

## Context
The school runs a separate assistant service (Messenger/WhatsApp auto-reply and staff panel). The owner wants the same
assistant available inside the Dar site for staff, without a second login and without opening the assistant to browsers.

## Decision
1. The browser only calls `POST /api/v1/assistant/ask` on `Dar.Api` (authenticated, policy `settings.manage` for now).
2. `Dar.Api` forwards to the assistant's `/embed/ask` with an HMAC-SHA256 signature (`AssistantSigner`) over
   timestamp, nonce, method, path and body hash. The assistant accepts ±60 s and each nonce once. Identity (display name)
   travels inside the signed body.
3. The assistant maps every Dar user to its read-only role, so it can answer and read but never propose or run changes.
4. Disabled by default: needs `Assistant:BaseUrl` (https) and `Assistant:Secret` (32+ chars) in the server environment
   (`/etc/dar/*.env`, never in the repo). Without them the endpoint answers 503.
5. No data is written to Dar by the assistant. Money, permissions and audit rules are unchanged.

## Consequences
- The secret never reaches the browser; no CORS, no cross-site cookies.
- A later step can widen the policy to a dedicated permission (needs the 4-source permission catalog update) and add an
  action-confirmation flow, each with its own ADR.

## Rollback
Remove the two configuration values (endpoint returns 503) or deploy the previous binary. No database change.
