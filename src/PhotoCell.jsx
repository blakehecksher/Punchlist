import { useState, useRef, useCallback, useEffect } from "react";

const MAX_DIM = 1200;
const QUALITY = 0.7;

function compressImage(file) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    // Without an error path a corrupt/unsupported image left this promise
    // pending forever and leaked the object URL.
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That image could not be read."));
    };
    img.onload = () => {
      try {
        let { width, height } = img;
        if (width > MAX_DIM || height > MAX_DIM) {
          const ratio = Math.min(MAX_DIM / width, MAX_DIM / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        canvas.getContext("2d").drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", QUALITY));
      } catch (error) {
        reject(error);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    img.src = url;
  });
}

function rotateImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onerror = () => reject(new Error("That image could not be rotated."));
    img.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = img.height;
        canvas.height = img.width;
        const context = canvas.getContext("2d");
        context.translate(canvas.width, 0);
        context.rotate(Math.PI / 2);
        context.drawImage(img, 0, 0);
        resolve(canvas.toDataURL("image/jpeg", QUALITY));
      } catch (error) {
        reject(error);
      }
    };
    img.src = dataUrl;
  });
}

/**
 * PhotoCell — photo display with full pan/zoom in both axes.
 *
 * Uses background-image + background-size/position for rendering.
 * At scale=1 the image fills the cell (like background-size:cover)
 * centered at (x%, y%). Dragging shifts the background-position,
 * scroll-wheel zooms. Position persists to IndexedDB.
 *
 * pos = { scale, x, y } where x/y are background-position percentages.
 * At scale=1, background-size is "cover". At scale>1, background-size
 * grows proportionally so the image is larger than the cell and can
 * be panned freely in both directions.
 */
const DEFAULT_POS = { scale: 1, x: 50, y: 50 };

export default function PhotoCell({ issueCode, photo, position, onPhoto, onRemove, onPositionChange, onError }) {
  const [dragOver, setDragOver] = useState(false);
  const [pos, setPos] = useState(position ?? DEFAULT_POS);
  const [photoKey, setPhotoKey] = useState(photo);
  const [isRotating, setIsRotating] = useState(false);
  const [isReading, setIsReading] = useState(false);
  const [error, setError] = useState("");
  const mounted = useRef(true);
  const posRef = useRef(pos);
  const [imageRatio, setImageRatio] = useState(null);
  const fileRef = useRef();
  const cellRef = useRef();
  const dragging = useRef(false);
  const lastClient = useRef({ x: 0, y: 0 });

  // Reset position when the photo changes
  if (photo !== photoKey) {
    setPhotoKey(photo);
    setPos(position ?? DEFAULT_POS);
  }

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (position) { setPos(position); posRef.current = position; }
  }, [position]);

  useEffect(() => {
    if (!photo) {
      setImageRatio(null);
      return undefined;
    }
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth && img.naturalHeight) {
        setImageRatio(img.naturalWidth / img.naturalHeight);
      }
    };
    img.src = photo;
    return () => { img.onload = null; };
  }, [photo]);

  // Commit crop changes during the input event. Pending timers used to write
  // to a card or project after it had been unmounted.
  const persistPosition = useCallback((newPos) => {
    posRef.current = newPos;
    setPos(newPos);
    onPositionChange?.(newPos);
  }, [onPositionChange]);

  const handleFile = useCallback(async (file) => {
    if (!file || isReading) return;
    setIsReading(true);
    setError("");
    try {
      if (!file.type.startsWith("image/")) throw new Error("Choose a supported image, such as JPEG or PNG.");
      const dataUrl = await compressImage(file);
      if (!mounted.current) return;
      const saved = await onPhoto(dataUrl, DEFAULT_POS);
      if (saved === false) throw new Error("The photo could not be saved. The previous image has been kept.");
      if (mounted.current) { posRef.current = DEFAULT_POS; setPos(DEFAULT_POS); }
    } catch {
      if (mounted.current) {
        const message = "That photo could not be read or saved. Try a JPEG or PNG, and check available browser storage.";
        setError(message);
        onError?.(message);
      }
    } finally {
      if (mounted.current) setIsReading(false);
    }
  }, [onPhoto, onError, isReading]);

  const handleDrop = useCallback((e) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files[0];
    handleFile(file);
  }, [handleFile]);


  // Drag uses window-level listeners so it continues outside the cell.
  // We store the cleanup ref so mouseup can remove both listeners.
  const cleanupDrag = useRef(null);
  useEffect(() => () => cleanupDrag.current?.(), []);

  const handlePointerDown = useCallback((e) => {
    if (!photo || e.button !== 0 || e.target.closest("button")) return;
    e.preventDefault();
    dragging.current = true;
    lastClient.current = { x: e.clientX, y: e.clientY };

    const onMove = (ev) => {
      if (!cellRef.current) return;
      const rect = cellRef.current.getBoundingClientRect();
      const dx = ev.clientX - lastClient.current.x;
      const dy = ev.clientY - lastClient.current.y;
      lastClient.current = { x: ev.clientX, y: ev.clientY };

      const prev = posRef.current;
        const sensitivity = 100 / prev.scale;
        const pctX = -(dx / rect.width) * sensitivity;
        const pctY = -(dy / rect.height) * sensitivity;
        const next = {
          ...prev,
          x: Math.max(0, Math.min(100, prev.x + pctX)),
          y: Math.max(0, Math.min(100, prev.y + pctY)),
        };
      posRef.current = next;
      setPos(next);
    };

    const onUp = () => {
      persistPosition(posRef.current);
      cleanup();
    };

    const cleanup = () => {
      dragging.current = false;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", cleanup);
      cleanupDrag.current = null;
    };

    // Remove any stale listeners before adding new ones
    if (cleanupDrag.current) cleanupDrag.current();
    cleanupDrag.current = cleanup;

    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", cleanup);
  }, [photo, persistPosition]);

  const handleRemove = useCallback(async (e) => {
    e.stopPropagation();
    await onRemove();
  }, [onRemove]);

  const handleRotate = useCallback(async (e) => {
    e.stopPropagation();
    if (!photo || isRotating) return;
    setIsRotating(true);
    try {
      const rotatedDataUrl = await rotateImage(photo);
      if (mounted.current) await onPhoto(rotatedDataUrl, posRef.current);
    } catch {
      onError?.("This photo could not be rotated. The previous photo has been kept.");
    } finally {
      if (mounted.current) setIsRotating(false);
    }
  }, [photo, isRotating, onPhoto, onError]);

  const handleZoomIn = useCallback((e) => {
    e.stopPropagation();
    persistPosition({ ...posRef.current, scale: Math.min(4, posRef.current.scale + 0.25) });
  }, [persistPosition]);

  const handleZoomOut = useCallback((e) => {
    e.stopPropagation();
    persistPosition({ ...posRef.current, scale: Math.max(1, posRef.current.scale - 0.25) });
  }, [persistPosition]);

  // Background-based rendering: at scale=1 it's equivalent to
  // background-size:cover centered. At scale>1 the background is
  // proportionally larger, and background-position pans in both axes.
  // Scale the image from a true cover fit. The old width-only sizing could
  // leave a rotated landscape photo shorter than the cell, which made
  // vertical background-position movement feel reversed while dragging.
  const cellRect = cellRef.current?.getBoundingClientRect();
  const coverScale = imageRatio && cellRect?.width && cellRect?.height
    ? Math.max(1, (cellRect.height * imageRatio) / cellRect.width)
    : 1;
  const bgStyle = photo ? {
    backgroundImage: `url(${photo})`,
    backgroundSize: `${pos.scale * coverScale * 100}% auto`,
    backgroundPosition: `${pos.x}% ${pos.y}%`,
    backgroundRepeat: "no-repeat",
  } : undefined;

  return (
    <div
      ref={cellRef}
      className={`photo-cell${photo ? " has-photo" : ""}${dragOver ? " drag-over" : ""}`}
      style={bgStyle}
      role={photo ? "group" : "button"}
      tabIndex={0}
      aria-label={photo ? `Edit photo for item ${issueCode}. Arrow keys move the crop.` : `Add photo to item ${issueCode}`}
      aria-busy={isReading || isRotating}
      onDragOver={e => { e.preventDefault(); setDragOver(true); }}
      onDragLeave={() => setDragOver(false)}
      onDrop={handleDrop}
      onClick={() => !photo && fileRef.current.click()}
      onKeyDown={e => {
        if (e.target !== e.currentTarget) return;
        const arrows = { ArrowLeft: [5, 0], ArrowRight: [-5, 0], ArrowUp: [0, 5], ArrowDown: [0, -5] };
        if (photo && arrows[e.key]) {
          e.preventDefault();
          const [dx, dy] = arrows[e.key];
          persistPosition({ ...posRef.current, x: Math.max(0, Math.min(100, posRef.current.x + dx)), y: Math.max(0, Math.min(100, posRef.current.y + dy)) });
        }
        if (!photo && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          fileRef.current.click();
        }
      }}
      onPointerDown={handlePointerDown}
    >
      <input ref={fileRef} type="file" accept="image/*" style={{ display: "none" }}
        onChange={e => { if (e.target.files[0]) handleFile(e.target.files[0]); e.target.value = ""; }} />
      {photo ? (
        <>
        <span className="sr-only" role="img" aria-label={`Photo for item ${issueCode}`} />
        <div className="photo-controls">
          <button type="button" className="photo-btn" onClick={handleZoomIn} aria-label="Zoom in" title="Zoom in">+</button>
          <button type="button" className="photo-btn" onClick={handleZoomOut} aria-label="Zoom out" title="Zoom out">−</button>
          <button type="button" className="photo-btn" onClick={handleRotate} disabled={isRotating} aria-label="Rotate photo clockwise" title="Rotate photo clockwise">↻</button>
          <button type="button" className="photo-btn photo-btn--text" onClick={(event) => { event.stopPropagation(); persistPosition(DEFAULT_POS); }} title="Reset photo crop">Reset</button>
          <button type="button" className="photo-btn photo-btn--text" onClick={(event) => { event.stopPropagation(); fileRef.current.click(); }} disabled={isReading}>Replace</button>
          <button type="button" className="photo-btn" onClick={handleRemove} aria-label={`Remove photo from item ${issueCode}`} title="Remove photo">✕</button>
        </div>
        </>
      ) : (
        <>
          <div className="photo-empty-label">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="3" y="3" width="18" height="18" rx="2"/>
              <circle cx="8.5" cy="8.5" r="1.5"/>
              <path d="M21 15l-5-5L5 21"/>
            </svg>
            <span className="photo-empty-screen">Add photo</span>
            <span className="photo-drop-copy">Click or drag and drop</span>
            <span className="photo-empty-print">No Photo Provided</span>
          </div>
        </>
      )}
      {isReading && <span className="photo-feedback" role="status">Reading photo…</span>}
      {error && <span className="photo-feedback photo-feedback--error" role="alert">{error}</span>}
    </div>
  );
}
