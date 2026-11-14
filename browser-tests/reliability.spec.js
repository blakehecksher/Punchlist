import { test, expect } from "@playwright/test";
import { makeBlankProjectData } from "../src/projectData.js";
import { EXAMPLE_PROJECT } from "../src/exampleProject.js";
import { readFile } from "node:fs/promises";
import { Buffer } from "node:buffer";

const photo = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a/wAAAABJRU5ErkJggg==";
const fixture = () => ({ ...makeBlankProjectData(), project: "Legacy compatibility test", customField: "keep me", rooms: [
  { id: "legacy-room", name: "Kitchen 102", nextItemIssueSeq: 3, items: [
    { id: "legacy-1", issueSeq: 1, description: "Adjust cabinet reveal." },
    { id: "legacy-2", issueSeq: 2, description: "Touch up paint." },
  ] }, { id: "legacy-study", name: "Study 410", nextItemIssueSeq: 2, items: [
    { id: "legacy-3", issueSeq: 1, description: "Install door stop." },
  ] },
] });

async function openLegacy(page) {
  const saved = fixture();
  await page.addInitScript(({ saved, photo }) => {
    if (!localStorage.getItem("browser_test_seeded")) {
      localStorage.setItem("punch_list_index_v2", JSON.stringify([{ id: "legacy-project", name: saved.project, lastSaved: "March 11, 2026" }]));
      localStorage.setItem("punch_list_active_v2", "legacy-project");
      localStorage.setItem("punch_list_document_legacy-project", JSON.stringify(saved));
      localStorage.setItem("browser_test_seeded", "true");
      const request = indexedDB.open("punchlist_photos", 2);
      request.onupgradeneeded = () => {
        request.result.createObjectStore("photos");
        request.result.createObjectStore("issue_snapshots");
      };
      request.onsuccess = () => {
        const tx = request.result.transaction("photos", "readwrite");
        tx.objectStore("photos").put(photo, "legacy-project:legacy-1");
        tx.oncomplete = () => request.result.close();
      };
    }
  }, { saved, photo });
  await page.goto("/");
  await expect(page.getByRole("textbox", { name: "Description for item 102-01", exact: true })).toHaveText("Adjust cabinet reveal.");
  await expect(page.getByRole("img", { name: "Photo for item 102-01", exact: true })).toBeAttached();
}

const editor = (page, code) => page.getByRole("textbox", { name: `Description for item ${code}`, exact: true });
async function saveBackup(page) {
  await page.getByRole("button", { name: "Show punch list panel", exact: true }).click();
  await page.getByText("More actions", { exact: true }).click();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save backup file", exact: true }).click();
  await downloadPromise;
  await page.getByRole("button", { name: "Hide punch list panel", exact: true }).click();
}

test("legacy project and photo load without renumbering or dropping unknown fields", async ({ page }) => {
  await openLegacy(page);
  await editor(page, "102-01").fill("Adjusted cabinet reveal.");
  await expect(page.locator(".save-status")).toContainText("Saved in this browser");
  await page.reload();
  await expect(editor(page, "102-01")).toHaveText("Adjusted cabinet reveal.");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("punch_list_document_legacy-project")).customField)).toBe("keep me");
});

test("Undo preserves later unrelated edits", async ({ page }) => {
  await openLegacy(page);
  await page.getByRole("button", { name: "Remove item 102-02", exact: true }).click();
  await editor(page, "410-01").fill("Keep this later edit.");
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(editor(page, "102-02")).toHaveText("Touch up paint.");
  await expect(editor(page, "410-01")).toHaveText("Keep this later edit.");
});

test("backup then Undo keeps the photo after reload", async ({ page }) => {
  await openLegacy(page);
  await page.getByRole("button", { name: "Remove item 102-01", exact: true }).click();
  await saveBackup(page);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByRole("img", { name: "Photo for item 102-01", exact: true })).toBeAttached();
  await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("punch_list_document_legacy-project")).rooms[0].items.some((item) => item.id === "legacy-1"))).toBe(true);
  await page.reload();
  await expect(page.getByRole("img", { name: "Photo for item 102-01", exact: true })).toBeAttached();
});

test("immediate reload flushes the final edit", async ({ page }) => {
  await openLegacy(page);
  await editor(page, "410-01").fill("Final edit before reload.");
  await page.reload();
  await expect(editor(page, "410-01")).toHaveText("Final edit before reload.");
});

test("uncoded re-import reviews and preserves IDs and photos", async ({ page }) => {
  await openLegacy(page);
  await page.getByRole("button", { name: "Import notes", exact: true }).click();
  await page.getByRole("textbox", { name: "Punch list outline", exact: true }).fill("- Kitchen 102\n    - Adjust cabinet reveal.\n    - Touch up paint.");
  await page.getByRole("button", { name: "Review import", exact: true }).click();
  await expect(page.getByRole("region", { name: "Review import changes" })).toContainText("2 matched · 0 added · 0 removed");
  await page.getByRole("button", { name: "Apply import", exact: true }).click();
  await expect(page.getByRole("button", { name: "Close import panel", exact: true })).toHaveCount(0);
  await expect(page.locator('[data-item-id="legacy-1"]')).toHaveAttribute("data-issue-code", "102-01");
  await expect(page.getByRole("img", { name: "Photo for item 102-01", exact: true })).toBeAttached();
});

test("long descriptions warn and block printing without crossing page boundaries", async ({ page }) => {
  await openLegacy(page);
  await editor(page, "410-01").fill("Check door clearances and verify operation before acceptance. ".repeat(35));
  await expect(page.locator(".page-fit-warning")).toBeVisible();
  await expect(page.getByRole("button", { name: "Preview / Print PDF", exact: true })).toBeDisabled();
  const within = await editor(page, "410-01").evaluate((element) => element.getBoundingClientRect().bottom <= element.closest(".page").getBoundingClientRect().bottom);
  expect(within).toBe(true);
});

test("pasted s-tag keeps completion and paragraph breaks", async ({ page }) => {
  await openLegacy(page);
  const field = editor(page, "410-01");
  await field.focus();
  await field.press("ControlOrMeta+A");
  await field.evaluate((element) => {
    const clipboardData = new DataTransfer();
    clipboardData.setData("text/html", "<p><s>Install door stop.</s></p><p>Confirm finish.</p>");
    element.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }));
  });
  await expect(field.locator("s")).toHaveText("Install door stop.");
  await expect(field.locator("br")).toHaveCount(1);
  await page.reload();
  await expect(editor(page, "410-01").locator("s")).toHaveText("Install door stop.");
});

test("closed sidebar is skipped and Add item focuses the new editor", async ({ page }) => {
  await openLegacy(page);
  await page.getByRole("button", { name: "Show punch list panel", exact: true }).focus();
  await page.keyboard.press("Tab");
  expect(await page.evaluate(() => Boolean(document.activeElement.closest("aside[aria-hidden=true]")))).toBe(false);
  await page.getByRole("button", { name: "+ Add item to Kitchen 102", exact: true }).click();
  await expect(editor(page, "102-03")).toBeFocused();
});

test("photo removal is undoable and stays removed after reload when Undo is not used", async ({ page }) => {
  await openLegacy(page);
  await page.getByRole("button", { name: "Remove photo from item 102-01", exact: true }).click();
  await expect(page.getByRole("button", { name: "Add photo to item 102-01", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(page.getByRole("img", { name: "Photo for item 102-01", exact: true })).toBeAttached();
  await page.reload();
  await expect(page.getByRole("img", { name: "Photo for item 102-01", exact: true })).toBeAttached();
  await page.getByRole("button", { name: "Remove photo from item 102-01", exact: true }).click();
  await expect(page.getByRole("button", { name: "Add photo to item 102-01", exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("button", { name: "Add photo to item 102-01", exact: true })).toBeVisible();
});

test("fresh example starts unobscured and real import remains isolated", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("region", { name: "Example project notice" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Close import panel", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Start your punch list", exact: true }).click();
  await page.getByRole("textbox", { name: "Punch list outline", exact: true }).fill("- Office 105\n    - Adjust latch.");
  await page.getByRole("button", { name: "Import & build punch list", exact: true }).click();
  await expect(editor(page, "105-01")).toHaveText("Adjust latch.");
  const records = await page.evaluate(() => JSON.parse(localStorage.getItem("punch_list_index_v2")));
  expect(records).toHaveLength(2);
  expect(records.some((entry) => entry.isExample)).toBe(true);
  expect(EXAMPLE_PROJECT.isExample).toBe(true);
});

test("failed text save is visible and does not overwrite an older record", async ({ page }) => {
  await openLegacy(page);
  await page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith("punch_list_document_")) throw new DOMException("Test quota", "QuotaExceededError");
      return original.call(this, key, value);
    };
  });
  await editor(page, "410-01").fill("Unsaved but visible");
  await expect(page.getByRole("alert")).toContainText("Out of browser storage");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("punch_list_document_legacy-project")).rooms[1].items[0].description)).toBe("Install door stop.");
});

test("newly added item and uploaded photo keep the same identity after reload", async ({ page }) => {
  await openLegacy(page);
  await page.getByRole("button", { name: "+ Add item to Kitchen 102", exact: true }).click();
  await editor(page, "102-03").fill("New photographed item.");
  const id = await page.locator('[data-issue-code="102-03"]').getAttribute("data-item-id");
  await page.locator('[data-issue-code="102-03"] input[type=file]').setInputFiles("public/examples/cabinet-reveal.jpg");
  await expect(page.getByRole("img", { name: "Photo for item 102-03", exact: true })).toBeAttached();
  await page.reload();
  await expect(editor(page, "102-03")).toHaveText("New photographed item.");
  await expect(page.locator('[data-issue-code="102-03"]')).toHaveAttribute("data-item-id", id);
  await expect(page.getByRole("img", { name: "Photo for item 102-03", exact: true })).toBeAttached();
});

test("full backup can be restored with stable IDs, legacy fields and photos", async ({ page }) => {
  await openLegacy(page);
  await page.getByRole("button", { name: "Show punch list panel", exact: true }).click();
  await page.getByText("More actions", { exact: true }).click();
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Save backup file", exact: true }).click();
  const download = await downloading;
  const payload = JSON.parse(await readFile(await download.path(), "utf8"));
  expect(payload.data.customField).toBe("keep me");
  expect(payload.photos["legacy-1"].dataUrl).toBe(photo);
  expect(payload._version).toBe(3);
  await page.locator('.sidebar input[type=file]').setInputFiles({ name: "restored.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(payload)) });
  await expect(page.getByRole("button", { name: "Show punch list panel", exact: true })).toBeVisible();
  await expect(editor(page, "102-01")).toHaveText("Adjust cabinet reveal.");
  await page.reload();
  await expect(page.getByRole("img", { name: "Photo for item 102-01", exact: true })).toBeAttached();
  expect(await page.evaluate(() => localStorage.getItem("punch_list_active_v2"))).not.toBe("legacy-project");
});

test("invalid backup leaves the active project and records unchanged", async ({ page }) => {
  await openLegacy(page);
  await page.getByRole("button", { name: "Show punch list panel", exact: true }).click();
  await page.getByText("More actions", { exact: true }).click();
  await page.locator('.sidebar input[type=file]').setInputFiles({ name: "bad.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ _punchlistFile: true, data: { rooms: "broken" } })) });
  await expect(page.getByRole("alert")).toContainText("invalid rooms");
  expect(await page.evaluate(() => localStorage.getItem("punch_list_active_v2"))).toBe("legacy-project");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("punch_list_index_v2")).length)).toBe(1);
});

test("another tab cannot silently overwrite this tab's unsaved edits", async ({ page, context }) => {
  await openLegacy(page);
  const other = await context.newPage();
  await other.goto("/");
  await expect(editor(other, "410-01")).toHaveText("Install door stop.");
  await editor(page, "410-01").fill("First tab saved edit.");
  await expect(page.locator(".save-status")).toContainText("Saved in this browser");
  await expect(other.getByRole("alert")).toContainText("another tab");
  expect(await other.locator(".pages").getAttribute("inert")).not.toBeNull();
  await other.getByRole("button", { name: "Reopen saved copy", exact: true }).click();
  await expect(editor(other, "410-01")).toHaveText("First tab saved edit.");
});

test("photo persistence failure is visible and keeps the original image", async ({ page }) => {
  await openLegacy(page);
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = function () { throw new DOMException("Test photo quota", "QuotaExceededError"); };
  });
  await page.locator('[data-issue-code="102-01"] input[type=file]').setInputFiles("public/examples/cabinet-reveal.jpg");
  await expect(page.locator(".save-error")).toContainText("photo");
  await expect(page.getByRole("img", { name: "Photo for item 102-01", exact: true })).toBeAttached();
  await page.reload();
  await expect(page.getByRole("img", { name: "Photo for item 102-01", exact: true })).toBeAttached();
});

test("fit-width view stays inside a narrow viewport and print dimensions stay landscape", async ({ page }, testInfo) => {
  await openLegacy(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole("combobox", { name: "Document view size", exact: true }).selectOption("fit");
  await expect.poll(() => page.locator(".page").first().evaluate((element) => element.getBoundingClientRect().width)).toBeLessThanOrEqual(366);
  await page.emulateMedia({ media: "print" });
  const dimensions = await page.locator(".page").first().evaluate((element) => ({ width: element.getBoundingClientRect().width, height: element.getBoundingClientRect().height }));
  expect(dimensions.width).toBe(1056);
  expect(dimensions.height).toBe(816);
  const pdf = await page.pdf({ path: testInfo.outputPath("landscape.pdf"), preferCSSPageSize: true, printBackground: true });
  expect(pdf.toString("latin1")).toMatch(/\/MediaBox\s*\[0 0 792 612\]/);
});

test("unreadable project does not select its key or overwrite it with the current document", async ({ page }) => {
  await openLegacy(page);
  await page.evaluate(() => {
    const index = JSON.parse(localStorage.getItem("punch_list_index_v2"));
    index.push({ id: "unreadable", name: "Unreadable test project", lastSaved: "March 11, 2026" });
    localStorage.setItem("punch_list_index_v2", JSON.stringify(index));
    localStorage.setItem("punch_list_document_unreadable", "corrupt JSON");
  });
  // Refresh the project index through an ordinary save, then try opening it.
  await editor(page, "410-01").fill("Current project is safe.");
  await expect(page.locator(".save-status")).toContainText("Saved in this browser");
  await page.getByRole("button", { name: "Show punch list panel", exact: true }).click();
  await page.getByRole("button", { name: /Unreadable test project.*March/ }).click();
  await expect(page.getByRole("alert")).toContainText("could not be read");
  expect(await page.evaluate(() => localStorage.getItem("punch_list_active_v2"))).toBe("legacy-project");
  expect(await page.evaluate(() => localStorage.getItem("punch_list_document_unreadable"))).toBe("corrupt JSON");
});

test("intentional import removals are reviewed and can be undone", async ({ page }) => {
  await openLegacy(page);
  await page.getByRole("button", { name: "Import notes", exact: true }).click();
  await page.getByRole("textbox", { name: "Punch list outline", exact: true }).fill("- Kitchen 102\n    - 102-01: Adjust cabinet reveal.");
  await page.getByRole("button", { name: "Review import", exact: true }).click();
  const review = page.getByRole("region", { name: "Review import changes" });
  await expect(review).toContainText("0 removed");
  await page.getByRole("checkbox", { name: "Remove omitted items in the imported rooms", exact: true }).check();
  await expect(review).toContainText("1 removed");
  await expect(review).toContainText("Touch up paint.");
  await page.getByRole("button", { name: "Apply import", exact: true }).click();
  await expect(editor(page, "102-02")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo", exact: true }).click();
  await expect(editor(page, "102-02")).toHaveText("Touch up paint.");
});

test("photo crop keyboard movement and reset persist after reload", async ({ page }) => {
  await openLegacy(page);
  const group = page.getByRole("group", { name: "Edit photo for item 102-01. Arrow keys move the crop.", exact: true });
  await group.focus();
  await group.press("ArrowLeft");
  await group.press("ArrowUp");
  await expect.poll(() => page.locator('[data-issue-code="102-01"] .photo-cell').evaluate((element) => element.style.backgroundPosition)).toBe("55% 55%");
  await page.reload();
  await expect.poll(() => page.locator('[data-issue-code="102-01"] .photo-cell').evaluate((element) => element.style.backgroundPosition)).toBe("55% 55%");
  await page.getByRole("button", { name: "Reset", exact: true }).click();
  await page.reload();
  await expect.poll(() => page.locator('[data-issue-code="102-01"] .photo-cell').evaluate((element) => element.style.backgroundPosition)).toBe("50% 50%");
});

test("failed photo restore does not expose a partially restored project", async ({ page }) => {
  await openLegacy(page);
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = function () { throw new DOMException("Test restore quota", "QuotaExceededError"); };
  });
  await page.getByRole("button", { name: "Show punch list panel", exact: true }).click();
  await page.getByText("More actions", { exact: true }).click();
  const payload = { _punchlistFile: true, _version: 2, data: fixture(), photos: { "legacy-1": photo } };
  await page.locator('.sidebar input[type=file]').setInputFiles({ name: "valid-but-full.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(payload)) });
  await expect(page.getByRole("alert")).toContainText("Test restore quota");
  expect(await page.evaluate(() => localStorage.getItem("punch_list_active_v2"))).toBe("legacy-project");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("punch_list_index_v2")).length)).toBe(1);
});

test("duplicate keeps the source and copy photos and identities after reload", async ({ page }) => {
  await openLegacy(page);
  await page.getByRole("button", { name: "Show punch list panel", exact: true }).click();
  await page.getByText("More actions", { exact: true }).click();
  await page.getByRole("button", { name: "Duplicate punch list", exact: true }).click();
  await expect(page.getByRole("textbox", { name: "Project address", exact: true }).first()).toHaveValue("Legacy compatibility test (copy)");
  await page.reload();
  await expect(page.getByRole("img", { name: "Photo for item 102-01", exact: true })).toBeAttached();
  await expect(page.locator('[data-issue-code="102-01"]')).toHaveAttribute("data-item-id", "legacy-1");
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem("punch_list_document_legacy-project")).project)).toBe("Legacy compatibility test");
});
