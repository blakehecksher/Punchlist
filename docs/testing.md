# Testing

## Local checks

Run each required check independently:

    npm test
    npm run lint
    npm run typecheck
    npm run build
    npm run test:browser

The unit suite covers the parser, pagination, issue identities, project-store
round trips, backup naming and folder writes, legacy normalization, example
refresh, export formatting, and ending-date migration. The reliability tests
also cover three-way Undo, safe reviewed import, old backup/photo formats,
unknown-field preservation, and invalid/newer-file rejection.

Type checking remains opt-in JSDoc for the data layer, with shared shapes in
src/types.d.ts. Components have not undergone a general TypeScript migration.

## Browser regression suite

Playwright uses an isolated disposable browser context on port 5180. On Windows
it uses installed Edge; CI uses Chromium. It never opens the user's normal
browser profile or edits hosted storage. A server started by the runner is
closed when the suite finishes. CI and the deploy verification job run this
suite before publication. For a fresh non-Windows setup install its browser:

    npx playwright install --with-deps chromium

Checked-in cases cover:
- Pre-schema project and legacy photo strings; stable IDs and unknown fields.
- Undo after a later unrelated text edit.
- Remove a photographed item, download backup, Undo, and reload.
- Immediate reload during pending text save.
- Unchanged uncoded re-import, advance review, and photo/number preservation.
- Long descriptions remaining within page bounds, warning, disabled print.
- Pasted s-tag completion and paragraph breaks surviving reload.
- Closed-sidebar keyboard behavior and new-item focus.
- Photo removal/Undo and intentional removal surviving reload.
- Unobscured example entry and isolation of real imports.
- Visible text-quota errors without overwriting the prior record.
- Newly added item IDs and uploaded-photo persistence.
- Full backup restore with IDs, unknown fields, and photos.
- Invalid backup rejection without changing the active project/index.
- Another-tab conflict warning and deliberate saved-copy reopening.
- Photo write failure preserving the original image.
- Fit-width screen view with unchanged landscape PDF dimensions.

Failures retain a trace and context under test-results (ignored by Git).
The print-sizing case also writes a sample landscape PDF there for inspection.
Tests do not send documents or photos to an external service.

## Manual acceptance before publication

- Inspect the local UI at normal and narrow widths; check Go to room, search,
  formatting controls, import review, and fit-width viewing.
- Choose a dedicated backup subfolder. Confirm the folder-name button opens
  the picker, a real write lands there, and repeated filenames get suffixes.
- Revoke permission, reload, reconnect or cancel/refuse the prompt, and confirm
  the actual destination and warning remain accurate. Do not claim Downloads
  requests completed until the file can be inspected.
- Inspect native landscape Print/PDF with short/long site conditions, long
  descriptions, many rooms, and ending-date lines. Ensure no clipped content,
  controls, warning-free overflow, blank extra pages, or missing photos.
- Review a backup from an actual earlier release in a disposable local project
  and compare IDs, item text/formatting, photos/crops, metadata, and date lines.
- Test keyboard-only operation and a real screen reader. The automated checks
  are not a claim of full accessibility compliance.

Automatic orphan cleanup is deliberately off. A backup must never invalidate
an active Undo or trigger deletion based solely on download initiation. Old
photoGc unit tests remain to document the older helper's safety rules; that
helper is not called by the current backup path.

Additional checked-in browser cases cover unreadable project isolation,
intentional import removals and Undo, keyboard crop/reset persistence, failed
photo restore before indexing, and duplicate photo/ID preservation.
