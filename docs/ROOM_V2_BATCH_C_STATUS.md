# Room v2 batch C — status (1 Dec 2026)

Merged to `main` and **deployed to production** on the owner's request (1 Dec 2026, `cea332a`,
deploy `20261201-190308`, migrations `50/50`). Review fixes followed (`0bdfec0`, see below); the
latest deploy is recorded in `00-current-state.md`.
Behaviour, routes and limits: [checkpoint](checkpoints/room-v2-batch-c-1.0.md).

## Done
- Missions 1–11 (server, UI, additive migration `049_livekit_room_experience.sql`, docs).
- Fixed after the 1 Dec review (`ROOM-04`, `ROOM-05`, `ROOM-06`): drawings that cannot be drawn
  are refused; turning a drawing into a picture needs the files permission; live packets and
  reactions from participants are checked, and reactions carry the sender's room name.
- Layout fixes: right-to-left chat placeholder, command names on one line, teacher live panel spacing.

## Verification
| Check | Commit | Result |
|---|---|---|
| `dotnet test` (disposable Docker database) | `83e686e` | unit `143/143`, integration `85/85` |
| Vitest | `3605306` content | `75` files, `285/285` |
| Typecheck | `3605306` content | clean |
| `npm run build` | `3605306` | built on the server during the staging deploy |
| `tests/run-regression.sh` | `9b4ee41` | **pass**: unit `143/143`, `62` of `62` suites; `14` optional UI suites not run |
| Browser checks on staging, ZZ-TEST data | `3605306` | `81/81`, no leftover rows |

`9b4ee41` differs from `3605306` only in documentation and regression test files.

Whiteboard latency (3 strokes each run): before, a stroke appeared only after the pen was lifted
(5.7–8.7 s, the length of the stroke). After, its start usually appears in 0.1–0.5 s (one run
0.95 s) and it is complete 0–0.4 s after release.

## The 3 date-dependent suites (fixed)
On 1 Dec `pagination-admin`, `tier2-history` and `p17-supervisor-matrix` failed here and on `main`
(`a8568c8`) alike. The tests depended on the calendar; application code was not changed.
- `pagination-admin`: seeded a current-month charge but read November. Both use the Cairo month now.
- `p17-supervisor-matrix`: the student page shows the current month, the fixture only November.
  `seed-current-month.sql` adds the current month for this suite alone.
- `tier2-history`: required `1400` compared days, more than exist early in a month; now `1100`.

## Open items
- Fixed and deployed (`0bdfec0`, deploy `20261201-201026`): `ROOM-01` (a supervisor hosts only circles in their scope;
  an account with no scope rows keeps all circles, as in the supervisor portal), restoring deleted
  drawings, trashed appointments, children circles on the home page, and per-person limits.
- `GET rooms/session/{id}/attendance-suggestions` checks a permission but not the circle's scope.
- GitHub CI on `main` is reported failing by the same review (`CI-01`, invalid YAML); not checked here.
- The review's files are uncommitted in the working copy and are not part of this branch.

## Known limits
- After "end for everyone" a modified client with an unexpired token can connect for about
  3–15 s before it is removed. Preventing it needs LiveKit's room auto-create turned off.
- "Members filter chips covered" was not reproduced at widths 360–1280; only a defensive
  stacking fix was added.
- One earlier browser run failed on the microphone level meter; later runs passed.
- Not testable headless: real microphones, cameras and speakers, hearing shared screen audio,
  iOS Safari, two-finger gestures, PDF files with Arabic fonts.
- Board images and drawing are deleted when the meeting ends.

## Production
Deploy record: [checkpoint](checkpoints/room-v2-batch-c-1.0.md). Room pages that were open before
the deploy must be refreshed. A live room has not been tried on production.
