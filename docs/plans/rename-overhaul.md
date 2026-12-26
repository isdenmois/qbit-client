# Rename overhaul — cards, defaults, relative sidecar paths

## Goal

Overhaul the torrent rename page (`src/features/torrent-rename/`):

- Title and Season default **on**; Year defaults **off**.
- All sidecars (subtitle **and** audio extensions) default **on** via card preselection.
- Preview is grouped into **cards**: one video + its uniquely matched sidecars, with a master checkbox per card.
- Sidecar target directories preserve the **relative offset** from the matched video's directory, applied to the video's (possibly rebuilt) target directory. Sidecars outside the video's subtree keep their own directory verbatim.
- Torrent display-name rename is gated by Title; format `Series (Year) Season N`.

## Global Constraints

These bind every task. Do not deviate without recording a ruling.

- Stack/commands: bun only (`bun run test`, `bun run typecheck`, `bun run lint`, `bun run e2e`). Biome style: no semicolons, single quotes, trailing commas, lineWidth 120. Tests use AAA in lowercase (`// arrange`, `// act`, `// assert`), Vitest globals, `happy-dom`.
- TDD (ub-mode): write the failing test first, see it fail for the expected reason, then make the smallest change that passes. Report must include RED and GREEN evidence.
- Defaults: `defaultSettings()` returns `includeTitle: true`, `includeSeason: true`, `includeYear: false` (series/year/season still parsed from the torrent name as today).
- Matching is unchanged: a sidecar matches a video only when its stem equals the video stem or extends it with a dot (`Blood+_ep01.Lurie.ass` → `Blood+_ep01.mkv`), preferring same-directory candidates and the longest stem; ambiguous matches are unmatched. No episode-number matching.
- A **card** is one regular (non-sample/extra) video plus its uniquely matched sidecars. Sample/extra videos (`isExtraOrSample`) never form cards and are non-selectable. Unmatched/ambiguous sidecars, sample/extra videos, and `other` files stay in the flat table, disabled.
- Selection is all-or-nothing per card: checking a card selects the video and all its sidecars; unchecking selects none. The internal `selected` set still holds individual file indexes; `normalizeSelection` keeps a sidecar only when its video is selected and it uniquely matches a regular video.
- Video target directories are as before: when neither Title nor Season is on, the original directory is kept; otherwise the directory is rebuilt as `[Series [(Year)]] / [Season NN]` (Year segment only when Title and Year are on and the year is 4 digits).
- Sidecar target directory: if the sidecar's directory is at or below the matched video's directory, new dir = video's target dir joined with the full relative offset (e.g. video `Show.Title/s1/Video.mkv`, sidecar `Show.Title/s1/rus/Video.ru.srt` → `Show Title/Season 1/rus/S01E02.ru.srt`; video dir `''` counts as above every directory). If the sidecar's directory is a parent of, or disjoint from, the video's directory, keep the sidecar's own directory verbatim (only the filename stem changes). Video and sidecar filenames: video → `SxxEyy<ext>`; sidecar → `SxxEyy<suffix><ext>` where `<suffix>` is the sidecar suffix (below).
- **Sidecar suffix**: everything after the matched video stem, e.g. `.en`, `.Lurie`, `.en.forced`, or empty. Default is preserved verbatim from the original name. It is editable per sidecar, free text, leading dot optional (normalized to a single leading dot, empty stays empty), and sanitized by removing `/`, `\`, and control characters. A suffix override replaces the matched suffix entirely; duplicate target paths still block Apply. Suffix edits survive top-level settings changes; per-card season/episode overrides reset on any top-level change (as today).
- One season/episode input pair per card (driving the video), editable only when the card is checked; sidecars inherit read-only. Top-level Season number / Start episode fallbacks and season inference from filename/folders are unchanged.
- Torrent name: `null` when Title is off or no videos are selected. When Title is on: base = `Series` + (` (Year)` only when Year is on and valid 4 digits); append ` Season N` only when Season is on, every selected video resolved, and all resolved seasons are the same single season. `Series is required` is a validation error only when Title is on. Year must be 4 digits when Title and Year are on.
- `executeRenamePlan` (pause → sequential `renameFile` → torrent rename → resume) is unchanged. Do not change the API layer.
- No new dependencies. Do not dispatch subagents from within a task.

## Task 1: Model — defaults, cards, preselection

**Files:** `src/features/torrent-rename/model/plan.ts`, `src/features/torrent-rename/model/plan.test.ts`

1. TDD: update `defaultSettings` tests to expect `includeTitle: true` and `includeSeason: true` (Year stays `false`). Implement the change.
2. Replace `preselectVideos` with `preselectCards(files)`: returns indexes of every regular (non-sample/extra) video **plus** every sidecar uniquely matched to one of those videos (using the unchanged `matchSidecar` against the regular-video pool). Sidecars matching only sample/extra videos are excluded. Keep `preselectVideos` removed (update all callers in this task only if they are in `plan.ts` tests; UI callers move in Task 3 — leave UI importing the old name until then? No: UI must not break mid-plan, so Task 1 keeps a `preselectVideos` export as a deprecated alias? Ruling: do NOT add an alias. Instead Task 1 updates `plan.test.ts` only; Task 3 updates the UI. Between tasks the UI import will be stale — acceptable only if Task 1's commit keeps `preselectVideos` exported as the same function renamed? Simplest compliant path: rename the export to `preselectCards` and immediately update the two UI call sites (`loadFiles`, post-apply reload) to call `preselectCards` (one-line import/call edits, no UI logic change). State this in the report.)
3. Add card grouping to the plan: export `interface RenameCard { videoIndex: number; sidecarIndexes: number[] }` and add `cards: RenameCard[]` to `RenamePlan`. Cards are built from all files (not only selected ones), one per regular video, in the same natural order as `rows` (directory, then base). `sidecarIndexes` lists uniquely matched sidecars in row order.
4. Matching/selection plumbing: compute sidecar matches against the **regular-video pool** (all non-sample/extra videos), not only selected videos, so `RenameRow.matchedVideoIndex` and `cards` are selection-independent. `RenameRow.selectable`: regular videos `true`; sidecars `matchedVideoIndex !== null`; sample/extra videos and `other` files `false`. `normalizeSelection` keeps a sidecar only if its video is in `selected` and it uniquely matches a regular video; sample/extra videos are never kept.
5. Tests (AAA, lowercase): default-on settings; `preselectCards` selects videos + uniquely matched subtitle/audio sidecars, excludes unmatched/ambiguous sidecars, sample/extra videos and their sidecars, and `other` files; `plan.cards` groups a video with same-dir and subdir sidecars and leaves ambiguous sidecars out; unchecking a video drops its sidecars via `normalizeSelection`.

**Verify:** `bun run test src/features/torrent-rename/model/plan.test.ts` passes; `bun run typecheck` passes (UI call-site renames included).

## Task 2: Model — relative-offset targets, suffix overrides, torrent-name gating

**Files:** `src/features/torrent-rename/model/plan.ts`, `src/features/torrent-rename/model/plan.test.ts`

1. TDD: add `suffixOverrides?: ReadonlyMap<number, string>` (default empty) to `ResolveRenamePlanParams`. Export `normalizeSidecarSuffix(raw: string): string`: trim; empty → `''`; otherwise remove `/`, `\`, and control characters, then ensure exactly one leading dot. Sidecar target filename uses the normalized override when present (even when empty), else the matched suffix. Add `suffix: string` to `RenameRow` (matched suffix for sidecars, `''` otherwise).
2. TDD: relative-offset sidecar directories. Export a pure helper (name it `relativeDirOffset(videoDir: string, sidecarDir: string): string | null`) — `''` when equal; the sub-path when `sidecarDir` is below `videoDir` (with `videoDir === ''` meaning every directory is below it); `null` when `sidecarDir` is a parent or disjoint. Sidecar target dir: offset `!== null` → join video target dir with the offset; offset `null` → sidecar's own `info.dir`. Cover: `Show.Title/s1/Video.mkv` + `Show.Title/s1/rus/Video.ru.srt` → `Show Title/Season 1/rus/S01E02.ru.srt` with Title+Season on; same-dir subtitle in the synthetic dir; in-place (both off) preserves both original directories; parent-directory and separate-tree (`Subs/`) sidecars keep their own directory verbatim while the video moves; video at torrent root with sidecar in a subfolder.
3. TDD: torrent-name gating and conditional series requirement. `Series is required` only when `includeTitle`. Torrent name `null` when Title is off or no selected videos; otherwise `Series` + optional ` (Year)` (Year on + valid) + optional ` Season N` (Season on + single resolved season). Keep the existing global `Year must be 4 digits` error when Title+Year are on. Update existing tests that asserted the old unconditional naming.
4. Preserve existing behavior otherwise: season/episode resolution, duplicate-target and existing-target errors, `canApply`.

**Verify:** `bun run test src/features/torrent-rename/model/plan.test.ts` passes; `bun run typecheck` passes.

## Task 3: UI — cards, master checkbox, suffix inputs

**Files:** `src/features/torrent-rename/ui/torrent-rename.vue`, `src/features/torrent-rename/ui/torrent-rename.test.ts`

1. Replace the directory-grouped preview table with **cards** rendered from `plan.cards` (row lookup by index): a card header with a master checkbox (`aria-label="Select card for <video path>"` or equivalent stable label), one season/episode pair for the video (editable only when the card is checked), the video row, and one row per sidecar showing original path, inherited season/episode read-only, an editable suffix input (`aria-label="<path> suffix"`, value = suffix override if present else `row.suffix`, disabled when the card is unchecked), and new-path preview + row errors.
2. Keep the flat table for rows not in any card (unmatched/ambiguous sidecars, sample/extra videos, `other` files): same columns as today minus suffix editing, checkboxes disabled.
3. State: add `suffixOverrides` (Map) cleared on `loadFiles` and on post-apply reload, but **not** cleared by the top-level settings watcher (which still clears `overrides` and still clears `includeYear` when Title turns off). `toggleCard(card)` adds/removes the whole card (video + sidecars) then runs `normalizeSelection`. `editSuffix(row, event)` writes the raw input value into `suffixOverrides`. `plan` computed passes `suffixOverrides`. Use `preselectCards` in `loadFiles` and post-apply reload.
4. Keep settings fields, Folders fieldset, confirm dialog, summary, footer counts, and apply flow unchanged except what the card model requires. Update the intro copy if it now misdescribes the preview (cards, not per-file checks).
5. Tests: update `torrent-rename.test.ts` — Title/Season checked by default; all sidecars selected via cards by default; toggling a card off unchecks video + sidecars; per-card season/episode editing; suffix input edits change the preview target and survive a top-level change; unmatched sidecars remain disabled in the flat table. Keep existing apply/pause/resume/partial-failure tests passing (adapt selectors as needed).

**Verify:** `bun run test src/features/torrent-rename/ui/torrent-rename.test.ts` passes; `bun run typecheck` and `bun run lint` pass.

## Task 4: E2E — cards, defaults, relative paths

**Files:** `e2e/pages/modals/torrent-rename.modal.ts`, `e2e/specs/modals.spec.ts`, `e2e/mocks/torrents.mock.ts` (only if a fixture shape must change)

1. Update the page object to the card UI: card master checkboxes, per-card season/episode, sidecar suffix inputs, flat-table rows.
2. Update/extend the three existing rename specs: default Title/Season on and sidecars preselected; a subfolder sidecar (`…/rus/…`) renaming to the synthetic dir + `rus/` offset; in-place case (Title+Season off) keeping original directories. Keep duplicate-target and partial-failure specs passing.
3. Run the rename specs only: `bun run e2e -- e2e/specs/modals.spec.ts -g "torrent rename"` (adjust to the local Playwright invocation if needed; report the exact command).

**Verify:** targeted Playwright run passes on both projects if feasible, otherwise report which project ran and why.

## Task 5: Docs — GLOSSARY.md and ADR

**Files:** `GLOSSARY.md` (new, repo root), `docs/adr/0001-rename-cards-relative-sidecar-paths.md` (new)

1. `GLOSSARY.md` in the domain-modeling format: single context, `## Language`, tight definitions only, no implementation detail. Terms: **Card**, **Sidecar**, **Sidecar suffix**, **Title**, **Season**, **In-place rename**, **Relative offset** (define each in 1–2 sentences; `_Avoid_` where a confusing synonym exists, e.g. Sidecar vs subtitle).
2. One ADR (`docs/adr/0001-…md`) recording: folders rebuilt for videos, sidecars anchored by relative offset from the video's directory (outside-subtree sidecars keep their own directory), Title/Season default on, torrent name gated by Title. Include Considered Options only for the rejected flattening and in-place-only alternatives. 1–3 sentence decision plus brief consequences if non-obvious.

**Verify:** `git diff --check` clean; no code changes in this task.

## Closing verification

Run, in order, and record results in the final report:

- `bun run lint` — Expected: no errors.
- `bun run format` — Expected: no errors.
- `bun run typecheck` — Expected: no errors.
- `bun run test` — Expected: all unit tests pass.
- `bun run build` — Expected: production build succeeds.
