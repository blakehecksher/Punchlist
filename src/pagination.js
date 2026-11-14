import { getLayoutMetrics } from "./layout.js";

export const GENERAL_NOTES_SECTION_ID = "__general_notes__";
export const SUMMARY_ROWS_FIRST = 20;
export const SUMMARY_ROWS_OTHER = 30;
// Site conditions share the first detail page with the punch-list cards when
// they are short. Keep that page to one item row (two cards) so the cards do
// not compete with a second row for the remaining vertical space.
export const MAX_SITE_CONDITIONS_WITH_FIRST_PAGE_ITEMS = 6;
export const FIRST_PAGE_ROWS_WITH_SITE_CONDITIONS = 1;
const SUMMARY_DESC_CHARS_PER_LINE = 125;
const EMPTY_ROOM_ROW_COST = 0.25;

function buildSections(data) {
  return [
    {
      sectionId: GENERAL_NOTES_SECTION_ID,
      kind: "generalNotes",
      title: data.generalNotesTitle || "General",
      items: data.generalNotes,
    },
    ...data.rooms.map((room) => ({
      sectionId: room.id,
      kind: "room",
      title: room.name,
      items: room.items,
    })),
  ];
}

function createRowGroup() {
  return {
    type: "rowGroup",
    sections: [],
    usedCols: 0,
  };
}

export function paginate(data, layout) {
  return paginateDetail(data, layout);
}

function estimateSummaryEntryRows(entry) {
  // Descriptions are HTML: line breaks are <br>, not "\n", and tag characters
  // must not count toward the wrapped-line estimate.
  const description = `${entry.description ?? ""}`
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .trim();
  if (!description) return 1;

  const estimatedRows = description
    .split(/\n+/)
    .reduce(
      (total, line) =>
        total + Math.max(1, Math.ceil(line.trim().length / SUMMARY_DESC_CHARS_PER_LINE)),
      0,
    );

  return Math.max(1, estimatedRows);
}

export function paginateSummary(entries) {
  if (entries.length === 0) return [];

  const pages = [];
  let index = 0;
  let isFirstPage = true;

  while (index < entries.length) {
    const rows = isFirstPage ? SUMMARY_ROWS_FIRST : SUMMARY_ROWS_OTHER;
    const page = [{ type: "header" }];
    const summaryEntries = [];
    let usedRows = 0;

    if (isFirstPage) page.push({ type: "siteConditions" });

    while (index < entries.length) {
      const lineSpan = Math.min(estimateSummaryEntryRows(entries[index]), rows);
      if (summaryEntries.length > 0 && usedRows + lineSpan > rows) break;

      summaryEntries.push({
        ...entries[index],
        lineSpan,
      });
      usedRows += lineSpan;
      index += 1;
    }

    page.push({
      type: "summary",
      entries: summaryEntries,
      rows,
      usedRows,
    });
    pages.push(page);
    isFirstPage = false;
  }

  return pages;
}

export function getFirstPageItemRows(siteConditions, defaultRows) {
  if (!Array.isArray(siteConditions) || siteConditions.length === 0) {
    return defaultRows;
  }

  return siteConditions.length > MAX_SITE_CONDITIONS_WITH_FIRST_PAGE_ITEMS
    ? 0
    : FIRST_PAGE_ROWS_WITH_SITE_CONDITIONS;
}

export function paginateDetail(data, layout, options = {}) {
  const { columns, firstPageRows: defaultFirstPageRows, otherPageRows } =
    getLayoutMetrics(layout);
  const { includeSiteConditions = true, includeDocumentEnd = false } = options;
  const pages = [];
  const sections = buildSections(data);
  const firstPageRows = includeSiteConditions
    ? getFirstPageItemRows(data.siteConditions, defaultFirstPageRows)
    : defaultFirstPageRows;
  const hasPunchItems = sections.some((section) => section.items.length > 0);

  let isFirstPage = true;
  let rowsUsed = 0;
  let currentPage = [{ type: "header" }];
  if (includeSiteConditions) currentPage.push({ type: "siteConditions" });
  let openRowGroup = null;

  const rowsForPage = () =>
    includeSiteConditions && isFirstPage ? firstPageRows : otherPageRows;

  const flushPage = () => {
    pages.push(currentPage);
    currentPage = [{ type: "header" }];
    rowsUsed = 0;
    isFirstPage = false;
  };

  const flushRowGroup = () => {
    if (!openRowGroup) return;
    if (rowsUsed + 1 > rowsForPage()) flushPage();
    currentPage.push({
      type: "rowGroup",
      sections: openRowGroup.sections,
      columns,
    });
    rowsUsed += 1;
    openRowGroup = null;
  };

  // A long site-condition list gets a page of its own. Starting the item
  // loop after this flush keeps the first page intentionally free of cards;
  // otherwise flexbox would shrink the cards to whatever space remains.
  if (includeSiteConditions && firstPageRows === 0 && hasPunchItems) {
    flushPage();
  }

  sections.forEach((section) => {
    if (section.items.length === 0) {
      flushRowGroup();
      // An empty room still prints its heading and occupies screen space.
      // The empty General control is screen-only and keeps its old zero cost.
      const cost = section.kind === "generalNotes" ? 0 : EMPTY_ROOM_ROW_COST;
      if (cost && rowsUsed + cost > rowsForPage()) flushPage();
      currentPage.push({
        type: "sectionEmpty",
        section: {
          ...section,
          cont: false,
          span: columns,
        },
        columns,
      });
      rowsUsed += cost;
      return;
    }

    let startIndex = 0;
    let cont = false;

    while (startIndex < section.items.length) {
      if (!openRowGroup) {
        if (rowsUsed + 1 > rowsForPage()) flushPage();
        openRowGroup = createRowGroup();
      }

      const available = columns - openRowGroup.usedCols;
      if (available === 0) {
        flushRowGroup();
        continue;
      }

      const span = Math.min(available, section.items.length - startIndex);
      openRowGroup.sections.push({
        ...section,
        cont,
        span,
        items: section.items.slice(startIndex, startIndex + span),
      });
      openRowGroup.usedCols += span;
      startIndex += span;
      cont = true;

      if (openRowGroup.usedCols === columns) flushRowGroup();
    }
  });

  flushRowGroup();
  if (includeDocumentEnd) {
    if (rowsUsed + 1 > rowsForPage()) flushPage();
    currentPage.push({ type: "documentEnd" });
    rowsUsed += 1;
  }
  if (currentPage.length > 1) pages.push(currentPage);

  return pages;
}
