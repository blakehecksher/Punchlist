# State
_Last updated: 2026-11-14_

## Current focus
User approved the reliability/UX preview and authorized GitHub publication.
Publishing the approved release and following its GitHub checks. Local handoff:
docs/local-review/2026-11-14/README.md. Original audit is retained separately.

## What's working
- The audit's 22 items are addressed locally. Existing folder-name backup
  button, attached destination card, short tip, and removal of Use Downloads
  are preserved.
- Undo preserves later edits, restores photo bytes, and keeps sequence counters
  increasing. Quick reload flushes pending text. Failed reads do not select or
  overwrite an unreadable record; other-tab changes raise a conflict warning.
- Re-import reviews changes, preserves identities for explicit codes/exact
  unique text, rejects duplicate aliases, and keeps omitted items by default.
- Photos have visible failures, Replace, Reset, keyboard/pointer crop, and Undo.
  Backup restores and duplicates stage photos before indexing the new project.
- Navigation/search, contextual formatting, field/file labels, inert sidebar,
  new-item focus, fit-width viewing, and browser-local saving status work.
- Long text is contained and warned before print; conditions wrap; empty rooms
  consume page budget. Fixed landscape/four-card print layout remains.
- Schema 1, envelope 3, storage keys, issue aliases, legacy photo strings, and
  unknown fields remain compatible. New index timestamps are additive.
- 84 unit tests, 22 isolated Edge browser tests, full lint, data typecheck,
  production build, and whitespace checks pass. Three-page sample PDF visually
  checked at 792 × 612 pt; editing controls are omitted.

## In progress
- User visual acceptance is complete. Preview 5185 and
  its in-app tab are retained. Tests use separate disposable contexts on 5180.
- Actual backup folder grant/write, permission loss/reconnect, native printer,
  and screen-reader acceptance remain hands-on checks. No real folder grants
  were changed during this work.

## Known issues
- Data remains browser-local; project deletion remains permanent.
- Recovery photos are retained until explicit project deletion. This costs
  storage but avoids invalidating Undo or trusting unverified downloads.
- Long descriptions require shortening when flagged; automatic continuation
  cards are not implemented. Browser-level Print bypasses app buttons and
  includes the warning if content still does not fit.
- Components/importers are not generally typechecked; only the opt-in data
  layer is. Existing dependency audit findings (15) remain outside this pass.
- The larger model-bound outline editor stays planned; legacy issuance snapshot
  storage remains dormant until project deletion.

## Next actions
1. Push the approved release and verify GitHub CI and Pages deployment.
2. Complete real backup-folder/reconnect and native printer acceptance. Use an
   older real backup in a disposable project for an additional comparison.
3. Retain the local QA captures privately; publish code, tests, and notes only.

## How to verify
Run npm test, npm run test:browser, npm run lint, npm run typecheck, npm run build.
Browser tests cover legacy data/photos, Undo plus later edits, backup/Undo/reload,
quick reload, re-import/removals, paste, overflow, focus, new photo IDs, restore,
failures, duplication, tab conflicts, crop reset, and landscape sizing. Manual
preview uses the fictional example; no real/hosted project was edited/deleted.
See docs/testing.md for remaining native acceptance checks. App is runnable.

## Recent logs
- docs/log/2026-11-14 1742 Publish reliability release.md — user approval,
  final release checks, publication, and deployment verification.
- docs/log/2026-11-14 0211 Local reliability and UX fixes.md — local fixes,
  compatibility strategy, passing checks, preview, and remaining acceptance.
- docs/log/2026-11-14 0013 Folder name button.md — preserved backup revision.
- docs/log/2026-11-13 2347 UI UX audit.md — original findings and reproductions.
