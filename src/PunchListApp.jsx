import { useReducer, useRef, useEffect, useLayoutEffect, useCallback, useState } from "react";
import {
  idbGetAllPhotos,
  idbSetPhoto,
  idbClearAll,
  idbCopyProjectPhotos,
} from "./idb.js";
import { requestPersistentStorage } from "./storage.js";
import {
  chooseBackupFolder,
  getBackupFolderStatus,
  isFolderChoiceSupported,
  reconnectBackupFolder,
} from "./backupLocation.js";
import {
  convertHtmlToImportText,
  hasStructuredImportHtml,
} from "./importHtml.js";
import { readImportFile } from "./importFile.js";
import { parseImportText } from "./importParser.js";
import { copyNotesToClipboard } from "./exportNotes.js";
import {
  saveProjectToFile,
  loadProjectFromFile,
  restorePhotosToIdb,
} from "./projectFile.js";
import {
  formatIssueCode,
  getNextIssueSeq,
  getRoomIssuePrefix,
  isUnnumberedRoom,
} from "./issueIds.js";
import { DEFAULT_LAYOUT, getLayoutMetrics, normalizeLayout } from "./layout.js";
import { makeDocumentEndEntry } from "./endOfPunchList.js";
import {
  GENERAL_NOTES_SECTION_ID,
  paginateDetail,
  paginateSummary,
} from "./pagination.js";
import ItemCard from "./ItemCard.jsx";
import RichText from "./RichText.jsx";
import OutlineEditor from "./OutlineEditor.jsx";
import ProjectSidebar from "./ProjectSidebar.jsx";
import {
  loadIndex,
  loadProjectData,
  saveProjectData,
  deleteProject,
  createProject,
  getActiveId,
  setActiveId,
  migrateLegacy,
  recordBackup,
  recordBackupDownload,
} from "./projectStore.js";
import { makeItem, uid } from "./items.js";
import {
  getCurrentDateLabel,
  makeBlankProjectData,
  makeRoom,
  normalizeStoredData,
  stripPhotos,
} from "./projectData.js";
import {
  EXAMPLE_PROJECT,
  STARTER_OUTLINE,
  refreshExampleFixture,
} from "./exampleProject.js";
import { mergeImportedNotes } from "./mergeNotes.js";
import { identifyImportedItems } from "./importReview.js";
import { allItems, undoChange } from "./undoPatch.js";
import WorkspaceTools from "./WorkspaceTools.jsx";
import AutoTextArea from "./AutoTextArea.jsx";
import "./styles.css";

// Named prefixes such as EXT and the 000 missing-number fallback sort before
// numbered rooms. Keep the fallback finite so the name tiebreak remains valid.
const getRoomSortNumber = (roomName) => {
  const numeric = Number.parseInt(getRoomIssuePrefix(roomName), 10);
  return Number.isFinite(numeric) ? numeric : 0;
};
const compareRoomNames = (left, right) => {
  const roomNumberDiff =
    getRoomSortNumber(left.name) - getRoomSortNumber(right.name);
  if (roomNumberDiff !== 0) return roomNumberDiff;
  return left.name.trim().localeCompare(right.name.trim(), undefined, {
    numeric: true,
    sensitivity: "base",
  });
};
const PUNCH_LIST_TEMPLATE = `- Site Conditions
    - Site condition 1
    - Site condition 2
- General
    - General item 1
    - General item 2
- Room Name 101
    - Item 1
    - Item 2`;

function containsInlineTag(html, tagName) {
  const patterns = {
    b: [
      /<(?:b|strong)(?:\s|>)/i,
      /font-weight\s*:\s*(?:bold|[5-9]00)/i,
    ],
    s: [
      /<(?:s|del|strike|x)(?:\s|>)/i,
      /text-decoration[^>"]*line-through/i,
    ],
    u: [
      /<u(?:\s|>)/i,
      /text-decoration[^>"]*underline/i,
    ],
  };

  return (patterns[tagName] || []).some((pattern) => pattern.test(html ?? ""));
}

function getIssueCodeStyle({ isNew = false, isCompleted = false } = {}) {
  const textDecorationLine = [
    isNew ? "underline" : null,
    isCompleted ? "line-through" : null,
  ]
    .filter(Boolean)
    .join(" ");

  if (!textDecorationLine) return undefined;

  return {
    textDecorationLine,
    textUnderlineOffset: isNew ? "1px" : undefined,
  };
}

function summarizeEntries(entries) {
  return entries.reduce(
    (counts, entry) => ({
      total: counts.total + 1,
      new: counts.new + (entry.isNew ? 1 : 0),
      revised: counts.revised + (entry.isRevised ? 1 : 0),
      completed: counts.completed + (entry.isCompleted ? 1 : 0),
    }),
    { total: 0, new: 0, revised: 0, completed: 0 },
  );
}






function mapItem(data, id, fn) {
  const inGN = data.generalNotes.some((item) => item.id === id);
  if (inGN) {
    return {
      ...data,
      generalNotes: data.generalNotes.map((item) =>
        item.id === id ? fn(item) : item,
      ),
    };
  }

  return {
    ...data,
    rooms: data.rooms.map((room) => ({
      ...room,
      items: room.items.map((item) => (item.id === id ? fn(item) : item)),
    })),
  };
}

function reducer(state, action) {
  switch (action.type) {
    case "load":
      return action.data;

    case "setField":
      return { ...state, [action.field]: action.value };

    case "setLayout":
      return {
        ...state,
        layout: normalizeLayout({
          ...normalizeLayout(state.layout),
          ...action.layout,
        }),
      };

    case "setSiteCondition": {
      const next = [...state.siteConditions];
      next[action.index] = action.value;
      return { ...state, siteConditions: next };
    }

    case "removeSiteCondition":
      return {
        ...state,
        siteConditions: state.siteConditions.filter(
          (_, index) => index !== action.index,
        ),
      };

    case "addSiteCondition":
      return { ...state, siteConditions: [...state.siteConditions, ""] };

    case "setDocumentEndEntry": {
      const next = [...state.endOfPunchListEntries];
      next[action.index] = action.value;
      return { ...state, endOfPunchListEntries: next };
    }

    case "removeDocumentEndEntry":
      return {
        ...state,
        endOfPunchListEntries: state.endOfPunchListEntries.filter(
          (_, index) => index !== action.index,
        ),
      };

    case "addDocumentEndEntry":
      return {
        ...state,
        endOfPunchListEntries: [
          ...state.endOfPunchListEntries,
          makeDocumentEndEntry(state.date),
        ],
      };

    case "updateItem":
      return mapItem(state, action.id, (item) => ({
        ...item,
        [action.field]: action.value,
      }));

    case "setPhoto":
      return mapItem(state, action.id, (item) => ({
        ...item,
        photo: action.dataUrl,
        photoPosition: action.position,
      }));

    case "setPhotoPosition":
      return mapItem(state, action.id, (item) => ({
        ...item,
        photoPosition: action.position,
      }));

    case "addGeneralNote": {
      const nextIssueSeq = getNextIssueSeq(
        state.generalNotes,
        state.nextGeneralIssueSeq,
      );
      return {
        ...state,
        nextGeneralIssueSeq: nextIssueSeq + 1,
        generalNotes: [
          ...state.generalNotes,
          makeItem("", nextIssueSeq),
        ],
      };
    }

    case "removeGeneralNote":
      return {
        ...state,
        generalNotes: state.generalNotes.filter(
          (item) => item.id !== action.id,
        ),
      };

    case "mergeNotes":
      return mergeImportedNotes(state, action.payload).data;

    case "addRoomItem":
      return {
        ...state,
        rooms: state.rooms.map((room) =>
          room.id !== action.roomId
            ? room
            : (() => {
                const nextIssueSeq = getNextIssueSeq(
                  room.items,
                  room.nextItemIssueSeq,
                );
                return {
                  ...room,
                  nextItemIssueSeq: nextIssueSeq + 1,
                  items: [
                    ...room.items,
                    makeItem("", nextIssueSeq),
                  ],
                };
              })(),
        ),
      };

    case "removeRoomItem":
      return {
        ...state,
        rooms: state.rooms.map((room) =>
          room.id !== action.roomId
            ? room
            : {
                ...room,
                items: room.items.filter((item) => item.id !== action.itemId),
              },
        ),
      };

    case "setRoomName":
      return {
        ...state,
        rooms: state.rooms.map((room) =>
          room.id !== action.roomId ? room : { ...room, name: action.name },
        ),
      };

    case "addRoom":
      return {
        ...state,
        rooms: [
          ...state.rooms,
          makeRoom("Room Name"),
        ],
      };

    case "removeRoom":
      return {
        ...state,
        rooms: state.rooms.filter((room) => room.id !== action.roomId),
      };

    case "sortRooms":
      return {
        ...state,
        rooms: [...state.rooms].sort(compareRoomNames),
      };

    case "clearAll":
      return {
        ...makeBlankProjectData(),
        project: state.project,
        projectNum: state.projectNum,
        title: state.title,
        date: state.date,
        firm: state.firm,
        nextGeneralIssueSeq: getNextIssueSeq(state.generalNotes, state.nextGeneralIssueSeq),
        // Density / summary / photo toggles are view preferences, not punch
        // list content, so clearing the body should not reset them.
        layout: normalizeLayout(state.layout),
      };

    default:
      return state;
  }
}

function DocumentIcon() {
  return (
    <svg
      className="btn-icon"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6" />
      <path d="M9 13h6M9 17h6M9 9h1" />
    </svg>
  );
}
function ImportIcon() {
  return (
    <svg
      className="btn-icon"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <path d="M12 3v12M8 11l4 4 4-4" />
      <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
    </svg>
  );
}
function HelpIcon() {
  return (
    <svg
      className="btn-icon"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="10" />
      <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
      <path d="M12 17h.01" />
    </svg>
  );
}

export default function PunchListApp() {
  const [data, rawDispatch] = useReducer(reducer, EXAMPLE_PROJECT);
  const dataRef = useRef(EXAMPLE_PROJECT);
  const readyRef = useRef(false);
  const dirtyRef = useRef(false);
  const storedRevision = useRef(null);
  const loadSerial = useRef(0);
  const [ready, setReady] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [conflict, setConflict] = useState(false);
  const photoQueue = useRef(Promise.resolve());
  const pendingFocusItem = useRef(null);
  const [importReview, setImportReview] = useState(null);
  const [removeMissing, setRemoveMissing] = useState(false);
  const [fitWidth, setFitWidth] = useState(false);
  const [overflowItems, setOverflowItems] = useState([]);
  const [saveStatus, setSaveStatus] = useReducer((_, value) => value, "");
  const saveTimer = useRef(null);
  const [importOpen, setImportOpen] = useState(false);
  const [importText, setImportText] = useState("");
  const outlineEditorRef = useRef(null);
  const [importStatus, setImportStatus] = useState("");
  const [templateCopyStatus, setTemplateCopyStatus] = useState("");
  const [clearConfirm, setClearConfirm] = useState(false);
  const clearTimer = useRef(null);
  const [helpOpen, setHelpOpen] = useState(false);
  // A failed save is the one status the user must not miss, so it sits in its
  // own persistent banner instead of the status chip that clears after 1.5s.
  const [saveError, setSaveError] = useState("");
  // Kept apart from saveStatus so a routine "Saved" cannot overwrite the one
  // message that tells the user where their backup file went.
  const [backupNotice, setBackupNotice] = useState("");
  const backupTimer = useRef(null);
  const [backupFolder, setBackupFolder] = useState({
    name: null,
    permission: "none",
  });
  const folderChoiceSupported = isFolderChoiceSupported();
  // Only a granted folder actually receives backups. Anything else means the
  // next backup goes to the download folder, and the UI has to say so.
  const backupFolderName =
    backupFolder.permission === "granted" ? backupFolder.name : null;
  const [undoState, setUndoState] = useState(null);
  const undoTimer = useRef(null);

  const [activeId, setActiveIdState] = useState(null);
  const [projects, setProjects] = useState([]);
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    try {
      const stored = localStorage.getItem("punch_list_sidebar_open");
      return stored === null ? false : stored === "true";
    } catch {
      return false;
    }
  });
  const activeIdRef = useRef(null);

  const dispatch = useCallback((action) => {
    dataRef.current = reducer(dataRef.current, action);
    if (action.type !== "load") dirtyRef.current = true;
    // Actions that add records generate IDs. Compute once so the synchronous
    // save/photo refs and React always share the very same record identities.
    rawDispatch({ type: "load", data: dataRef.current });
  }, []);

  const refreshIndex = () => setProjects(loadIndex());

  useLayoutEffect(() => {
    if (!pendingFocusItem.current) return;
    const card = [...document.querySelectorAll("[data-item-id]")].find((element) => element.dataset.itemId === pendingFocusItem.current);
    const editor = card?.querySelector('[contenteditable="true"]');
    if (editor) {
      pendingFocusItem.current = null;
      editor.scrollIntoView({ block: "center" });
      editor.focus({ preventScroll: true });
    }
  }, [data]);

  const flushSave = useCallback(() => {
    clearTimeout(saveTimer.current);
    if (!readyRef.current || !activeIdRef.current || !dirtyRef.current) return true;
    try {
      const current = JSON.stringify(loadProjectData(activeIdRef.current));
      if (storedRevision.current !== current) {
        setConflict(true);
        setSaveError("Another tab changed this punch list. Your edits are kept here. Save a backup of your edits, then reopen the project to load the other copy.");
        return false;
      }
      saveProjectData(activeIdRef.current, stripPhotos(dataRef.current));
      storedRevision.current = JSON.stringify(loadProjectData(activeIdRef.current));
      dirtyRef.current = false;
      setSaveError("");
      setSaveStatus("Saved in this browser");
      refreshIndex();
      return true;
    } catch (error) {
      setSaveStatus("");
      setSaveError(error?.name === "QuotaExceededError"
        ? "Out of browser storage — your latest edits could not be saved. Save a backup now."
        : "This punch list could not be saved in this browser. Your edits are still here; save a backup now.");
      return false;
    }
  }, []);

  const activateProject = useCallback((id, normalized) => {
    activeIdRef.current = id;
    storedRevision.current = JSON.stringify(loadProjectData(id));
    dirtyRef.current = false;
    readyRef.current = true;
    setActiveIdState(id);
    setActiveId(id);
    setReady(true);
    setConflict(false);
    setSaveError("");
    setPhotoError("");
    dispatch({ type: "load", data: normalized });
  }, [dispatch]);

  // Best-effort storage is evictable: the browser may drop every project and
  // photo without warning when the disk fills. Ask once per load to be exempt.
  useEffect(() => {
    requestPersistentStorage();
  }, []);

  const refreshBackupFolder = useCallback(
    () =>
      getBackupFolderStatus()
        .then(setBackupFolder)
        .catch(() => setBackupFolder({ name: null, permission: "none" })),
    [],
  );

  useEffect(() => {
    refreshBackupFolder();
  }, [refreshBackupFolder]);

  useEffect(() => {
    const serial = ++loadSerial.current;
    (async () => {
      try {
        migrateLegacy();
        const index = loadIndex();
        const savedId = getActiveId();
        const id = index.some((entry) => entry.id === savedId) ? savedId
          : index.at(-1)?.id || createProject(EXAMPLE_PROJECT);
        const stored = loadProjectData(id);
        if (!stored) throw new Error("The saved project could not be read. Its stored copy has not been changed.");
        const loadable = refreshExampleFixture(stored);
        const photos = await idbGetAllPhotos(id);
        const normalized = normalizeStoredData(loadable, photos);
        if (serial !== loadSerial.current) return;
        if (loadable !== stored) saveProjectData(id, stripPhotos(loadable));
        activateProject(id, normalized);
        setProjects(loadIndex());
        setImportText(normalized.isExample ? STARTER_OUTLINE : "");
        setImportOpen(false);
      } catch (error) {
        if (serial === loadSerial.current) {
          setProjects(loadIndex());
          setSaveError(error.message || "Your saved project could not be opened. Its stored copy has not been changed.");
        }
      }
    })();
    return () => { loadSerial.current += 1; };
  }, [activateProject]);

  useEffect(() => {
    if (!readyRef.current || !dirtyRef.current) return;
    setSaveStatus("Saving…");
    clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(flushSave, 300);
    return () => clearTimeout(saveTimer.current);
  }, [data, flushSave]);

  useEffect(() => {
    const hidden = () => { if (document.visibilityState === "hidden") flushSave(); };
    const leaving = () => { flushSave(); };
    const external = (event) => {
      if (event.key === `punch_list_document_${activeIdRef.current}` &&
          event.newValue !== storedRevision.current) {
        setConflict(true);
        setSaveError("This punch list changed in another tab. Save a backup of any edits here, then reopen it to load the other copy.");
      }
    };
    window.addEventListener("pagehide", leaving);
    window.addEventListener("beforeunload", leaving);
    document.addEventListener("visibilitychange", hidden);
    window.addEventListener("storage", external);
    return () => {
      window.removeEventListener("pagehide", leaving);
      window.removeEventListener("beforeunload", leaving);
      document.removeEventListener("visibilitychange", hidden);
      window.removeEventListener("storage", external);
    };
  }, [flushSave]);

  useEffect(() => {
    try {
      localStorage.setItem("punch_list_sidebar_open", sidebarOpen);
    } catch {
      // Ignore storage failures for sidebar state.
    }
  }, [sidebarOpen]);

  /**
   * Write the current project straight away and drop the debounced save.
   *
   * Every project switch repoints activeIdRef, so a queued save from the
   * outgoing project would otherwise land under the incoming project's key.
   */
  const persistActiveProject = useCallback(() => flushSave(), [flushSave]);

  const captureUndo = useCallback((label, before, after) => {
    clearTimeout(undoTimer.current);
    setUndoState({ label, before, after });
    undoTimer.current = setTimeout(() => setUndoState(null), 30000);
  }, []);

  const undoable = useCallback((label, action) => {
    const before = dataRef.current;
    const after = reducer(before, action);
    captureUndo(label, before, after);
    dispatch({ type: "load", data: after });
    dirtyRef.current = true;
  }, [captureUndo, dispatch]);

  const queuePhoto = useCallback((projectId, itemId, entry) => {
    const write = photoQueue.current.catch(() => {}).then(() => idbSetPhoto(projectId, itemId, entry));
    photoQueue.current = write;
    return write;
  }, []);

  const handleUndo = useCallback(async () => {
    if (!undoState) return;
    const projectId = activeIdRef.current;
    const restored = undoChange(undoState.before, undoState.after, dataRef.current);
    const currentItems = new Map(allItems(dataRef.current).map((item) => [item.id, item]));
    try {
      await Promise.all(allItems(restored).filter((item) => {
        const current = currentItems.get(item.id);
        return (!current || current.photo !== item.photo ||
          JSON.stringify(current.photoPosition) !== JSON.stringify(item.photoPosition));
      }).map((item) => queuePhoto(projectId, item.id, { dataUrl: item.photo || null, position: item.photoPosition })));
      if (activeIdRef.current !== projectId) return;
      const latest = undoChange(undoState.before, undoState.after, dataRef.current);
      dispatch({ type: "load", data: latest });
      dirtyRef.current = true;
      clearTimeout(undoTimer.current);
      setUndoState(null);
      setSaveStatus("Change undone");
    } catch {
      setPhotoError("The photo could not be restored. Undo is still available — try again or save a backup.");
    }
  }, [undoState, queuePhoto, dispatch]);

  useEffect(() => () => clearTimeout(undoTimer.current), []);

  // An undo holds a whole document. Applying one captured in another project
  // would overwrite the project now open, so every switch drops it.
  useEffect(() => {
    clearTimeout(undoTimer.current);
    setUndoState(null);
  }, [activeId]);

  useEffect(() => () => clearTimeout(backupTimer.current), []);

  const announceBackup = useCallback((message, duration) => {
    clearTimeout(backupTimer.current);
    setBackupNotice(message);
    if (duration) {
      backupTimer.current = setTimeout(() => setBackupNotice(""), duration);
    }
  }, []);

  const handlePhotoChange = useCallback(async (itemId, dataUrl, position) => {
    const projectId = activeIdRef.current;
    const item = allItems(dataRef.current).find((entry) => entry.id === itemId);
    if (!item || !readyRef.current) return false;
    try {
      await queuePhoto(projectId, itemId, { dataUrl, position });
      if (activeIdRef.current !== projectId) return false;
      undoable(dataUrl ? (item.photo ? "Photo replaced" : "Photo added") : "Photo removed",
        { type: "setPhoto", id: itemId, dataUrl, position });
      setPhotoError("");
      return true;
    } catch {
      setPhotoError("This photo could not be saved. The previous photo has been kept. Check browser storage and try again.");
      return false;
    }
  }, [queuePhoto, undoable]);

  const handlePositionChange = useCallback((itemId, position) => {
    const item = allItems(dataRef.current).find((entry) => entry.id === itemId);
    if (!item?.photo) return;
    dispatch({ type: "setPhotoPosition", id: itemId, position });
    queuePhoto(activeIdRef.current, itemId, { dataUrl: item.photo, position })
      .then(() => setPhotoError(""))
      .catch(() => setPhotoError("The photo crop could not be saved. Save a backup to keep the crop shown here, then try again."));
  }, [dispatch, queuePhoto]);

  const switchToProject = useCallback(async (id) => {
    if (!persistActiveProject() && !conflict) return;
    const serial = ++loadSerial.current;
    try {
      await photoQueue.current.catch(() => {});
      const stored = loadProjectData(id);
      if (!stored) throw new Error("This project could not be read. Your current project and the stored copy are unchanged.");
      const loadable = refreshExampleFixture(stored);
      const photos = await idbGetAllPhotos(id);
      const normalized = normalizeStoredData(loadable, photos);
      if (serial !== loadSerial.current) return;
      if (!conflict && !persistActiveProject()) return;
      if (loadable !== stored) saveProjectData(id, stripPhotos(loadable));
      activateProject(id, normalized);
      setImportOpen(false);
      setImportText(normalized.isExample ? STARTER_OUTLINE : "");
      setImportStatus("");
      setImportReview(null);
      setHelpOpen(false);
      refreshIndex();
      setSidebarOpen(false);
    } catch (error) {
      setSaveError(error.message || "This project could not be opened. Your current project is unchanged.");
    }
  }, [activateProject, persistActiveProject, conflict]);

  const handleNewProject = useCallback(() => {
    if (!persistActiveProject()) return;
    loadSerial.current += 1;
    try {
      const blankData = makeBlankProjectData();
      const id = createProject(blankData);
      activateProject(id, blankData);
      refreshIndex();
      setSidebarOpen(false);
      setImportText("");
      setImportStatus("");
      setImportReview(null);
      setImportOpen(true);
      setHelpOpen(false);
    } catch {
      setSaveError("A new project could not be saved. Your current project is unchanged. Save a backup and check available browser storage.");
    }
  }, [activateProject, persistActiveProject]);

  const handleDuplicate = useCallback(async () => {
    const sourceData = dataRef.current;
    if (!persistActiveProject()) return;
    const serial = ++loadSerial.current;
    const sourceId = activeIdRef.current;
    const copy = {
      ...stripPhotos(sourceData),
      project: sourceData.project
        ? `${sourceData.project} (copy)`
        : "Untitled punch list (copy)",
      date: getCurrentDateLabel(),
    };
    const id = uid();
    try {
      await photoQueue.current.catch(() => {});
      await idbCopyProjectPhotos(sourceId, id);
      await Promise.all(allItems(sourceData).map((item) => queuePhoto(id, item.id,
        { dataUrl: item.photo || null, position: item.photoPosition || null })));
      createProject(copy, id);
      if (serial !== loadSerial.current) { refreshIndex(); return; }
      if (!persistActiveProject()) return;
      activateProject(id, { ...sourceData, project: copy.project, date: copy.date });
      refreshIndex();
      setSidebarOpen(false);
    } catch {
      setPhotoError("The duplicate could not be saved with all its photos. Your original project is unchanged. Check browser storage and try again.");
    }
  }, [persistActiveProject, activateProject, queuePhoto]);

  const handleDeleteProject = useCallback(async (id) => {
    const wasActive = activeIdRef.current === id;
    if (wasActive) clearTimeout(saveTimer.current);

    deleteProject(id);
    idbClearAll(id).catch(() => {});

    if (!wasActive) {
      refreshIndex();
      return;
    }

    const remaining = loadIndex();
    const next = remaining[remaining.length - 1];

    if (!next) {
      const exampleData = {
        ...EXAMPLE_PROJECT,
        date: getCurrentDateLabel(),
      };
      const nextId = createProject(exampleData);
      activateProject(nextId, exampleData);
      refreshIndex();
      setImportText(STARTER_OUTLINE);
      setImportStatus("");
      setImportOpen(true);
      return;
    }

    readyRef.current = false;
    dirtyRef.current = false;
    await switchToProject(next.id);
  }, [switchToProject, activateProject]);

  const handleImportFile = useCallback(async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    try {
      const text = await readImportFile(file);
      setImportText(text);
      setImportStatus(
        `${file.name} loaded. Review the punch list, then import.`,
      );
    } catch (error) {
      setImportStatus(
        error instanceof Error
          ? error.message
          : "That file could not be read. Use .docx, .md, or .txt.",
      );
    } finally {
      event.target.value = "";
    }
  }, []);

  const applyImport = useCallback((parsed, remove = false) => {
    const current = dataRef.current;
    if (current.isExample) {
      if (!persistActiveProject()) return;
      const imported = mergeImportedNotes(makeBlankProjectData(), parsed, { removeMissing: false }).data;
      const id = createProject(imported);
      activateProject(id, imported);
    } else {
      const { data: after, counts } = mergeImportedNotes(current, parsed, { removeMissing: remove });
      undoable(`Imported: ${counts.updatedCount} matched, ${counts.newCount} added, ${counts.removedCount} removed`, { type: "load", data: after });
    }
    setImportText("");
    setImportReview(null);
    setImportStatus("");
    setImportOpen(false);
    setSaveStatus("Import complete");
  }, [persistActiveProject, activateProject, undoable]);

  const handleImportSubmit = useCallback(() => {
    try {
      const current = dataRef.current;
      const parsed = identifyImportedItems(current, parseImportText(importText));
      if (!allItems(current).length || current.isExample) {
        applyImport(parsed);
        return;
      }
      setRemoveMissing(false);
      setImportReview({ parsed, baseline: current });
      setImportStatus("");
    } catch (error) { setImportStatus(error.message || "Import failed."); }
  }, [applyImport, importText]);

  const handleOpenImport = useCallback(() => {
    setImportOpen(true);
    setHelpOpen(false);
    setImportStatus("");
    setImportReview(null);
    if (data.isExample && !importText.trim()) {
      setImportText(STARTER_OUTLINE);
    }
  }, [data.isExample, importText]);

  const applyImportFormatting = useCallback((command, label) => {
    const result = outlineEditorRef.current?.applyFormat(command, label);
    if (!result) return;
    setImportStatus(
      result.ok
        ? `${label} applied. The styling will carry into the punch list.`
        : result.reason,
    );
  }, []);

  const handleImportShortcut = useCallback((label, result) => {
    setImportStatus(
      result.ok
        ? `${label} applied. The styling will carry into the punch list.`
        : result.reason,
    );
  }, []);

  const handleStructuredImportPaste = useCallback((html) => {
    if (!html || !hasStructuredImportHtml(html)) return null;
    const converted = convertHtmlToImportText(html);
    if (!converted) return null;
    setImportStatus(
      "Rich paste converted to an editable outline. Review it, then import.",
    );
    return converted;
  }, []);

  const handleCopyTemplate = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(PUNCH_LIST_TEMPLATE);
      setTemplateCopyStatus("Template copied");
      setTimeout(() => setTemplateCopyStatus(""), 1500);
    } catch {
      setTemplateCopyStatus("Copy failed");
      setTimeout(() => setTemplateCopyStatus(""), 1500);
    }
  }, []);

  const handleSortRooms = useCallback(() => {
    dispatch({ type: "sortRooms" });
    setSaveStatus("Rooms sorted");
    setTimeout(() => setSaveStatus(""), 1500);
  }, [dispatch]);

  const handleCopyNotes = useCallback(async () => {
    try {
      await copyNotesToClipboard(data);
      setSaveStatus("Punch list text copied");
      setTimeout(() => setSaveStatus(""), 1500);
    } catch {
      setSaveStatus("Copy failed");
      setTimeout(() => setSaveStatus(""), 1500);
    }
  }, [data]);

  // Back up the visible document and retained photos. A requested download
  // cannot prove a file exists, so backup never purges recovery data.
  const writeBackup = useCallback(async (snapshot, options = {}) => {
    // The example is a practice project. An automatic download from it works
    // against "explore freely"; an explicit Save to file still writes one.
    if (options.skipExample && snapshot.isExample) return "";
    const projectId = activeIdRef.current;
    // Without an active project, idbGetAllPhotos would sweep up every
    // project's photos into the export.
    if (!projectId) throw new Error("No active project");

    await photoQueue.current.catch(() => {});
    const { filename, toFolder } = await saveProjectToFile(projectId, snapshot);
    const location = toFolder ? backupFolderName || "chosen folder" : "Downloads";
    if (toFolder) recordBackup(projectId);
    else recordBackupDownload(projectId);
    setProjects(loadIndex());
    return `${toFolder ? "Backup saved" : "Backup download started"}: ${filename} → ${location}`;
  }, [backupFolderName]);

  /**
   * Choosing a folder needs a user gesture, so it happens here rather than in
   * the backup path. Cancelling leaves the current setting alone.
   */
  const handleChooseBackupFolder = useCallback(async () => {
    try {
      const { status, name } = await chooseBackupFolder();

      if (status === "chosen") {
        setSaveError("");
        await refreshBackupFolder();
        announceBackup(`Backups will be saved to ${name}`, 4000);
        return;
      }

      if (status === "denied") {
        // Picking a folder and then refusing to allow edits leaves the user
        // believing it is set up, so this one has to be said out loud.
        setSaveError(
          `Punch List was not allowed to write to ${name}, so backups will keep going to your download folder. Choose the folder again and select Allow.`,
        );
        return;
      }

      if (status === "unsupported") {
        setSaveError(
          "This browser cannot choose a folder. Backups will go to your download folder.",
        );
      }
      // "cancelled" is deliberate: say nothing.
    } catch {
      setSaveError(
        "That folder could not be used for backups. Backups will keep going to your download folder.",
      );
    }
  }, [announceBackup, refreshBackupFolder]);

  const handleReconnectBackupFolder = useCallback(async () => {
    const granted = await reconnectBackupFolder();
    await refreshBackupFolder();

    if (granted) {
      setSaveError("");
      announceBackup("Backup folder reconnected", 4000);
      return;
    }

    setSaveError(
      "Permission for that backup folder was refused, so backups will keep going to your download folder.",
    );
  }, [announceBackup, refreshBackupFolder]);

  const handleSaveToFile = useCallback(async () => {
    try {
      const filename = await writeBackup(data);
      if (!dirtyRef.current) setSaveError("");
      announceBackup(filename, 8000);
    } catch {
      announceBackup("");
      setSaveError(
        "The backup file could not be written. Check that downloads are allowed for this site, then try again.",
      );
    }
  }, [announceBackup, writeBackup, data]);

  const handleLoadFromFile = useCallback(
    async (event) => {
      const file = event.target.files?.[0];
      if (!file) return;
      event.target.value = "";

      try {
        const { data: fileData, photos } = await loadProjectFromFile(file);

        // Save current project first
        if (!persistActiveProject()) return;
        const normalizedFile = normalizeStoredData(fileData, photos);
        const id = uid();

        // Restore photos into IndexedDB
        await restorePhotosToIdb(id, photos);

        // Load with photos merged in
        const normalizedPhotos = await idbGetAllPhotos(id);
        createProject(stripPhotos(normalizedFile), id);
        activateProject(id, normalizeStoredData(fileData, normalizedPhotos));
        setSidebarOpen(false);
        setImportOpen(false);

        refreshIndex();
        setSaveStatus("File loaded");
        setTimeout(() => setSaveStatus(""), 1500);
      } catch (error) {
        setSaveError(error instanceof Error ? error.message : "Load failed. Your current project is unchanged.");
      }
    },
    [persistActiveProject, activateProject],
  );

  /**
   * Printing is the moment the document is worth keeping, so it is also the
   * moment to write a backup. A failed backup is reported but never blocks
   * the print itself.
   */
  const handlePreviewAndPrint = useCallback(async () => {
    const savedInBrowser = flushSave();
    const overflow = document.querySelector(".page-fit-warning");
    if (overflow) { overflow.scrollIntoView({ block: "center" }); return; }
    setImportOpen(false);
    setHelpOpen(false);
    announceBackup("Backing up…");

    try {
      const filename = await writeBackup(data, { skipExample: true });
      if (savedInBrowser) setSaveError("");
      announceBackup(filename || "", 8000);
    } catch {
      announceBackup("");
      setSaveError(
        "Printed without writing a backup file. Check that downloads are allowed for this site, then use Save to file.",
      );
    }

    requestAnimationFrame(() => {
      requestAnimationFrame(() => window.print());
    });
  }, [announceBackup, writeBackup, data, flushSave]);

  const handleClearAll = () => {
    if (!clearConfirm) {
      setClearConfirm(true);
      clearTimer.current = setTimeout(() => setClearConfirm(false), 3000);
      return;
    }

    clearTimeout(clearTimer.current);
    setClearConfirm(false);
    undoable("Punch list cleared", { type: "clearAll" });
  };

  const handleAddRoom = useCallback(() => {
    dispatch({ type: "addRoom" });
    setImportOpen(false);
    setHelpOpen(false);

    // Adding a room can create another fixed-size document page. Take the user
    // straight to the new room instead of leaving them on a summary page.
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        const roomInputs = document.querySelectorAll(".room-name-input");
        const roomInput = roomInputs[roomInputs.length - 1];
        roomInput?.scrollIntoView({ behavior: "smooth", block: "center" });
        roomInput?.focus();
        roomInput?.select();
      });
    });
  }, [dispatch]);

  const addAndFocus = (action) => {
    const existing = new Set(allItems(dataRef.current).map((item) => item.id));
    dispatch(action);
    const added = allItems(dataRef.current).find((item) => !existing.has(item.id));
    pendingFocusItem.current = added?.id;
  };

  const layout = normalizeLayout(data.layout);
  const layoutMetrics = getLayoutMetrics(layout);
  const summaryEntries = [
    ...data.generalNotes.map((item) => ({
      id: item.id,
      location: data.generalNotesTitle || "General",
      issueCode: formatIssueCode(
        "generalNotes",
        data.generalNotesTitle,
        item.issueSeq,
      ),
      description: item.description,
      isNew: containsInlineTag(item.description, "u"),
      isRevised: containsInlineTag(item.description, "b"),
      isCompleted: containsInlineTag(item.description, "s"),
    })),
    ...data.rooms.flatMap((room) =>
      room.items.map((item) => ({
        id: item.id,
        location: room.name,
        issueCode: formatIssueCode("room", room.name, item.issueSeq),
        description: item.description,
        isNew: containsInlineTag(item.description, "u"),
        isRevised: containsInlineTag(item.description, "b"),
        isCompleted: containsInlineTag(item.description, "s"),
      })),
    ),
  ];
  const summaryStats = summarizeEntries(summaryEntries);
  const summaryPages = layout.showSummary
    ? paginateSummary(summaryEntries)
    : [];
  const detailPages = paginateDetail(data, layout, {
    includeSiteConditions: summaryPages.length === 0,
    includeDocumentEnd: true,
  });
  const pages = [
    ...summaryPages.map((segments) => ({ kind: "summary", segments })),
    ...detailPages.map((segments) => ({ kind: "detail", segments })),
  ];
  const firstSectionChunk = {};
  const lastSectionChunk = {};
  pages
    .flatMap((page) => page.segments)
    .forEach((seg) => {
      const chunks =
        seg.type === "rowGroup"
          ? seg.sections
          : seg.type === "sectionEmpty"
            ? [seg.section]
            : [];
      chunks.forEach((chunk) => {
        lastSectionChunk[chunk.sectionId] = chunk;
        if (!firstSectionChunk[chunk.sectionId]) {
          firstSectionChunk[chunk.sectionId] = chunk;
        }
      });
    });

  const getSectionIssueCode = (section, item) =>
    formatIssueCode(section.kind, section.title, item.issueSeq);

  const renderHeaderCell = (section, key) => {
    const headerClass = [
      "section-header-cell",
      section.kind === "generalNotes"
        ? "section-header-cell--general"
        : "section-header-cell--room",
      section.items.length === 0 ? "section-header-cell--empty" : "",
    ]
      .filter(Boolean)
      .join(" ");

    if (section.kind === "generalNotes") {
      return (
        <div
          key={key}
          className={headerClass}
          style={{ gridColumn: `span ${section.span}` }}
        >
          {section.cont ? (
            <span className="section-header-title">
              {data.generalNotesTitle || "General"} (cont&apos;d)
            </span>
          ) : (
            <input
              className="gn-title-input" aria-label="General notes heading"
              value={data.generalNotesTitle ?? "General"}
              onChange={(event) =>
                dispatch({
                  type: "setField",
                  field: "generalNotesTitle",
                  value: event.target.value,
                })
              }
            />
          )}
        </div>
      );
    }

    const showRemove = firstSectionChunk[section.sectionId] === section;
    // Flag it where the user can act on it: next to the input they need to
    // edit, on the room's first chunk only. Screen-only — see the print rules.
    const needsRoomNumber = showRemove && isUnnumberedRoom(section.title);
    return (
      <div
        key={key}
        className={headerClass}
        style={{ gridColumn: `span ${section.span}` }}
      >
        <input
          className="room-name-input" aria-label="Room name"
          value={section.cont ? `${section.title}  (cont'd)` : section.title}
          readOnly={section.cont}
          onChange={(event) =>
            !section.cont &&
            dispatch({
              type: "setRoomName",
              roomId: section.sectionId,
              name: event.target.value,
            })
          }
          placeholder="Room name..."
        />
        {needsRoomNumber && (
          <span
            className="room-number-warning"
            title="This room has no number, so its items are coded 000-NN. Add a 2-4 digit room number to the name."
          >
            Add room no.
          </span>
        )}
        {showRemove && (
          <button
            className="btn-danger"
            onClick={() => {
              const room = data.rooms.find(
                (entry) => entry.id === section.sectionId,
              );
              const itemCount = room?.items?.length ?? 0;
              undoable(
                `${room?.name || "Room"} removed${itemCount ? ` (${itemCount} item${itemCount === 1 ? "" : "s"})` : ""}`,
                { type: "removeRoom", roomId: section.sectionId },
              );
            }}
          >
            Remove
          </button>
        )}
      </div>
    );
  };

  const renderItemCell = (section, item) => (
    <ItemCard
      key={`${activeId}:${item.id}`}
      projectId={activeIdRef.current}
      item={item}
      issueCode={getSectionIssueCode(section, item)}
      issueCodeStyle={getIssueCodeStyle({
        isNew: containsInlineTag(item.description, "u"),
        isCompleted: containsInlineTag(item.description, "s"),
      })}
      density={layout.density}
      persistPhotos
      onDescChange={(value) =>
        dispatch({
          type: "updateItem",
          id: item.id,
          field: "description",
          value,
        })
      }
      onPhoto={(url, position) => handlePhotoChange(item.id, url, position)}
      onPhotoError={setPhotoError}
      onRemove={() => {
        // The item's photo stays in IndexedDB so undo can bring both back.
        // Backups retain recovery photos; they never invalidate a live Undo.
        undoable(`${getSectionIssueCode(section, item)} removed`,
          section.sectionId === GENERAL_NOTES_SECTION_ID
            ? { type: "removeGeneralNote", id: item.id }
            : {
                type: "removeRoomItem",
                roomId: section.sectionId,
                itemId: item.id,
              },
        );
      }}
      onPositionChange={(position) => handlePositionChange(item.id, position)}
    />
  );

  const renderSummaryDescriptionCell = (entry) => (
    <div className="summary-cell summary-cell--description">
      <RichText
        className="summary-desc-edit"
        value={entry.description}
        onChange={(html) =>
          dispatch({
            type: "updateItem",
            id: entry.id,
            field: "description",
            value: html,
          })
        }
        placeholder="Click here to enter description"
        ariaLabel={`Summary description for item ${entry.issueCode}`}
      />
    </div>
  );

  const renderSummaryCount = () =>
    [
      `${summaryStats.total - summaryStats.completed} open`,
      `${summaryStats.new} new`,
      `${summaryStats.revised} revised`,
      `${summaryStats.completed} completed`,
    ].map((label) => (
      <span key={label} className="summary-stat">
        {label}
      </span>
    ));

  const renderActionCell = (section, key) => {
    const isLast = lastSectionChunk[section.sectionId] === section;
    if (!isLast) {
      return (
        <div
          key={key}
          className="row-action-spacer"
          style={{ gridColumn: `span ${section.span}` }}
        />
      );
    }

    if (section.sectionId === GENERAL_NOTES_SECTION_ID) {
      return (
        <button
          key={key}
          className="row-action-btn"
          style={{ gridColumn: `span ${section.span}` }}
          onClick={() => addAndFocus({ type: "addGeneralNote" })}
        >
          + Add note to {data.generalNotesTitle || "General"}
        </button>
      );
    }

    return (
      <button
        key={key}
        className="row-action-btn"
        style={{ gridColumn: `span ${section.span}` }}
        onClick={() =>
          addAndFocus({ type: "addRoomItem", roomId: section.sectionId })
        }
      >
        + Add item to {section.title || "this room"}
      </button>
    );
  };

  const renderSpacer = (span, key, className) => {
    if (span <= 0) return null;
    return (
      <div
        key={key}
        className={className}
        style={{ gridColumn: `span ${span}` }}
      />
    );
  };

  const renderRowGroup = (seg, key) => {
    const usedCols = seg.sections.reduce(
      (sum, section) => sum + section.span,
      0,
    );
    const remainingCols = layoutMetrics.columns - usedCols;
    const hasActions = seg.sections.some(
      (section) => lastSectionChunk[section.sectionId] === section,
    );

    return (
      <div key={key} className="content-row-group">
        <div className="content-row-headers">
          {seg.sections.map((section, index) =>
            renderHeaderCell(section, `${key}-header-${index}`),
          )}
          {renderSpacer(
            remainingCols,
            `${key}-header-spacer`,
            "section-header-spacer",
          )}
        </div>
        <div className="content-row-items">
          {seg.sections.flatMap((section) =>
            section.items.map((item) => renderItemCell(section, item)),
          )}
          {renderSpacer(remainingCols, `${key}-item-spacer`, "item-card empty")}
        </div>
        {hasActions && (
          <div className="content-row-actions">
            {seg.sections.map((section, index) =>
              renderActionCell(section, `${key}-action-${index}`),
            )}
            {renderSpacer(
              remainingCols,
              `${key}-action-spacer`,
              "row-action-spacer",
            )}
          </div>
        )}
      </div>
    );
  };

  const renderEmptySection = (seg, key) => {
    const section = seg.section;
    const isLast = lastSectionChunk[section.sectionId] === section;

    return (
      <div key={key} className="empty-section-group">
        <div className="content-row-headers">
          {renderHeaderCell(section, `${key}-header`)}
        </div>
        {isLast && (
          <div className="content-row-actions">
            {renderActionCell(section, `${key}-action`)}
          </div>
        )}
      </div>
    );
  };

  const pageClassName = [
    "page",
    `page--${layout.density.replace("x", "-")}`,
  ].join(" ");

  const renderDocumentHeader = (pageNumber, totalPages) => (
    <>
      <div className="doc-header">
        <div className="doc-header-left">
          <input
            className="doc-header-project" aria-label="Project address"
            value={data.project}
            placeholder="Project address"
            onChange={(event) =>
              dispatch({
                type: "setField",
                field: "project",
                value: event.target.value,
              })
            }
          />
          <input
            className="doc-header-projnum" aria-label="Project number"
            value={data.projectNum}
            placeholder="Project number"
            onChange={(event) =>
              dispatch({
                type: "setField",
                field: "projectNum",
                value: event.target.value,
              })
            }
          />
        </div>
        <div className="doc-header-center">
          <input
            className="doc-header-title" aria-label="Document title"
            value={data.title}
            placeholder="Punch List"
            onChange={(event) =>
              dispatch({
                type: "setField",
                field: "title",
                value: event.target.value,
              })
            }
          />
          <input
            className="doc-header-date" aria-label="Document date"
            value={data.date}
            placeholder="Date"
            onChange={(event) =>
              dispatch({
                type: "setField",
                field: "date",
                value: event.target.value,
              })
            }
          />
        </div>
        <div className="doc-header-right">
          <input
            className="doc-header-firm" aria-label="Prepared by"
            value={data.firm ?? ""}
            size={Math.max(24, Math.min(34, (data.firm ?? "").length + 2))}
            placeholder="Prepared by"
            onChange={(event) =>
              dispatch({
                type: "setField",
                field: "firm",
                value: event.target.value,
              })
            }
          />
          <div className="doc-header-page">
            page {pageNumber} of {totalPages}
          </div>
        </div>
      </div>
      <hr className="doc-header-rule" />
    </>
  );

  const renderHeaderNote = () => (
    <div className="header-note">
      <RichText
        value={data.headerNote ?? ""}
        onChange={(html) =>
          dispatch({ type: "setField", field: "headerNote", value: html })
        }
        placeholder="Header note..."
        className="header-note-input" ariaLabel="Document formatting legend" toolbar={false}
      />
    </div>
  );

  const renderSiteConditions = () => (
    <div>
      <div className="section-label-row">
        <div className="section-label">Site Conditions</div>
        <input
          className="site-input site-date-input" aria-label="Walkthrough date and time"
          value={data.punchlistDate ?? ""}
          onChange={(event) =>
            dispatch({
              type: "setField",
              field: "punchlistDate",
              value: event.target.value,
            })
          }
          placeholder="Punch list date and time"
        />
      </div>
      <ul className="site-list">
        {data.siteConditions.map((condition, index) => (
          <li key={index} className="site-item">
            <span className="site-bullet">-</span>
            <AutoTextArea
              className="site-input"
              value={condition}
              onChange={(event) =>
                dispatch({
                  type: "setSiteCondition",
                  index,
                  value: event.target.value,
                })
              }
              aria-label={`Site condition ${index + 1}`}
              placeholder="Add condition..."
            />
            <button
              className="site-remove" aria-label={`Remove site condition ${index + 1}`}
              onClick={() => undoable("Site condition removed", { type: "removeSiteCondition", index })}
            >
              x
            </button>
          </li>
        ))}
      </ul>
      <button
        className="add-inline"
        onClick={() => dispatch({ type: "addSiteCondition" })}
      >
        + Add condition
      </button>
    </div>
  );

  const renderSummaryPage = (segments, pageIdx, totalPages) => {
    const headerSegs = segments.filter(
      (seg) => seg.type === "header" || seg.type === "siteConditions",
    );
    const summarySeg = segments.find((seg) => seg.type === "summary");
    if (!summarySeg) return null;

    return (
      <div key={`summary-${pageIdx}`} className="page page--summary">
        {renderDocumentHeader(pageIdx + 1, totalPages)}
        {headerSegs.some((seg) => seg.type === "siteConditions") && (
          <>
            {renderHeaderNote()}
            {renderSiteConditions()}
          </>
        )}

        <div className="summary-page-body">
          <div className="summary-header-row">
            <div className="section-label">Summary</div>
            {layout.showCount && (
              <div className="summary-count">{renderSummaryCount()}</div>
            )}
          </div>

          <div className="summary-table-head">
            <div className="summary-col summary-col--location">Location</div>
            <div className="summary-col summary-col--id">Item</div>
            <div className="summary-col summary-col--description">
              Description
            </div>
          </div>

          <div className="summary-list">
            {summarySeg.entries.map((entry) => (
              <div key={entry.id} className="summary-row">
                <div
                  className="summary-cell summary-cell--location"
                  title={entry.location}
                >
                  {entry.location}
                </div>
                <div
                  className="summary-cell summary-cell--id"
                  style={getIssueCodeStyle({
                    isNew: entry.isNew,
                    isCompleted: entry.isCompleted,
                  })}
                >
                  {entry.issueCode}
                </div>
                {renderSummaryDescriptionCell(entry)}
              </div>
            ))}
          </div>
        </div>
      </div>
    );
  };

  const renderDocumentEnd = (key) => (
    <div className="document-end-group" key={key}>
      <button className="add-room-btn" onClick={handleAddRoom} type="button">
        + Add room
      </button>
      <div className="document-end">
        <div className="document-end-rule" />
        <div className="document-end-title">End of Punch List</div>
        <ul className="site-list document-end-list">
          {data.endOfPunchListEntries.map((entry, index) => (
            <li className="site-item document-end-item" key={index}>
              <span className="site-bullet">-</span>
              <input
                className="site-input document-end-entry-input"
                type="text"
                value={entry}
                onChange={(event) =>
                  dispatch({
                    type: "setDocumentEndEntry",
                    index,
                    value: event.target.value,
                  })
                }
                placeholder="Punch List issued [date]"
                aria-label={`End of Punch List entry ${index + 1}`}
              />
              <button
                className="site-remove"
                onClick={() =>
                  dispatch({ type: "removeDocumentEndEntry", index })
                }
                type="button"
                aria-label={`Remove End of Punch List entry ${index + 1}`}
              >
                x
              </button>
            </li>
          ))}
        </ul>
        <button
          className="add-inline document-end-add"
          onClick={() => dispatch({ type: "addDocumentEndEntry" })}
          type="button"
        >
          + Add issue date
        </button>
      </div>
    </div>
  );

  const renderDetailPage = (
    segments,
    pageIdx,
    totalPages,
  ) => {
    const headerSegs = segments.filter(
      (seg) => seg.type === "header" || seg.type === "siteConditions",
    );
    const contentSegs = segments.filter(
      (seg) => seg.type !== "header" && seg.type !== "siteConditions",
    );
    const hasSiteConditions = headerSegs.some(
      (seg) => seg.type === "siteConditions",
    );
    const contentRows = hasSiteConditions
      ? Math.max(
          1,
          contentSegs.filter(
            (seg) => seg.type === "rowGroup" || seg.type === "documentEnd",
          ).length,
        )
      : layoutMetrics.otherPageRows;
    const showInlineSummaryCount =
      summaryPages.length === 0 && pageIdx === 0 && contentSegs.length > 0;

    return (
      <div key={`detail-${pageIdx}`} className={pageClassName}>
        {renderDocumentHeader(pageIdx + 1, totalPages)}

        {headerSegs.some((seg) => seg.type === "siteConditions") && (
          <>
            {renderHeaderNote()}
            {renderSiteConditions()}
          </>
        )}

        <div className="page-content">
          {showInlineSummaryCount && layout.showCount && (
            <div className="summary-header-row summary-header-row--detail">
              <div className="summary-count">{renderSummaryCount()}</div>
            </div>
          )}
          <div
            className="page-content-body"
            style={{
              "--grid-cols": String(layoutMetrics.columns),
              "--content-rows": String(contentRows),
            }}
          >
            {contentSegs.map((seg, segIdx) => {
              if (seg.type === "rowGroup") {
                return renderRowGroup(
                  seg,
                  `page-${pageIdx}-row-${segIdx}`,
                );
              }
              if (seg.type === "documentEnd") {
                return renderDocumentEnd(
                  `page-${pageIdx}-end-${segIdx}`,
                );
              }
              return renderEmptySection(
                seg,
                `page-${pageIdx}-empty-${segIdx}`,
              );
            })}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div
      className={[
        "app",
        sidebarOpen ? "app--sidebar-open" : "",
        importOpen ? "app--import-open" : "",
        data.isExample ? "app--example" : "",
        (saveError || photoError) ? "app--alert" : "",
        fitWidth ? "app--fit-width" : "",
      ]
        .filter(Boolean)
        .join(" ")}
    >
      <ProjectSidebar
        isOpen={sidebarOpen}
        onToggle={() => {
          setSidebarOpen((value) => !value);
          requestAnimationFrame(() => document.querySelector(".sidebar-toggle")?.focus());
        }}
        projects={projects}
        activeId={activeId}
        onOpen={switchToProject}
        onNew={handleNewProject}
        onDuplicate={handleDuplicate}
        onDelete={handleDeleteProject}
        layout={layout}
        onLayoutChange={(layoutUpdate) =>
          dispatch({ type: "setLayout", layout: layoutUpdate })
        }
        onSortRooms={handleSortRooms}
        onCopyNotes={handleCopyNotes}
        copyStatus={
          saveStatus === "Punch list text copied" ? "Copied" : undefined
        }
        onSaveToFile={handleSaveToFile}
        onLoadFromFile={handleLoadFromFile}
        onClear={handleClearAll}
        clearConfirm={clearConfirm}
        backupFolderName={backupFolderName}
        backupFolderPending={
          backupFolder.name !== null && backupFolder.permission !== "granted"
            ? backupFolder.name
            : null
        }
        backupFolderSupported={folderChoiceSupported}
        onChooseBackupFolder={handleChooseBackupFolder}
        onReconnectBackupFolder={handleReconnectBackupFolder}
      />

      <WorkspaceTools data={data} activeId={activeId} fitWidth={fitWidth} onFitWidth={setFitWidth}
        projects={projects} onOverflow={setOverflowItems} onClosePanels={() => {
          setImportOpen(false); setHelpOpen(false); setSidebarOpen(false);
          document.querySelector(".btn-import-top")?.focus();
        }} />
      {overflowItems.length > 0 && <div className="page-fit-warning" role="alert">
        <strong>Some text does not fit the printed page.</strong> Shorten the highlighted text before printing.
        <button type="button" onClick={() => document.querySelector(".page-overflow")?.scrollIntoView({ block: "center" })}>Find text</button>
      </div>}

      <div className="toolbar">
        <div className="toolbar-left">
          <div className="toolbar-product">Punch List</div>
          <div className="toolbar-context">
            <span className="toolbar-document">
              {data.project
                ? `${data.project}${data.isExample ? " (Example)" : ""}`
                : "Untitled punch list"}
            </span>
            <span className="toolbar-title">
              {data.isExample ? (
                <>
                  {data.projectNum} <span aria-hidden="true">·</span>{" "}
                  {data.firm} <span aria-hidden="true">·</span> {data.date}
                </>
              ) : (
                <>
                  {data.title || "Punch List"}{" "}
                  <span aria-hidden="true">·</span> {data.date || "No date"}
                </>
              )}
            </span>
          </div>
        </div>
        <div className="toolbar-right">
          {(
            <span className="save-status" role="status" aria-live="polite">
              <span className="save-status-dot" aria-hidden="true" />
              {backupNotice || saveStatus || (ready ? "Saved in this browser" : "Loading…")}
            </span>
          )}
          <button
            className="btn btn-secondary btn-help-top"
            onClick={() => {
              setHelpOpen((open) => !open);
              setImportOpen(false);
            }}
            title="How it works"
            aria-label={helpOpen ? "Close how it works" : "How it works"}
          >
            <HelpIcon />
            <span className="btn-help-label">How it works</span>
          </button>
          <button
            className="btn btn-secondary btn-import-top"
            onClick={() => {
              if (importOpen) {
                setImportOpen(false);
              } else {
                handleOpenImport();
              }
            }}
            title="Import notes"
            aria-expanded={importOpen}
            aria-controls="import-workspace"
          >
            <ImportIcon />
            Import notes
          </button>
          <button
            className="btn btn-print"
            onClick={handlePreviewAndPrint}
            disabled={!ready || overflowItems.length > 0 || conflict}
          >
            <DocumentIcon />
            Preview / Print PDF
          </button>
        </div>
      </div>

      {(saveError || photoError) && (
        <div className="save-error" role="alert">
          <span className="save-error-icon" aria-hidden="true">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinecap="round"
            >
              <path d="M12 9v4M12 17h.01" />
              <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
            </svg>
          </span>
          <span className="save-error-message">{saveError || photoError}</span>
          {conflict && <button type="button" className="btn btn-secondary"
            onClick={() => switchToProject(activeIdRef.current)}>Reopen saved copy</button>}
          <button
            className="btn btn-secondary save-error-action"
            onClick={handleSaveToFile}
            type="button"
          >
            Save backup file
          </button>
          <button
            className="save-error-dismiss"
            onClick={() => { setSaveError(""); setPhotoError(""); }}
            type="button"
            aria-label="Dismiss storage warning"
          >
            ✕
          </button>
        </div>
      )}

      {undoState && (
        <div className="undo-toast" role="status" aria-live="polite">
          <span className="undo-toast-message">{undoState.label}</span>
          <button
            className="undo-toast-action"
            onClick={handleUndo}
            type="button"
          >
            Undo
          </button>
          <button
            className="undo-toast-dismiss"
            onClick={() => {
              clearTimeout(undoTimer.current);
              setUndoState(null);
            }}
            type="button"
            aria-label="Dismiss undo"
          >
            ✕
          </button>
        </div>
      )}

      {helpOpen && (
        <div className="help-panel">
          <div className="import-panel-header">
            <div className="import-panel-label">How it works</div>
            <button
              className="import-close"
              onClick={() => setHelpOpen(false)}
              aria-label="Close help panel"
            >
              ✕
            </button>
          </div>
          <div className="import-panel-body">
            <p className="help-intro">
              Draft in Word, Docs, Notes, or the text editor you already use.
              Punch List turns that outline into a numbered photo document.
            </p>
            <ol className="help-steps">
              {[
                <>
                  <strong>Write your notes in Word, Docs, Notes, or another editor.</strong>{" "}
                  Make each room a top-level bullet and indent its items below.
                </>,
                <>
                  <strong>Import the outline here.</strong> Paste it or load a
                  Word or text file; item IDs are assigned automatically.
                </>,
                <>
                  <strong>Add photos to the numbered items.</strong> Click a photo
                  area or drag images in from a folder.
                </>,
                <>
                  <strong>Add the issue date and save the PDF.</strong> The PDF is the
                  record of that version; the punch list stays editable.
                </>,
              ].map((text, i) => (
                <li key={i}>
                  <span className="help-step-num">{i + 1}</span>
                  <span>{text}</span>
                </li>
              ))}
            </ol>
            <div className="help-template-callout">
              <div className="help-template-copy">
                <strong>Start from a template</strong>
                <span>
                  Copy the bullet structure, then draft the list in your preferred
                  editor before importing it here.
                </span>
              </div>
              <button
                className="help-template-btn"
                onClick={handleCopyTemplate}
                type="button"
              >
                {templateCopyStatus || "Copy punch list template"}
              </button>
            </div>
            <p className="help-note">
              Missed something after importing? Add a room or item directly on
              the page. Re-importing numbered notes updates them without
              detaching their photos.
            </p>
            <div className="help-issue-callout">
              <strong>The PDF is your saved version</strong>
              <span>
                Use Add issue date at the end of the punch list, then use
                Preview / Print PDF. The app keeps one editable working document.
              </span>
            </div>
          </div>
        </div>
      )}

      {importOpen && (
        <aside
          className="import-panel import-workspace"
          id="import-workspace"
          role="dialog"
          aria-modal="false"
          aria-labelledby="import-workspace-title"
        >
          <div className="import-panel-header">
            <div>
              <div className="import-panel-label" id="import-workspace-title">
                {data.isExample ? "Start your punch list" : "Import notes"}
              </div>
              <p className="import-panel-copy">
                {data.isExample
                  ? "Replace the practice outline with your notes, then build a new project."
                  : "Review a long outline comfortably before merging it into this project."}
              </p>
            </div>
            <button
              className="import-close"
              onClick={() => setImportOpen(false)}
              aria-label="Close import panel"
            >
              ✕
            </button>
          </div>

          <div className="import-panel-body">
            {importStatus && <div className="import-status import-result" role="status">{importStatus}</div>}
            {importReview && (() => {
              const result = mergeImportedNotes(data, importReview.parsed, { removeMissing });
              const oldIds = new Set(allItems(result.data).map((item) => item.id));
              const removals = allItems(data).filter((item) => !oldIds.has(item.id));
              return <section className="import-review" aria-label="Review import changes">
                <strong>Review changes before importing</strong>
                <p>{result.counts.updatedCount} matched · {result.counts.newCount} added · {result.counts.removedCount} removed</p>
                <p>Matched items keep their numbers and photos. Unmatched text is added as new items.</p>
                <label><input type="checkbox" checked={removeMissing} onChange={(event) => setRemoveMissing(event.target.checked)} /> Remove omitted items in the imported rooms</label>
                {removals.length > 0 && <ul>{removals.map((item) => <li key={item.id}>{item.description.replace(/<[^>]+>/g, "")}</li>)}</ul>}
                {result.counts.replacedSiteConditions && <p>Site conditions will be replaced by the imported conditions.</p>}
                <div className="import-review-actions">
                  <button type="button" className="btn btn-print" onClick={() => {
                    if (dataRef.current !== importReview.baseline) {
                      setImportReview(null); setImportStatus("The document changed. Review the import again before applying it."); return;
                    }
                    applyImport(importReview.parsed, removeMissing);
                  }}>Apply import</button>
                  <button type="button" className="btn btn-secondary" onClick={() => setImportReview(null)}>Back to notes</button>
                </div>
              </section>;
            })()}
            <div className="import-workspace-content" hidden={Boolean(importReview)}>
              <p className="import-section-heading">Paste your notes</p>
              <p className="import-helper import-helper--muted">
                Room names are top-level bullets; punch items are indented
                below. Paste from Word, Docs, or Notes, or load a Word or text
                file.
              </p>
              <OutlineEditor
                ref={outlineEditorRef}
                className="import-textarea import-outline-editor"
                value={importText}
                onChange={(value) => {
                  setImportText(value);
                  setImportReview(null);
                  setImportStatus("");
                }}
                onStructuredPaste={handleStructuredImportPaste}
                onShortcut={handleImportShortcut}
                placeholder="Paste your bulleted or numbered outline here..."
                ariaLabel="Punch list outline"
              />
              <div
                className="import-format-toolbar"
                role="group"
                aria-label="Format selected punch item text"
              >
                <div className="import-format-toolbar-copy">
                  <strong>Format selected text</strong>
                  <span>Format one item or select across several.</span>
                </div>
                <div className="import-format-actions">
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => applyImportFormatting("bold", "bold")}
                    aria-label="Bold selected text"
                    aria-keyshortcuts="Control+B Meta+B"
                    title="Bold · Ctrl+B"
                  >
                    <strong>B</strong>
                    <kbd>Ctrl+B</kbd>
                  </button>
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() =>
                      applyImportFormatting("underline", "underline")
                    }
                    aria-label="Underline selected text"
                    aria-keyshortcuts="Control+U Meta+U"
                    title="Underline · Ctrl+U"
                  >
                    <span className="import-format-underline">U</span>
                    <kbd>Ctrl+U</kbd>
                  </button>
                  <button
                    type="button"
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() =>
                      applyImportFormatting("strikeThrough", "strikethrough")
                    }
                    aria-label="Strikethrough selected text"
                    aria-keyshortcuts="Control+Shift+X Meta+Shift+X"
                    title="Strikethrough · Ctrl+Shift+X"
                  >
                    <span className="import-format-strike">S</span>
                    <kbd>Ctrl+Shift+X</kbd>
                  </button>
                </div>
              </div>
              <div className="formatting-primer">
                <div className="formatting-primer-title">Formatting primer</div>
                <ul>
                  <li>
                    Load .docx, .md/.markdown, or .txt notes with Load notes
                    file below.
                  </li>
                  <li>Top-level bullets or numbered lines are rooms or areas.</li>
                  <li>Indented bullets or numbered lines become punch items.</li>
                  <li>Select across several items to format them together.</li>
                  <li>Underline marks new; bold marks revised; strike marks complete.</li>
                  <li>Re-importing numbered notes keeps their photos attached.</li>
                </ul>
              </div>
            </div>

            <div className="import-workspace-footer" hidden={Boolean(importReview)}>
              <div className="import-actions">
              <label className="import-file-btn" role="button" tabIndex={0} onKeyDown={(event) => {
                if (event.key === "Enter" || event.key === " ") { event.preventDefault(); event.currentTarget.querySelector("input").click(); }
              }}>
                <svg
                  className="import-file-icon"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <path d="M14 2v6h6" />
                </svg>
                Load notes file
                <input
                  type="file"
                  accept=".docx,.md,.markdown,.txt,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/markdown,text/plain"
                  onChange={handleImportFile}
                  hidden
                />
              </label>
              <button
                className="btn btn-import"
                onClick={handleImportSubmit}
                disabled={!importText.trim()}
              >
                <ImportIcon />
                {allItems(data).length && !data.isExample ? "Review import" : "Import & build punch list"}
              </button>
              </div>
            </div>
          </div>
        </aside>
      )}

      {data.isExample && (
        <section className="example-banner" aria-label="Example project notice">
          <div className="example-banner-details">
            <span className="example-banner-icon" aria-hidden="true">
              <HelpIcon />
            </span>
            <div className="example-banner-copy">
              <strong>You're viewing an example</strong>
              <span>
                Explore freely. Changes stay in this practice project and never
                affect your real punch lists.
              </span>
            </div>
          </div>
          <button
            className="btn btn-import example-banner-action"
            onClick={handleOpenImport}
            type="button"
          >
            Start your punch list
          </button>
        </section>
      )}

      <div className="pages" inert={!ready || conflict} aria-busy={!ready}>
        {pages.map((page, pageIdx) =>
          page.kind === "summary"
            ? renderSummaryPage(page.segments, pageIdx, pages.length)
            : renderDetailPage(
                page.segments,
                pageIdx,
                pages.length,
              ),
        )}
        {data.rooms.length === 0 &&
          data.generalNotes.length === 0 &&
          !helpOpen &&
          !importOpen && (
          <div className="empty-state">
            <div className="empty-state-icon">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M14 2H7a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" />
                <path d="M14 2v6h6M9 13h6M9 17h4" />
              </svg>
            </div>
            <div className="empty-state-kicker">Recommended workflow</div>
            <h2 className="empty-state-heading">Write elsewhere. Import here.</h2>
            <p className="empty-state-body">
              Draft in Word, Docs, Notes, or any text editor that makes writing
              easy. Use a bullet or number for each room and indent the punch
              items below it.
            </p>
            <pre className="empty-state-example">{`1. Kitchen 102
    1. Adjust cabinet reveal
    2. Touch up paint at window return`}</pre>
            <ol className="empty-state-steps">
              <li><strong>Import</strong> your bulleted or numbered outline.</li>
              <li><strong>Drag photos</strong> onto the numbered items.</li>
              <li><strong>Print or save</strong> the finished PDF.</li>
            </ol>
            <div className="empty-state-actions">
              <button
                className="btn btn-import empty-state-btn"
                onClick={handleOpenImport}
              >
                <ImportIcon />
                Import notes
              </button>
              <button
                className="btn btn-secondary empty-state-btn"
                onClick={handleCopyTemplate}
              >
                {templateCopyStatus || "Copy outline template"}
              </button>
            </div>
            <p className="empty-state-hint">
              Need to catch a late item? Rooms and items can still be added
              directly on the document after import.
            </p>
          </div>
        )}
      </div>

    </div>
  );
}
