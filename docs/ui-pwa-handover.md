# UI / UX / PWA overhaul: hand-over (branch `feat/ui-ux-pwa`, base main 7dd8a72)

Local commits only: nothing pushed, nothing deployed. Frontend work is in `frontend/`.

## What was done
1. **Voice input** (`src/lib/useVoiceInput.ts`, `voiceErrors.ts`): rewritten. `no-speech` and `aborted` no longer stop it (the recognizer is reopened, keeping words already in the box); a recognizer that ends at once three times, or reports `network`/`audio-capture`/`language-not-supported`/denied, switches to **record then `/api/v1/assistant/transcribe`** (Firefox, iOS, any failure). Recording stops by itself after 2.5 s of silence, at 60 s, and the upload times out at 30 s. States: `idle | starting | listening | transcribing | error` with plain Egyptian messages. A server `Permissions-Policy: microphone=()` is detected (`document.permissionsPolicy.allowsFeature`) and reported as "the site itself blocks the mic (server setting)" instead of "allow it from the lock icon".
2. **Assistant window** (`components/assistant/*`): floating chat window (no backdrop) on desktop; bottom sheet with a scrim on phones; "expand" = full page (modal, Tab trapped). Shortcuts: Alt+A open/close, Alt+E expand, Alt+M mic, Esc collapse/close, Enter send, Shift+Enter new line. The draft survives close/reload/failed send (sessionStorage). Other pages can open it with `window.dispatchEvent(new Event('dar:assistant-open'))`.
3. **Home** (`src/home/*`): full site: portal doors (student, guardian, teacher, supervisor → `/login?portal=…`, which only changes the login heading), programs, how to start, live now, FAQ, contact. Copy states only general platform facts (no fees, times or promises).
4. **Student / guardian portal** (`src/pages/MemberPortalComingSoonPage.tsx`, name kept so route-catalog/parity tooling still match): real shell: greeting, live rooms (`/api/v1/rooms/home`, big enter button only when `canEnter`), password change, assistant help, and schedule/attendance/payments tiles marked **"قيد التجهيز"**. Wording works for adult students with no guardian.
5. **Teacher home**: "تقدّم اليوم" progress (`teacher/dayProgress.ts`). The supervisor overview already had real KPI tiles and panels and was left as is.
6. **PWA**: manifest with separate `maskable` icons (generated from the existing icon) + 4 shortcuts + `display_override`; teacher manifest likewise; `offline.html`; service worker: assets cache-first, navigations network-first → cached shell → offline page, navigation preload, **new versions wait for an "update now" button** (no longer `skipWaiting` on install); `PwaBanner` (install prompt on Chrome/Edge/Android, "Add to Home Screen" steps on iOS Safari, 14-day snooze, hidden when installed/in the room). `interactive-widget=resizes-content` so the keyboard does not hide the assistant box. Android decision: `docs/adr/0012-android-pwa-first-twa-later.md`.

## Session 2: UI/UX master plan + implementation (same branch)
Plan and screen inventory: `docs/ui-ux-master-plan.md` (design system, principles, prioritized roadmap).
- **Login**: wording per door (`loginDescription`; no more "private admin panel" for students/guardians), `PasswordField` (show/hide, visible label), same label style on all fields, `.copyright-line` moved to the base sheet (it only existed in the admin sheet), light-theme `--muted` darker.
- **Admin dashboard**: marketing hero and "data keeping" block replaced by `components/dashboard/TodayPanel` ("needs your attention" from `domain/dashboardToday.ts` + quick actions by permission).
- **Supervisor overview**: "ابدئي من هنا" (`teacher/supervisorNextSteps.ts`) + pending-requests count; fixed the nav `useMemo` deps (requests tab could be missing).
- **Teacher home**: "طلباتي" shortcut, flexible shortcut grid.
- **Student/guardian portal**: "ورد اليوم" (`portal/personalGoals.ts`, `PortalGoals.tsx`, device-only localStorage, streak) for students; header says student or guardian by `guardian.portal`.
- Tokens: `--ok/--warn/--bad/--info`, `--fs-sm`, `--radius-card`, `--focus-ring`, etc. in `tokens.css`; shared components in `styles/dar-ui.css`.
- Results: `npx tsc -b` clean; `npx vitest run` 128 files / 534 tests passed (+27 new); `npm run build` OK.
- Not done / next: see "قادم بالترتيب" in the master plan (portal data host, server-side dashboard aggregates, full visual pass on admin pages, Lighthouse/axe CI).

## Results (real runs, local) — session 1
- `npx tsc -b`: clean.
- `npx vitest run`: **121 files, 498 tests passed**. New: `useVoiceInput.test.ts` (14), `AssistantDrawer.test.tsx` (6), `assistantChat.test.ts` (+2), `installLogic.test.ts` (6), `MemberPortalComingSoonPage.test.tsx` (6, rewritten), `dayProgress.test.ts` (2), home door test, login eyebrow test.
- `npm run build` (schema check + tsc + vite build + SW stamp): OK.
- Looked at in the built-in browser (Vite dev): home on 800×600 and 375×812, the floating window, and the phone bottom sheet.

## Not verified / left
- **Server step for the mic (owner, manual):** apply the `Permissions-Policy` fix in `deploy/nginx/render-cutover-static.sh` on the server (header must be `microphone=(self)`); until then the mic is blocked and the hook says so.
- Service worker registration could not be exercised: the built-in browser pane refuses SW registration. Test update/offline/install on a real Chrome (Android) and Safari (iOS). Rich install dialogs also want 2 `screenshots` in the manifest (not added).
- No real mic test with speech (no audio device); covered by simulated SpeechRecognition only. Firefox/iOS fallback path is covered by simulated getUserMedia, not on real devices.
- Student/guardian **data** screens (schedule, attendance, payments, children switcher) need the `/api/v1/portal/*` host from `docs/design/student-guardian-accounts.md`: not built (needs a disposable PostgreSQL to verify).
- Supervisor/teacher dashboards: only the teacher progress strip added; deeper dashboards (charts, trends) need new API data.
- `docs/route-catalog.json` lists files; new files (`src/portal/*`, `src/pwa/*`, `src/home/Home*.ts*`) are not in it. Regenerate with `tests/parity` tooling if CI checks drift.
- Visual QA was only in the dark theme and two widths (800 and 375).

## Where things are
`frontend/src/{lib/useVoiceInput.ts, lib/voiceErrors.ts, components/assistant, home, portal, pwa}`, `frontend/public/{sw.js, offline.html, manifest*.webmanifest, icons/}`.
