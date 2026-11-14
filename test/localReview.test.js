import test from "node:test";
import assert from "node:assert/strict";
import { undoChange } from "../src/undoPatch.js";
import { identifyImportedItems } from "../src/importReview.js";
import { mergeImportedNotes } from "../src/mergeNotes.js";
import { parseImportText } from "../src/importParser.js";
import { makeBlankProjectData, normalizeStoredData } from "../src/projectData.js";
import { loadProjectFromFile } from "../src/projectFile.js";

const item = (id, description, issueSeq, extra = {}) => ({ id, description, issueSeq, photo: null, photoPosition: null, ...extra });
const base = () => ({ ...makeBlankProjectData(), rooms: [{ id: "old-room", name: "Kitchen 102", nextItemIssueSeq: 3,
  items: [item("old-1", "Adjust cabinet reveal.", 1, { photo: "data:image/jpeg;base64,AA==" }), item("old-2", "Touch up paint.", 2)] }] });

test("Undo restores the removed item without erasing edits or items made afterward", () => {
  const before = base();
  const after = structuredClone(before);
  after.rooms[0].items.splice(0, 1);
  const current = structuredClone(after);
  current.project = "Later title";
  current.rooms[0].items[0].description = "Later edit";
  current.rooms[0].items.push(item("later", "Added later", 3));
  current.rooms[0].nextItemIssueSeq = 4;
  const restored = undoChange(before, after, current);
  assert.deepEqual(restored.rooms[0].items.map((entry) => entry.id), ["old-1", "old-2", "later"]);
  assert.equal(restored.rooms[0].items[0].photo, before.rooms[0].items[0].photo);
  assert.equal(restored.rooms[0].items[1].description, "Later edit");
  assert.equal(restored.rooms[0].nextItemIssueSeq, 4);
  assert.equal(restored.project, "Later title");
});

test("Undo an import preserves a subsequent description edit on a matched item", () => {
  const before = base();
  const after = structuredClone(before);
  after.rooms[0].items[0].description = "Imported edit";
  after.rooms[0].items.splice(1, 1);
  const current = structuredClone(after);
  current.rooms[0].items[0].description = "Edited after import";
  const restored = undoChange(before, after, current);
  assert.equal(restored.rooms[0].items[0].description, "Edited after import");
  assert.equal(restored.rooms[0].items[1].id, "old-2");
});

test("Undo of photo replacement restores only the photo, preserving later text", () => {
  const before = base();
  const after = structuredClone(before);
  after.rooms[0].items[0].photo = "new-photo";
  const current = structuredClone(after);
  current.rooms[0].items[0].description = "Later text";
  const restored = undoChange(before, after, current);
  assert.equal(restored.rooms[0].items[0].photo, before.rooms[0].items[0].photo);
  assert.equal(restored.rooms[0].items[0].description, "Later text");
});

test("Undo restores a removed site condition while preserving a later line edit", () => {
  assert.deepEqual(undoChange(["Protect flooring", "Maintain dust control"], ["Maintain dust control"], ["Later dust-control edit"]),
    ["Protect flooring", "Later dust-control edit"]);
});

test("photo Undo restores its associated crop and preserves a later replacement", () => {
  const before = item("id", "Text", 1, { photo: "old", photoPosition: { x: 20, y: 40, scale: 1 } });
  const after = { ...before, photo: "new", photoPosition: { x: 50, y: 50, scale: 1 } };
  const cropped = { ...after, photoPosition: { x: 60, y: 70, scale: 2 } };
  assert.deepEqual(undoChange(before, after, cropped).photoPosition, before.photoPosition);
  const replacedLater = { ...after, photo: "third" };
  assert.deepEqual(undoChange(before, after, replacedLater), replacedLater);
});

test("identical uncoded re-import preserves existing identities, sequences and photos", () => {
  const before = base();
  const parsed = identifyImportedItems(before, parseImportText("- Kitchen 102\n    - Adjust cabinet reveal.\n    - Touch up paint."));
  const { data, counts } = mergeImportedNotes(before, parsed, { removeMissing: false });
  assert.deepEqual(data.rooms[0].items, before.rooms[0].items);
  assert.equal(counts.newCount, 0);
  assert.equal(counts.removedCount, 0);
});

test("safe import keeps omitted items and treats ambiguous descriptions as additions", () => {
  const before = base();
  before.rooms[0].items[1].description = before.rooms[0].items[0].description;
  const parsed = identifyImportedItems(before, parseImportText("- Kitchen 102\n    - Adjust cabinet reveal."));
  assert.equal(parsed.rooms[0].items[0].issueCode, null);
  const { data, counts } = mergeImportedNotes(before, parsed, { removeMissing: false });
  assert.equal(data.rooms[0].items.length, 3);
  assert.equal(counts.removedCount, 0);
  assert.equal(data.rooms[0].items[0].id, "old-1");
});

test("legacy issue aliases still preserve item identity in reviewed imports", () => {
  const before = { ...makeBlankProjectData(), generalNotes: [item("legacy", "Old note", 7)], nextGeneralIssueSeq: 8 };
  const parsed = identifyImportedItems(before, parseImportText("- General\n    - GN-07: Updated note"));
  const { data } = mergeImportedNotes(before, parsed, { removeMissing: false });
  assert.equal(data.generalNotes[0].id, "legacy");
  assert.equal(data.generalNotes[0].issueSeq, 7);
});

test("duplicate legacy aliases cannot silently overwrite one item twice", () => {
  const before = { ...makeBlankProjectData(), generalNotes: [item("legacy", "Old note", 7)], nextGeneralIssueSeq: 8 };
  assert.throws(() => identifyImportedItems(before, parseImportText("- General\n    - GN-07: One edit\n    - GEN-07: Another edit")), /more than once/);
});

test("pre-schema backup with legacy photo strings remains readable", async () => {
  const legacy = { ...base(), customFutureField: { preserved: true } };
  delete legacy.schemaVersion;
  const payload = { _punchlistFile: true, _version: 2, data: legacy, photos: { "old-1": "data:image/jpeg;base64,AA==" } };
  const loaded = await loadProjectFromFile({ text: async () => JSON.stringify(payload) });
  const restored = normalizeStoredData(loaded.data, loaded.photos);
  assert.equal(restored.rooms[0].items[0].id, "old-1");
  assert.equal(restored.rooms[0].items[0].photo, payload.photos["old-1"]);
  assert.deepEqual(restored.customFutureField, { preserved: true });
});

test("malformed or newer backups are rejected before changing a project", async () => {
  for (const payload of [null, { _punchlistFile: true, data: { rooms: "bad" } },
    { _punchlistFile: true, _version: 99, data: base() },
    { _punchlistFile: true, data: { ...base(), siteConditions: [{}] } }]) {
    await assert.rejects(loadProjectFromFile({ text: async () => JSON.stringify(payload) }));
  }
});
