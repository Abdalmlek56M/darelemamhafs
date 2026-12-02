# Android readiness (phase 9)

Status: design note. No app is planned until the owner approves the scope (see
`docs/24-mobile-app-plan.md` for the options and costs: PWA/TWA, Capacitor, React Native, Flutter).
This note lists what is already usable by a later Android client, what still assumes a web
browser, and what to change. Written from source, not from a device test.

## 1. Ready today

| Area | State |
|---|---|
| API shape | The new host (`/api/v1`) publishes OpenAPI at `/api/openapi/v1.json` (`AddOpenApi` in `src/Host/Dar.Api/Program.cs`). The legacy host (`/api/...`) has no published schema. |
| Errors | ProblemDetails with Arabic messages; the frontend maps them in one place (`services/apiClient.ts`). A native client can reuse the same mapping. |
| Paging and filters | Server-side paging and `category`/`since` filters on notifications, members, students; `rev`-based catch-up for the room board. |
| Room state | Server-owned `RoomState` plus revisioned board: a native client can render it without browser features other than LiveKit's own SDK. |
| Permissions | Computed by the server on every call; clients only hide buttons. |
| Design tokens | `frontend/src/styles/tokens.css`: touch 44/48 px, type scale 12/14/16/20, spacing, safe-area insets, z-index layers, one font stack. Guard test `designTokens.test.ts`. They map one to one to Android dimension and theme resources. |
| Mobile layouts | Wave 9-12 bottom bars, bottom-sheet dialogs, cards instead of tables, 44 px targets, honest loading and failure states. |
| Offline queue | Teacher attendance queue (wave 8) with idempotent saves; a native client can use the same endpoints and keys. |
| PWA | `manifest.webmanifest`, `manifest-teacher.webmanifest`, `sw.js`, icons exist: an installable web app or a TWA wrapper is possible now. |
| Tour | Step files are data (`frontend/src/tour/data/*.ts`); texts can be exported to a native help screen. |

## 2. Web-only assumptions still in the code

| Assumption | Where | Why it matters on Android | Change |
|---|---|---|---|
| Cookie sessions (`credentials: 'include'`), two hosts behind one domain | `services/apiClient.ts`, auth cookies | A native HTTP client needs the cookie jar and CSRF/origin rules; WebView shares cookies, a native app does not | Add a token-based flow on the new host (short-lived access token plus a revocable refresh token tied to `session_version`), documented in an ADR; keep cookies for web |
| Legacy host API has no schema | `backend/` | Cannot generate a client | Publish OpenAPI for the legacy routes the app needs, or move those routes to the new host |
| `window.open` for print and WhatsApp | `ManagementReportBuilder.tsx`, `lib/openAfterAwait.ts` | WebView blocks or ignores new windows | Replace with `Intent` sharing in a wrapper; in the web build keep `openAfterAwait` |
| Browser print and PDF with Arabic fonts | reports, certificates (future) | No print dialog in a native shell | Server-rendered PDF endpoint (one for all clients) |
| File download by `<a download>` | 3 places | Needs a download manager or share sheet | One `saveFile` helper with a web and a native implementation |
| `localStorage` | 16 files (tour progress, drafts, queues) | Can be cleared by the system under storage pressure; not shared with a native screen | Wrap in one `storage` module; later store tour progress server-side (needs an additive table, owner decision) |
| Device permissions through `getUserMedia` | `room/prejoin/useDevicePreview.ts`, `room/roomHelpers.ts` | Android needs runtime permissions and a foreground service for background audio | Declare permissions in the wrapper; keep the LiveKit client; test screen-share audio and Bluetooth routing on devices |
| Hardware Back button | `useUrlTabSync`, `useBackGuard` | The address-bar history model does not exist natively | Map Back to the same guard (leave-room question first) in the wrapper |
| Service worker caching | `sw.js` | Not available in all WebViews | Cache policy must not be required for correctness |
| Google Fonts removed, system stack | `tokens.css` | Cairo is not installed on every phone | Self-host Cairo (owner decision) so the look matches across devices and the app |
| Push notifications | none yet | Web Push is weak on iOS; Android needs FCM | In-app notifications first (phase 8); add device token table and a sender only after the owner approves a push service |
| Deep links | invite links `/room/<code>`, `?page=`, `?tab=` | App must open them | Define the link scheme and an assetlinks file when an app exists |

## 3. What to change (ordered, none needs a database to start)

1. Publish and check in the OpenAPI document of the new host as a build artefact; add a test that
   fails when an endpoint without a response type appears (keeps the schema usable).
2. Write the token-auth ADR (access and refresh, revocation through `session_version`, rate
   limits per device). Decide with the owner before any code.
3. Add `lib/platform.ts` with `openExternal`, `saveFile`, `storage`, `onBack` and a web
   implementation only; replace the direct `window.open`, download and `localStorage` uses
   behind it. Behaviour on the web stays identical (existing tests cover it).
4. Move the legacy routes the app would use to the new host, or publish their schema.
5. Self-host the Cairo font.
6. Real-device checklist (cannot be done here): microphone, camera, speaker routing, screen-share
   audio, Back button, background audio, low-end Android performance, install and update flow.

## 4. Per-role guide content

A per-role help page was not written here. The tour step files already hold short Arabic texts for
admin, teacher, supervisor and the room; the student and parent tours are placeholders until their
dashboards exist (`student-guardian-accounts.md`). A help page can import the same data files, so
there is one source of text for the tour, the help page and a future native screen.
