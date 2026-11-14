# 2026-11-13 2340 Backup control review

## TL;DR
- What changed: joined the folder panel beneath Save backup file, removed Use
  Downloads and its UI handler, and replaced Change with an accessible folder
  icon. Kept the initial Choose prompt and existing title/value emphasis.
- Why: make the destination visibly belong to the save action and correct the
  misleading advice to choose Documents itself.
- What didn't work: restricted network blocked the initial clone/install;
  normal approved access resolved both. Restricted build access also required
  approved execution. The browser screenshot API timed out once; the standard
  screenshot method worked. No application failure remained in these checks.
- Next: user review and native folder selection/write/reconnect acceptance;
  no commit, push, or deployment until requested.

---

## Full notes

Source was cloned from blakehecksher/Punchlist master into the initially empty
workspace. This is a GitHub Pages app, not a hosted Sites project.

Changed ProjectSidebar.jsx, its relevant styles, and the unused Use Downloads
handler/import/prop in PunchListApp.jsx. The folder icon has a button border,
hover and keyboard focus styles, tooltip, and accessible name. Reconnect keeps
its full-width action and truthful Downloads fallback. Folder-name ellipsis
remains in place. No backup writing or permission logic changed.

Chromium's current blocklist explicitly blocks selecting the entire Desktop,
Documents, and Downloads directories with kDontBlockChildren. Ordinary
subfolders are allowed. The warning about system files is browser-owned and
cannot be changed by this app. A normal downloaded file can still land in
Downloads without granting directory access.
Source: https://chromium.googlesource.com/chromium/src/+/refs/heads/main/chrome/browser/file_system_access/chrome_file_system_access_permission_context.cc#491

Validation: all 72 existing tests pass; data-layer TypeScript check passes;
targeted ESLint for both changed JSX files passes; Vite production build
passes. The initial npm typecheck/build commands could not find their tool
shims under restricted execution; direct Node typecheck succeeded and approved
npm build succeeded. No new implementation-mirroring tests were added.

Local preview returned HTTP 200 at http://127.0.0.1:5174/ (5173 already in use).
Opened Edge, expanded More actions, closed the import panel, and inspected the
actual default layout. Saved its screenshot to the ignored JSON Exports folder
and kept the tab open for review. Native folder selection, a real write, the
selected icon, and revoked-permission reconnect were not exercised. The local
origin has separate storage from GitHub Pages.

npm ci reports 15 inherited dependency vulnerabilities (2 low, 2 moderate,
11 high); dependency changes were not part of this request. An untracked
2026-11-13-ux-review audit folder appeared from other work and was left alone.
