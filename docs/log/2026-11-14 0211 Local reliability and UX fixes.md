# 2026-11-14 0211 Local reliability and UX fixes

## TL;DR
- What changed: Addressed the audit's 22 items locally, added compatibility/recovery regressions, and retained a preview at http://127.0.0.1:5185/. Preserved the intervening backup-folder revision.
- Why: User requested all fixes for local review before GitHub/live publication, explicitly prioritizing existing users and saved data.
- What didn't work: An early focus test exposed separate generated IDs in the model ref and React reducer; computing each action once fixed it. An early backup test incorrectly waited for the save chip to replace the intended backup notice; it now checks the actual saved record. Approved broader local execution was needed for dependencies, server, build, and browser checks. No final failing checks remain.
- Next: User review, real folder/reconnect and native printer acceptance, then explicit publication approval. No commit, push, or deployment occurred.

---

## Full notes

Read AGENTS.md, current state/decisions/source, spec/testing, and the audit. Preserved the full-width folder-name picker under Save backup file, concise tip, and removal of Use Downloads.

Compatibility:
- Kept schema 1, file envelope 3, storage namespaces, item IDs/codes, legacy aliases, old photo strings, and unknown fields. updatedAt/lastDownloadAt are additive index metadata.
- Undo is a three-way inverse with 30-second availability. Later edits survive; counters do not decrease; restored photos are written before success. Backup no longer purges recovery photos based on a requested download.
- Text flushes on pagehide/beforeunload/hidden visibility using the latest synchronous model. Project reads stage before selection, and external changes are detected before overwrite.
- Imports review existing projects, infer identity only from exact unique text, reject duplicate aliases, and retain omissions by default. Explicit removals are listed and undoable.
- Backup validation precedes selection. Photo restore/copy stages before indexing. Project creation writes its document before the index entry. Failed writes preserve the original project.
- Photo processing/write failures are visible. Replace/rotate/remove are undoable; crop reset, keyboard movement, pointer/touch drag, cleanup, project-specific keys, and per-gesture commits prevent stale updates and excessive writes.

UI:
- Room jump, text/issue search, fit-width viewing, persistent local-save and backup/download status, editor labels, keyboard uploads, inert sidebar, Escape, and focused new items.
- Contextual New/Revised/Complete toolbar; safe inline paste retains s-tag completion and block breaks.
- Description containment and preprint warnings; uncapped summary estimates, budgeted empty rooms, wrapping site conditions. Landscape paper and four-card layout remain.
- Unobscured example entry with scroll-away notice and one fictional cabinet image. Built-in image generation produced the asset; the optimized JPEG is 44,899 bytes and bundled in the old data-URL photo format. Prompt/provenance: public/examples/SOURCE.md.
- spec/testing/decisions updated. Future CI/deploy verification includes the browser suite; workflow edits were not published.

Validation:
- npm test: 84 passed.
- npm run test:browser: 22 passed in isolated Edge contexts on port 5180.
- Full lint, typecheck, production build, and git diff --check passed. Windows line-ending notices are normal.
- Cases cover legacy data/photos and unknown fields; later-edit Undo; backup/Undo/reload recovery; quick reload; reviewed import and opt-in removals; long text; rich paste; focus; newly added IDs/photo upload; full, invalid, and failed restore; duplicate; tab conflict; text/photo write failure; crop/reset; landscape print dimensions.
- Generated three-page PDF rendered and visually inspected at 792 × 612 pt per page, without editing controls. Manual in-app review covered navigation, formatting, fictional photo, narrow fit, and preserved backup card. Evidence: docs/local-review/2026-11-14/.

Temporary editing helper removed. Old logs were not edited. App remains runnable. No real/hosted project was manually edited/deleted. Tests use fresh contexts. Preview server 5185 and its marked in-app tab are retained; earlier previews were not stopped.

Remaining limits: actual folder permissions/reconnect, native printer and screen-reader acceptance, retained-photo storage growth, existing dependency findings, and the separately planned larger outline pane. Overflow requires shorter text rather than a new continuation layout.
