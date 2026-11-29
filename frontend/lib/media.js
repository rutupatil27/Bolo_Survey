"use client";

// Field evidence helpers: GPS position of the house and a compressed photo.

/**
 * Current position, or a reason it isn't available. Never throws.
 * Needs a secure page (https or localhost) and the user's permission.
 */
export function getLocation({ timeout = 15000 } = {}) {
  return new Promise((resolve) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return resolve({ ok: false, reason: "unsupported" });
    navigator.geolocation.getCurrentPosition(
      (p) =>
        resolve({
          ok: true,
          lat: p.coords.latitude,
          lng: p.coords.longitude,
          accuracy: Math.round(p.coords.accuracy),
          at: new Date(p.timestamp || Date.now()).toISOString(),
        }),
      (err) => resolve({ ok: false, reason: err.code === 1 ? "denied" : err.code === 3 ? "timeout" : "unavailable" }),
      { enableHighAccuracy: true, timeout, maximumAge: 60000 }
    );
  });
}

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Could not read the photo."));
    };
    img.src = url;
  });
}

/**
 * Shrinks a camera photo to a JPEG data URL (longest side <= maxSide), lowering
 * quality until it is under maxBytes, so it fits the upload limit and the
 * phone's offline storage.
 */
export async function compressImage(file, { maxSide = 1280, maxBytes = 900_000 } = {}) {
  const img = await loadImage(file);
  const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  canvas.getContext("2d").drawImage(img, 0, 0, canvas.width, canvas.height);
  for (const q of [0.75, 0.6, 0.45, 0.3]) {
    const data = canvas.toDataURL("image/jpeg", q);
    if (data.length * 0.75 <= maxBytes) return data;
  }
  throw new Error("The photo is too large even after compressing.");
}
