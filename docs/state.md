# State
_Last updated: 2026-11-14_

## Current focus
Approved reliability/UX release is published at
https://blakehecksher.github.io/Punchlist/.
Application commit: 2c2e484e37ba4b4e1765d09c90bcf51e7b6dc563.
GitHub CI and Pages deployment succeeded; the live assets were verified.

## What's working
- All 22 audit items are addressed. The user's folder-name backup button,
  attached destination card, short tip, and removal of Use Downloads remain.
- Undo preserves later edits and photo recovery; text flushes on quick reload;
  unreadable projects and other-tab changes cannot silently overwrite records.
- Reviewed import preserves existing identities for explicit codes/exact unique
  text. Omissions stay by default; duplicate aliases are rejected.
- Photos have visible errors, replace/reset, keyboard/pointer crop, and Undo.
  Restores and duplicates stage photos before indexing the new project.
- Navigation/search, contextual formatting, editor/file labels, inert sidebar,
  new-item focus, fit-width, and browser-local save/backup status work.
- Long text is contained and warned; conditions wrap; empty rooms consume page
  budget. Landscape paper size and the four-card layout remain unchanged.
- Schema 1, file envelope 3, storage keys, issue aliases, legacy photo strings,
  and unknown fields remain compatible. Index timestamps are additive.
- 84 unit tests, 22 browser tests, lint, typecheck, and build passed locally and
  in GitHub verification. The live page serves index-UKshzwrv.js and
  index-J3EnKvMF.css and loaded without console warnings/errors.

## In progress
- No publication work remains. User approved the local preview and GitHub push.
- Actual folder grant/write, permission loss/reconnect, native printer, and
  screen-reader acceptance remain disclosed manual checks; no grants changed.

## Known issues
- Data remains browser-local; project deletion remains permanent.
- Recovery photos remain until project deletion, using additional storage.
- Flagged long descriptions require shortening; automatic continuation cards
  are not implemented. Browser Print bypasses the app's guarded print button.
- Components/importers are not generally typechecked. Existing dependency audit
  findings (15) remain outside this release. GitHub also warns that the older
  action runtime needs a separate maintenance update; current workflows passed.
- The larger model-bound outline pane stays planned. Legacy snapshot storage
  remains dormant until project deletion.

## Next actions
1. Use the live release; perform folder/reconnect and native printer checks
   when convenient, with a disposable project or recoverable backup.
2. Address dependency/action-runtime maintenance separately from this release.
3. Continue the planned model-bound outline pane only when requested.

## How to verify
Run npm test, npm run test:browser, npm run lint, npm run typecheck, npm run build.
CI: https://github.com/blakehecksher/Punchlist/actions/runs/43649674397
Pages: https://github.com/blakehecksher/Punchlist/actions/runs/43649674378
Native acceptance details remain in docs/testing.md. Local QA folders are
ignored because captures can include browser-local project names; no new
captures were published. Local preview on 5185 remains available if running.

## Recent logs
- docs/log/2026-11-14 1742 Publish reliability release.md — approval, final
  checks, commit/push, successful CI/deployment, and live verification.
- docs/log/2026-11-14 0211 Local reliability and UX fixes.md — implementation
  and compatibility strategy.
- docs/log/2026-11-14 0013 Folder name button.md — preserved backup revision.
