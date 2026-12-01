# Room v2 batch C — status (1 Dec 2026)

Branch: `wip/room-v2-batch-c`. **Not merged to `main`. Not deployed to production.**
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
| `tests/run-regression.sh` | `6d9a746` | unit pass; `59` of `62` suites pass, **3 fail** (below); `14` optional UI suites not run |
| Browser checks on staging, ZZ-TEST data | `3605306` | `81/81`, no leftover rows |

`3605306` differs from `6d9a746` only in frontend layout and one frontend test.

Whiteboard latency (3 strokes each run): before, a stroke appeared only after the pen was lifted
(5.7–8.7 s, the length of the stroke). After, its start usually appears in 0.1–0.5 s (one run
0.95 s) and it is complete 0–0.4 s after release.

## The 3 regression failures
`pagination-admin`, `tier2-history`, `p17-supervisor-matrix` fail the same way on `main`
(`a8568c8`) run on the same day with the same assertions, so batch C does not cause them.
All three passed on 28 Nov. Their fixtures use fixed or month-relative dates, so the likely
cause is the move into December; this has not been proven or fixed.

## Not on `main`
The batch rule is "push to `main` only on PASS"; the full regression is not a pass until the
three suites above are fixed, and the owner asked for the work to stay on the `wip` branch.

## Open items
- `ROOM-01` (1 Dec review): any `supervisor.*` permission makes someone a host of every room,
  also on `main`. It is an access rule and needs the owner's decision; not changed here.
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

## Production notes (only on the owner's request)
- `deploy/update.sh` applies 049 as the application user.
- Open room pages must be refreshed after the deploy (whiteboard and chat protocols changed).
