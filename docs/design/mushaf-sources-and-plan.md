# Interactive mushaf: sources, licences and plan (phase 6)

Status: research and design only. Nothing is built. Checked 2 December 2026 from the public pages
listed under "Links". Terms can change: re-read the linked pages and keep a dated copy of the terms
accepted before shipping (in the owner notes, not in this repository). This file contains no Quran
text (see section 9).

## 1. What the owner asked for

A shared mushaf inside the live room: the teacher turns pages and highlights ayat for everyone,
students can mark mistakes, and the marks feed the memorization record (phase 5). It must be a
separate module with its own tests, from a properly licensed source, with the terms written down
before building.

## 2. Candidate sources

| Source | What it gives | Licence or terms (from the page) | Fit |
|---|---|---|---|
| Tanzil project | Plain Quran text (Uthmani, simple, several scripts), metadata | CC BY 3.0. Copy, distribute and use in any website or application. **The text must not be changed.** Credit the Tanzil Project and link to tanzil.net. Verbatim copies keep the notice. | Text: yes. No page layout, no images. |
| Quran Foundation (Quran.com) Content API | Verses, words, translations, tafsir, recitations, page lookups, mushaf fonts and page images | Free with a developer account (client credentials). Show content unaltered; attribute "Quran data provided by Quran Foundation"; credit translation, tafsir and reciter editions. May not sell, sublicense or redistribute the content or raw API data (needs a signed commercial licence). No scraping. **Offline copy only through Content Sync where a resource offers it; other API data may be stored at most one week.** Documented fonts and mushaf images may be cached or bundled as app assets with attribution and an active developer account. Audio from their hosts: do not rehost, keep files at most a week. | Good for tafsir and translations later; needs an account (owner action) and a cache that obeys the rules. |
| QUL (Quranic Universal Library, Tarteel) | Downloadable data: mushaf layouts (line and page maps, 20 approved), 26 fonts, scripts (Madani, Indopak, Uthmani), word data, audio timings | Described as curated and open-sourced. Each resource has its own licence page; the credits page says layouts, fonts (KFGQPC, QPC) and scripts require attribution wording. The exact wording was not readable on the overview pages. | Best fit for self-hosting layouts and fonts, after reading each resource licence. |
| King Fahd Glorious Quran Printing Complex (KFGQPC) | Official Madinah mushaf (digital vector files), Uthmanic fonts | The Complex says institutions may print its digital mushaf. **No clear published licence for digital reuse of the page images was found.** The font EULA, as quoted by third parties, allows free use and distribution but forbids selling, modifying, translating or reverse engineering. A community repository records a claim of "reuse for any purpose except printing" but states it has no letter from the Complex. | No images without written permission. Fonts only through a source that carries the EULA (QUL, Quran Foundation), unmodified. |
| Other web mushaf viewers | Images copied from KFGQPC | Inherit the unknown KFGQPC terms. | Do not use. |

Rules for all of them: display the text unaltered, keep attribution visible in the viewer (one
small "المصادر" line), and never mix text from different sources inside one ayah.

## 3. Findings for a school platform

- Use inside a private, signed-in teaching platform is a display use ("part of the end-user
  experience"). Neither Tanzil nor the Quran Foundation terms exclude schools. Neither page speaks
  about paid tuition; the Quran Foundation terms forbid selling the content itself, not teaching
  with it. This is a reading of public text, not legal advice: keep the email confirmations
  described in section 8.
- Self-hosting: Tanzil allows it. Quran Foundation allows caching only inside the limits above.
  QUL data is meant to be downloaded and hosted (per-resource licence).
- Do not edit the text: no diacritic fixes, no reflowing words. Normalised copies for search are
  separate columns and never shown as Quran text.
- Page images from KFGQPC are the grey area. Prefer **font-rendered pages** (text plus an official
  page font plus a line map): it avoids the images question and gives per-word selection.

## 4. Recommendation

1. Text of record: Tanzil Uthmani text, imported once, verified by checksum, shown with the
   required credit. Its licence plainly allows embedding in an application.
2. Layout and fonts: a QUL Madinah-style 15-line layout and its page font, after reading that
   resource's licence page and keeping its attribution wording. If unclear, ask QUL and the Quran
   Foundation by email first and keep the reply.
3. Later and optional: Quran Foundation Content API for tafsir or translations, behind a server
   cache that obeys the one-week rule. Not needed for phase 6.
4. No KFGQPC page images unless the Complex gives written permission.
5. Owner actions (an agent cannot do them): create the developer account only if the API is
   wanted; send the permission emails; decide who signs off the final text check.

## 5. Architecture

A separate module following the board pattern (`livekit_board_*`), so the live room reuses what
exists.

```
frontend/src/mushaf/            viewer, page renderer, selection, marks (no room imports)
frontend/src/room/mushaf/       thin adapter: room state <-> viewer props
src/Modules/Mushaf/             reference data, import, read endpoints, marks (+ its test project)
src/Modules/Meet/...            room state gets one new field (5.3); no mushaf logic here
```

### 5.1 Data model (additive migrations, applied only after the licence step)

| Table | Columns (summary) | Notes |
|---|---|---|
| `mushaf_editions` | id, code (unique), name_ar, source, licence_note, attribution_text, text_checksum, imported_at | One row per text/layout pair. The viewer shows the attribution text. |
| `mushaf_ayat` | edition_id, surah, ayah, page, line_start, line_end, text | PK (edition_id, surah, ayah). Text stored verbatim. CHECK on surah 1-114 and ayah >= 1. |
| `mushaf_words` | edition_id, surah, ayah, word_index, page, line, text | For per-word marks; from the layout resource. |
| `mushaf_import_log` | edition_id, file_name, sha256, row_counts, imported_by, at | Proves what was loaded. |
| `mushaf_marks` | id, session_id, student_id, surah, ayah, word_index null, category, note, created_by, created_at, deleted | Shared with phase 5 (see `memorization-and-homework.md`): a mark can create or link a mistake record. |

Import is a console command run by the owner on the server (not an HTTP endpoint). It reads files
kept outside Git, refuses to run when the checksum differs from the expected one, and writes the
import log. The Quran text is never committed to the repository.

### 5.2 API (room routes use the existing group, caller resolution and per-seat rate limits)

| Method and path | Who | Purpose |
|---|---|---|
| `GET /api/v1/mushaf/editions` | any signed-in member | list with attribution text |
| `GET /api/v1/mushaf/{edition}/pages/{n}` | seat in a room, or signed-in student or teacher | one page: lines, words, page font id |
| `GET /api/v1/mushaf/{edition}/locate?surah=&ayah=` | same | page number for a position |
| `POST /api/v1/rooms/{invite}/mushaf/marks` | host always; student only if the host allowed marking | add a mark |
| `GET /api/v1/rooms/{invite}/mushaf/marks?since=` | seats | catch-up with the board's `rev` scheme |

Pages are immutable per edition and page, so they are served with strong ETags and long cache; the
viewer prefetches the next and previous page.

### 5.3 Live sync through the room

The room already has a server-owned `RoomState` (pin, board settings, grants) that
`RoomBroadcaster` pushes to every seat, plus a revisioned board. The mushaf uses the same two
channels:

- **State (small, authoritative):** add `Mushaf { Open, Edition, Page, FollowMode, MarksMode }` to
  `RoomState`. Only the host writes it through the existing state command endpoint; the server
  validates edition and page, bumps the room version and broadcasts. Students never write it.
  `FollowMode = host` makes every student viewer jump with the host; a student may detach to look
  back and gets a "back to the teacher" button.
- **Highlight:** the host's current selection (surah, ayah, optional word range) lives in the same
  state, so a late joiner sees it from the state they already fetch.
- **Student marks:** stored in a revisioned table like board objects, announced with the same
  small-batch broadcast, fetched with `since=rev` when a batch is missed. Without the "marks"
  grant the server refuses (not only a hidden button), as for board drawing.
- **Children circles:** marks default to host-only; the existing "restricted seat" logic extends to
  "may mark" so a modified client cannot write.
- **Reconnect and phones:** the viewer reads state on every reconnect and never trusts a stale
  local page; a lost connection keeps the last page with a "reconnecting" note.

### 5.4 Viewer

- One page on phones (360 px), two pages from tablet width; RTL page turn; swipe and buttons;
  44 px targets; word tap opens the mark sheet.
- The page font is a local file served by our host (no third-party font CDN, consistent with
  wave 9) and cached by the service worker.
- The page never reflows words: font and line map decide.
- Accessibility: each word is a button inside a labelled page region; the label is the word and
  its position.

## 6. Tests the module needs

1. Import integrity: row counts (6,236 ayat, 114 surahs, 604 pages in the Madinah layout) and the
   checksum match the edition record; re-import is idempotent.
2. Text immutability: a source guard test that no code updates `mushaf_ayat.text`, plus a DB
   trigger refusing UPDATE.
3. Permission matrix: guest, student, children-circle student, host, supervisor outside scope.
4. Sync: host turns page and student follows; late joiner sees page and highlight; marks survive
   reconnect; the per-seat limit returns the board's 429 message.
5. Frontend vitest: word order kept, RTL swipe, detach and follow, attribution always visible.
   Browser check at 360x640 and 1280x720 using a fixture font and placeholder words.
6. Licence guard: fails when an edition in use has an empty attribution text.

## 7. Risks

| Risk | Mitigation |
|---|---|
| Wrong text from a bad import or font mapping | checksum; two-person page-by-page check against a printed mushaf; read-only table |
| Licence changes or is misread | dated terms copy in owner notes, confirmation emails, attribution shown |
| Missing glyph on old phones | bundled font, fallback message, test on a low-end Android |
| Teacher and students disagree on the page | server-pushed state; local detach is explicit |
| Weak networks | per-page JSON of a few KB, font cached by the service worker |
| Marks about minors | room scope and children rules; no public sharing |

## 8. Ordered tasks

1. Owner: confirm the source choice and send the permission emails (QUL resource licence; KFGQPC
   only if images are ever wanted). No code before the QUL licence page is read.
2. ADR: edition model, import rules, sync fields.
3. Migration (editions, ayat, words, marks, import log) with a trigger blocking text updates.
   Needs a disposable database to verify.
4. Import command and tests; run on staging with real files kept outside Git.
5. Read endpoints, ETag, rate limits, permission matrix test.
6. Frontend viewer module with fixtures; phone layout; attribution line.
7. Room adapter: `RoomState.Mushaf`, host controls, follow and detach.
8. Student marks and their link to phase 5 mistake records and the monthly report.
9. Page-by-page text verification, then enable behind a room setting (off by default).

## 9. No text in the repository

Tests use placeholder words and a fixture font. Real text exists only in the database after the
import and in the owner's local source files. Do not paste ayat into docs, tests, screenshots or
commit messages.

## Links

- Tanzil licence: https://tanzil.net/docs/text_license
- Quran Foundation API docs: https://api-docs.quran.foundation/
- Quran Foundation developer terms: https://api-docs.quran.foundation/legal/developer-terms/
- Quran Foundation FAQ: https://api-docs.quran.foundation/docs/tutorials/faq/
- Connected Apps (content and usage requirements): https://api-docs.quran.foundation/docs/connected-apps/
- QUL: https://qul.tarteel.ai/ , terms https://qul.tarteel.ai/terms-of-use , credits https://qul.tarteel.ai/credits
- KFGQPC digital mushaf project: https://dm.qurancomplex.gov.sa/en/projectabstract/
- Community note on KFGQPC reuse (unverified claim): https://github.com/quran-ws/quran-assets/pull/13
