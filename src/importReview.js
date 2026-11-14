import { formatIssueCode } from "./issueIds.js";
import { normalizeRoomKey } from "./items.js";
import { buildIssueCodeIndex } from "./mergeNotes.js";

const textKey = (html) => String(html || "").replace(/<[^>]*>/g, " ")
  .replace(/&nbsp;/gi, " ").replace(/\s+/g, " ").trim();

// Only an exact, unique description can infer identity without an issue code.
// Similar-looking or duplicate descriptions remain additions for user review.
function identify(items, imported, kind, title) {
  const codes = buildIssueCodeIndex(items, kind, title);
  const reserved = new Set();
  for (const item of imported) {
    const index = item.issueCode ? codes.get(item.issueCode.toUpperCase()) : undefined;
    if (index === undefined) continue;
    if (reserved.has(index)) throw new Error(`This outline mentions ${formatIssueCode(kind, title, items[index].issueSeq)} more than once. Remove the duplicate code before importing.`);
    reserved.add(index);
  }
  return imported.map((item) => {
    if (item.issueCode) return item;
    const key = textKey(item.description);
    const candidates = items.filter((old) => textKey(old.description) === key);
    if (!key || candidates.length !== 1 || imported.filter((entry) => textKey(entry.description) === key).length !== 1) return item;
    const code = formatIssueCode(kind, title, candidates[0].issueSeq);
    const index = items.indexOf(candidates[0]);
    if (reserved.has(index)) return item;
    reserved.add(index);
    return { ...item, issueCode: code };
  });
}

export function identifyImportedItems(state, parsed) {
  const rooms = new Map();
  for (const room of parsed.rooms) {
    const key = normalizeRoomKey(room.name);
    if (rooms.has(key)) rooms.get(key).items.push(...room.items);
    else rooms.set(key, { ...room, items: [...room.items] });
  }
  return {
    ...parsed,
    generalNotes: identify(state.generalNotes, parsed.generalNotes, "generalNotes", state.generalNotesTitle),
    rooms: [...rooms.values()].map((room) => {
      const existing = state.rooms.find((entry) => normalizeRoomKey(entry.name) === normalizeRoomKey(room.name));
      return { ...room, items: identify(existing?.items || [], room.items, "room", existing?.name || room.name) };
    }),
  };
}
