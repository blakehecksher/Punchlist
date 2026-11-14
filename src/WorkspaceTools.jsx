import { useEffect, useRef, useState } from "react";
import { formatIssueCode } from "./issueIds.js";
import { describeBackupAge } from "./projectStore.js";

export default function WorkspaceTools({ data, activeId, projects, fitWidth, onFitWidth, onOverflow, onClosePanels }) {
  const [query, setQuery] = useState("");
  const lastOverflow = useRef("");
  const entries = [
    ...data.generalNotes.map((item) => ({ item, room: data.generalNotesTitle || "General", code: formatIssueCode("generalNotes", data.generalNotesTitle, item.issueSeq) })),
    ...data.rooms.flatMap((room) => room.items.map((item) => ({ item, room: room.name, code: formatIssueCode("room", room.name, item.issueSeq) }))),
  ];
  const matches = query.trim() ? entries.filter(({ item, room, code }) =>
    `${room} ${code} ${item.description.replace(/<[^>]+>/g, " ")}`.toLowerCase().includes(query.trim().toLowerCase())) : [];
  const project = projects.find((entry) => entry.id === activeId);

  const jump = (id) => {
    const card = [...document.querySelectorAll("[data-item-id]")].find((element) => element.dataset.itemId === id);
    card?.scrollIntoView({ block: "center", behavior: "smooth" });
    card?.querySelector('[contenteditable="true"]')?.focus({ preventScroll: true });
    setQuery("");
  };

  useEffect(() => {
    const escape = (event) => {
      if (event.key === "Escape") { setQuery(""); onClosePanels(); }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, [onClosePanels]);

  useEffect(() => {
    const pages = document.querySelector(".pages");
    if (!pages) return;
    let frame;
    const inspect = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const style = getComputedStyle(pages);
        const available = pages.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
        pages.style.setProperty("--page-zoom", String(Math.min(1, Math.max(0.2, available / 1056))));
        const problem = [];
        for (const editor of document.querySelectorAll(".item-desc-edit, .summary-desc-edit, .header-note-input")) {
          const overflowing = editor.scrollHeight > editor.clientHeight + 3 || editor.scrollWidth > editor.clientWidth + 3;
          editor.classList.toggle("page-overflow", overflowing);
          if (overflowing) problem.push(editor.getAttribute("aria-label") || "Text");
        }
        for (const page of document.querySelectorAll(".page")) {
          if (page.scrollHeight > page.clientHeight + 4) problem.push("Page content");
        }
        const signature = JSON.stringify(problem);
        if (signature !== lastOverflow.current) { lastOverflow.current = signature; onOverflow(problem); }
      });
    };
    const observer = new ResizeObserver(inspect);
    observer.observe(pages);
    document.querySelectorAll(".page, .item-desc-edit, .summary-desc-edit").forEach((element) => observer.observe(element));
    window.addEventListener("resize", inspect);
    document.fonts?.ready.then(inspect);
    inspect();
    return () => { cancelAnimationFrame(frame); observer.disconnect(); window.removeEventListener("resize", inspect); };
  }, [data, fitWidth, onOverflow]);

  return <nav className="workspace-tools" aria-label="Document navigation">
    <label className="room-jump">Go to
      <select aria-label="Go to room" value="" onChange={(event) => {
        if (event.target.value) jump(event.target.value);
      }}>
        <option value="">Room or area…</option>
        {data.generalNotes.length > 0 && <option value={data.generalNotes[0].id}>{data.generalNotesTitle || "General"}</option>}
        {data.rooms.filter((room) => room.items.length).map((room) => <option key={room.id} value={room.items[0].id}>{room.name}</option>)}
      </select>
    </label>
    <div className="document-search">
      <input aria-label="Find room, item number, or text" placeholder="Find room, item #, or text" value={query} onChange={(event) => setQuery(event.target.value)}
        onKeyDown={(event) => { if (event.key === "Enter" && matches.length) jump(matches[0].item.id); }} />
      {query.trim() && <div className="document-search-results" role="region" aria-label="Search results">
        {matches.length === 0 ? <p>No matching items.</p> : matches.slice(0, 20).map(({ item, room, code }) =>
          <button type="button" key={item.id} onClick={() => jump(item.id)}><strong>{code}</strong> {room}<span>{item.description.replace(/<[^>]+>/g, " ")}</span></button>)}
      </div>}
    </div>
    <label className="view-size">View
      <select aria-label="Document view size" value={fitWidth ? "fit" : "actual"} onChange={(event) => onFitWidth(event.target.value === "fit")}>
        <option value="actual">Actual size</option><option value="fit">Fit width</option>
      </select>
    </label>
    <span className="backup-age" title="A download starts a file transfer; verify the file in Downloads. A folder backup is confirmed after its write finishes.">
      {project?.lastDownloadAt && (!project.lastBackupAt || project.lastDownloadAt > project.lastBackupAt)
        ? `Download requested ${new Date(project.lastDownloadAt).toLocaleDateString()} · check Downloads`
        : project?.lastBackupAt ? describeBackupAge(project.lastBackupAt) : "No backup recorded"}
    </span>
  </nav>;
}
