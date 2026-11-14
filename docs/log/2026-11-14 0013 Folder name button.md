# 2026-11-14 0013 Folder name button

## TL;DR
- What changed: current destination name and folder icon are one bordered
  button; separate Choose and icon-only Change controls removed. Regular-weight
  Backup folder label and a short tip: "Click to choose a backup subfolder."
- Why: user requested a cleaner panel and asked whether Downloads can be default.
- What didn't work: a cropped browser screenshot captured the wrong region;
  the normal full screenshot captured the actual visible panel correctly.
- Next: user visual acceptance and actual folder write/reconnect check; no push.

---

## Full notes

Only ProjectSidebar.jsx and related backup CSS changed in this follow-up.
The same onChooseBackupFolder handler is attached to the folder-name button
in default, selected, and lapsed-permission states. The accessible name includes
its current destination; long names still truncate. The attached placement under
Save backup file remains. The pending warning is shorter and Reconnect remains.
Removed the unused styles for the previous label row and action row.

Clarified to the user that Downloads can receive individual files normally;
the browser restriction is on granting access to the whole Downloads folder.
Kept the existing download default and backup/permission logic.

Targeted component lint and Vite build passed. No new unit tests for this
presentation-only change; the preceding audit passed the full 72-test suite.
The in-app browser showed the updated label, folder-name button, and short tip.
Saved JSON Exports/backup-controls-compact.png (ignored), and kept the local
preview open at http://127.0.0.1:5174/ with More actions expanded. Actual folder
permissions and writes were not exercised. No commit, push, or deployment.

Preserved all findings and known issues from the separate UI/UX audit.
