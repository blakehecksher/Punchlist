# Spec

## Product promise
Punch List turns a room-based outline into numbered items with photos and a
clean landscape PDF. It is a document tool for the author, not a contractor
workflow suite. Accounts, assignments, notifications, and project-management
queues remain out of scope.

## Working document and output
- Each project is one continuously editable punch list. Preview / Print PDF
  produces a document version; the PDF is the distributed record.
- End of Punch List contains optional, individually editable date lines.
  Add issue date supplies a starting value from the document date.
- No locks, correction workflows, or immutable issuance snapshots are created.
  Legacy issuance dates still migrate into the ending lines on load. Dormant
  old snapshot storage is retained until explicit project deletion.
- The PDF remains 11 × 8.5 inches landscape. Detail pages retain the fixed
  four-card, two-row layout, repeated room headers, and optional summary first.
  Screen-only Fit width changes zoom, never print dimensions.
- Long text is constrained to its page and flagged visibly when it does not
  fit. The app's print action is disabled until the overflow is resolved;
  browser-level printing also carries the visible warning. Site conditions
  wrap. Summary row estimates are no longer capped at three lines.

## Editing and navigation
- New users see an isolated editable example, with a fictional cabinet photo,
  before opening Import. Importing from it creates a separate real project.
- Import-first authoring remains the primary workflow. Notes may be pasted or
  loaded from Word, Markdown, or text. Rooms are top-level lines; indented
  lines are items. Direct card and summary editing supports later changes.
- Item numbers are persistent identities. Deleting one item does not renumber
  others. General uses GEN, Exterior uses EXT, and unnumbered rooms use 000.
  Older GN, RM, and 000 aliases remain accepted during re-import.
- Existing projects receive an import review before changes are applied.
  Explicit issue codes match first. Exact, unique uncoded descriptions may
  identify an existing item; ambiguous descriptions are additions. Existing
  items omitted from the outline are kept unless the user explicitly selects
  removal in the imported rooms. Matched items retain IDs, numbers, and photos.
- Underline means new, bold means revised, and strikethrough means complete.
  Formatting remains the source of truth. The card/summary toolbar uses these
  names; keyboard shortcuts and multiline paste preserve supported markup.
- Add item focuses the new description. Closed panels are inert. Editors and
  file controls have names and keyboard access; Escape closes auxiliary panes.
- Go to room and text/issue-code search navigate the paginated document.
  Room sorting remains an explicit action; renaming does not reorder rooms.
- Photos support add/drop, replace, rotation, zoom, crop reset, and keyboard
  crop movement. Processing and write failures are visible. Changing projects
  remounts photo controls so pending reads cannot target another document.

## Storage, backups, and recovery
- Existing text keys, photo database keys, schema version 1, and backup file
  envelope version 3 remain compatible. Older records without schemaVersion
  and older bare-string photo entries remain supported; unknown fields survive.
- Text saves after a short debounce and flushes synchronously on pagehide,
  beforeunload, or hidden visibility. Recent sorts by an additive updatedAt
  timestamp, with the old document date as a fallback for older records.
- A failed project read never selects its key or saves defaults over it.
  Failed text/photo persistence is shown in a persistent warning. Concurrent
  tabs are detected and blocked from silently overwriting a changed record.
- Undo reverses the recorded change against the current document, preserving
  later unrelated edits. Removal, clear, import, and photo changes have a
  30-second Undo opportunity. Restored photo bytes are written before the
  restored image is presented as saved. Sequence counters never move backward.
- Backup includes all stored project photos plus the currently displayed
  photos/crops. A failed photo crop write can therefore still be backed up.
- Backups default to individual Downloads files. An optional folder is chosen
  using the existing full-width folder-name button beneath Save backup file.
  Permission loss reports Downloads and offers Reconnect. Use Downloads stays
  removed per the user's request. Folder-write failure falls back to download.
- A completed folder write is recorded as a backup. A browser download is
  reported and recorded as requested, with a reminder to check the file.
  Initiating a download is not treated as proof that a file reached disk.
- Automatic orphan-photo deletion is disabled. Recovery photos are retained
  until explicit project deletion, avoiding cleanup that invalidates Undo or
  depends on an unverified download. This costs storage but preserves recovery.
- Backup load validates the envelope and document shape before selecting a
  project. Malformed/newer files fail visibly without replacing the open
  document. Text and photos are restored into a separate new project.
- Project deletion keeps the established two-click confirmation and backup-age
  disclosure. It remains permanent, including the project's photo namespace.

## Planned editing model
A future persistent outline pane remains a view of the real model: every line
binds to an item ID; normal typing never serializes and re-parses the whole
project. Enter creates an item; Tab/Shift+Tab change outline level. Parsing is
reserved for external paste/file import. This pane is not part of the current
local reliability pass. New insertions use the next unused code rather than
renumbering their neighbours.

## Verification boundaries
Automated unit and isolated browser checks cover legacy data, persistence,
Undo, import identity, photo recovery, file restore, conflict handling, and
print sizing. Final user review, real folder permission/reconnect, and native
printer behavior remain necessary before publication. No local preview is
itself a deployment.
