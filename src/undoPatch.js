// Three-way Undo: reverse only this action, leaving later edits in place.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const object = (value) => value && typeof value === "object" && !Array.isArray(value);
const keyed = (values) => values.every((value) => object(value) && typeof value.id === "string");

export function undoChange(before, after, current) {
  if (same(before, after)) return current;
  if (Array.isArray(before) && Array.isArray(after) && Array.isArray(current) &&
      keyed(before) && keyed(after) && keyed(current)) {
    const oldById = new Map(before.map((value) => [value.id, value]));
    const newById = new Map(after.map((value) => [value.id, value]));
    const result = current.flatMap((value) => {
      const old = oldById.get(value.id);
      const changed = newById.get(value.id);
      if (!old && changed) return same(changed, value) ? [] : [value];
      return old && changed ? [undoChange(old, changed, value)] : [value];
    });
    // Restore removed records beside their surviving neighbours, without
    // reordering records added or moved by the user after the action.
    before.forEach((value, index) => {
      if (newById.has(value.id) || result.some((entry) => entry.id === value.id)) return;
      const next = before.slice(index + 1).find((entry) => result.some((v) => v.id === entry.id));
      const previous = before.slice(0, index).reverse().find((entry) => result.some((v) => v.id === entry.id));
      const insertAt = next ? result.findIndex((entry) => entry.id === next.id)
        : previous ? result.findIndex((entry) => entry.id === previous.id) + 1 : result.length;
      result.splice(insertAt, 0, value);
    });
    return result;
  }
  if (Array.isArray(before) && Array.isArray(after) && Array.isArray(current)) {
    if (same(current, after)) return before;
    if (before.length === after.length && current.length === after.length) {
      return current.map((value, index) => undoChange(before[index], after[index], value));
    }
    // String lists (site conditions and ending dates) predate record IDs.
    // Recover a removed line while preserving later edits to surviving lines.
    let cursor = 0;
    const removals = [];
    for (const value of before) {
      if (cursor < after.length && same(value, after[cursor])) cursor += 1;
      else removals.push({ value, index: cursor });
    }
    if (cursor === after.length) {
      const result = [...current];
      let inserted = 0;
      for (const { value, index } of removals) {
        result.splice(Math.min(index + inserted, result.length), 0, value);
        inserted += 1;
      }
      return result;
    }
    return current;
  }
  if (object(before) && object(after) && object(current)) {
    const result = { ...current };
    const photoChanged = "photo" in before && "photo" in after && !same(before.photo, after.photo);
    for (const key of new Set([...Object.keys(before), ...Object.keys(after)])) {
      if (photoChanged && (key === "photo" || key === "photoPosition")) continue;
      // Issue sequences must never go backwards or reuse a printed code.
      if (key === "nextItemIssueSeq" || key === "nextGeneralIssueSeq") {
        result[key] = Math.max(before[key] || 1, after[key] || 1, current[key] || 1);
      } else if (!same(before[key], after[key])) {
        if (!(key in before) && same(current[key], after[key])) delete result[key];
        else result[key] = undoChange(before[key], after[key], current[key]);
      }
    }
    if (photoChanged && same(current.photo, after.photo)) {
      result.photo = before.photo;
      result.photoPosition = before.photoPosition;
    }
    return result;
  }
  return same(current, after) ? before : current;
}

export const allItems = (data) => [...data.generalNotes, ...data.rooms.flatMap((room) => room.items)];
