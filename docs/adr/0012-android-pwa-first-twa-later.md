# ADR-0012: Android app = installable PWA now, TWA (Play Store) later

Status: accepted (branch `feat/ui-ux-pwa`). Date: 2026-12-11.

## Decision
Android users get the **PWA** (installable from Chrome: manifest + maskable icons + service worker + offline page + shortcuts).
A **Trusted Web Activity** (Bubblewrap) wrapper is a later, optional step for the Play Store; nothing in the code blocks it.

## Why
- One code base and one deploy: a fix reaches phones as soon as the site is deployed (no store review).
- The PWA already meets the install criteria (manifest, 192/512 icons incl. maskable, service worker, HTTPS).
- Microphone (assistant voice typing) and LiveKit rooms work in Chrome for Android as a PWA.
- A store listing costs money and review time and the school is still experimental.

## When to add the TWA
When the owner wants a Play Store listing or push notifications beyond the browser's. Steps:
1. `npx @bubblewrap/cli init --manifest https://<domain>/manifest.webmanifest` (package id e.g. `org.dar.imamhafs`).
2. Generate the signing key (owner keeps it; never commit it) and publish `/.well-known/assetlinks.json` with the SHA-256 fingerprint.
3. Serve `assetlinks.json` from nginx/ASP.NET static files with `application/json`.
4. Test with Lighthouse and on a real phone; then upload the AAB to Play Console.

## Not decided here
iOS stays "Add to Home Screen" (the install banner explains the steps). No native push yet.
