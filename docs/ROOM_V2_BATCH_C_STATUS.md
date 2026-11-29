# Room v2 batch C — status (29 Nov 2026)

Branch: `wip/room-v2-batch-c`. **Not merged to `main`. Not deployed to production.**

## Done
- Code for missions 1–11 (server, UI, migration `049_livekit_room_experience.sql`, additive).
- `dotnet test` on the server against a disposable database, commit `e188692`: unit `134/134`, integration `84/84`.
- Vitest: last full run `281/283`; the 2 failures were fixed and their files re-run green. Typecheck clean.
- Staging runs `e188692` (049 applied by psql with grants to the staging app user).
- Browser checks on staging with ZZ-TEST data: `80/80` passed.
- Whiteboard latency (3 strokes each): before, a stroke appeared only after the pen was lifted
  (start shown after 5.7–8.7 s, the length of the stroke); after, start shown in 0.08–0.48 s.

## Remaining, in order
1. Docs: migration count in `README.md` and `docs/00-current-state.md` (now 50 files; the
   `docs-migration-count` suite fails until then), a batch C checkpoint under `docs/checkpoints/`
   (routes, permissions, limits, attendance rule without a session, retention of board content).
2. Full vitest run and `npm run build` on the final commit.
3. Full server regression (`tests/run-regression.sh`) on the final commit.
4. Redeploy staging if the code changes, rerun the browser checks, review screenshots
   (390 and 1280) for layout problems.
5. Push to `main` only if everything passes.

## Known limits to report
- Old token after "end for everyone": a modified client can still connect for about 13–15 s
  before the server removes it (measured twice on staging LiveKit; the sweep runs every 5 s).
  Preventing it entirely would need LiveKit's room auto-create turned off (server configuration).
- "Members filter chips covered": not reproduced on the management members page at widths
  360–1280; only a defensive stacking fix was added. The screen where it was seen is needed.
- One browser run failed on the microphone level meter; the next runs passed (intermittent).
- Not testable headless: real microphones, cameras and speakers, hearing shared screen audio,
  iOS Safari, two-finger gestures on a real phone, real PDF files with Arabic fonts.
- Board images and drawing are deleted when the meeting ends.

## Production notes (for later, on the owner's request only)
- `deploy/update.sh` applies 049 as the application user.
- Open room pages must be refreshed after the deploy (whiteboard and chat protocols changed).
