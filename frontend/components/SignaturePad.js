"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Finger / stylus signature (or a thumb mark drawn on the screen) as a small
 * PNG data URL. Not a biometric fingerprint — that needs a certified device.
 */
export default function SignaturePad({ labels, onSave, onCancel }) {
  const canvasRef = useRef(null);
  const drawing = useRef(false);
  const [empty, setEmpty] = useState(true);

  useEffect(() => {
    const c = canvasRef.current;
    const ratio = window.devicePixelRatio || 1;
    c.width = c.offsetWidth * ratio;
    c.height = c.offsetHeight * ratio;
    const ctx = c.getContext("2d");
    ctx.scale(ratio, ratio);
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#1d2a24";
  }, []);

  const point = (e) => {
    const r = canvasRef.current.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const down = (e) => {
    e.preventDefault();
    canvasRef.current.setPointerCapture(e.pointerId);
    drawing.current = true;
    const ctx = canvasRef.current.getContext("2d");
    const p = point(e);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + 0.1, p.y + 0.1);
    ctx.stroke();
    setEmpty(false);
  };
  const move = (e) => {
    if (!drawing.current) return;
    const ctx = canvasRef.current.getContext("2d");
    const p = point(e);
    ctx.lineTo(p.x, p.y);
    ctx.stroke();
  };
  const up = () => (drawing.current = false);

  function clear() {
    const c = canvasRef.current;
    c.getContext("2d").clearRect(0, 0, c.width, c.height);
    setEmpty(true);
  }

  function save() {
    // Downscale so the signature stays small (well under the 300 KB limit).
    const src = canvasRef.current;
    const out = document.createElement("canvas");
    out.width = 480;
    out.height = Math.round((480 * src.height) / src.width);
    const ctx = out.getContext("2d");
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.drawImage(src, 0, 0, out.width, out.height);
    onSave(out.toDataURL("image/png"));
  }

  return (
    <div>
      <div className="muted small" style={{ marginBottom: 6 }}>{labels.signHere}</div>
      <canvas ref={canvasRef} className="sigpad" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={up} />
      <div className="row" style={{ marginTop: 8 }}>
        <button className="btn" onClick={save} disabled={empty}>{labels.saveSignature}</button>
        <button className="btn secondary" onClick={clear}>{labels.clear}</button>
        <button className="btn ghost" onClick={onCancel}>✕</button>
      </div>
    </div>
  );
}
