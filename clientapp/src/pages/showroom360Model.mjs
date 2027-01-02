// Only exact same-origin raster paths already represented by the showroom catalog.
const FRAME_PATH = /^\/images\/360\/[a-z0-9][a-z0-9._-]*\.(?:png|jpe?g|webp|avif)$/i;
const MAIN_PATH = /^\/images\/cars\/[a-z0-9][a-z0-9._-]*\.(?:png|jpe?g|webp|avif)$/i;
const MEDIA_PATH = /^\/api\/v1\/media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RASTER_TYPE = /^image\/(?:png|jpeg|jpg|webp|avif)$/i;
export const MAX_FRAMES = 36;
export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const MAX_SEQUENCE_BYTES = 24 * 1024 * 1024;
export const IMAGE_DEADLINE_MS = 5_000;

const safePath = (path, pattern) => typeof path === 'string' && pattern.test(path) ? path : null;
export const declaredFrameCount = record => Array.isArray(record?.Image360List) ? record.Image360List.length : 0;

export function galleryPlan(record, assets = []) {
  if (!record) return { declared: 0, eligible: 0, frames: [], staticPaths: [] };
  const candidates = Array.isArray(record.Image360List) ? record.Image360List : [];
  const frames = [...new Set(candidates.map(path => safePath(path, FRAME_PATH)).filter(Boolean))];
  // Preserve the existing asset lookup contract, but never follow an external asset URL.
  const uploaded = Array.isArray(assets) ? assets.find(m => m?.entityKey === `CAR-${record?.CarId}`) : null;
  const staticPaths = [...new Set([safePath(uploaded?.url, MEDIA_PATH), safePath(record?.Image, MAIN_PATH)].filter(Boolean))];
  return {
    declared: candidates.length,
    eligible: frames.length,
    frames: frames.slice(0, MAX_FRAMES),
    staticPaths,
  };
}

export function wrapFrame(index, length) {
  return length > 0 ? ((index % length) + length) % length : 0;
}

export function swipeStep(dx, dy) {
  if (Math.abs(dx) < 36 || Math.abs(dx) < Math.abs(dy) * 1.3) return 0;
  return dx < 0 ? 1 : -1;
}
// Only retired, detached display/probe consumers receive a short task grace;
// there is no state or visible reference to a retired URL.
export const retireObjectUrl = (url, pendingConsumer = false) => {
  if (!pendingConsumer) { URL.revokeObjectURL(url); return Promise.resolve(); }
  return new Promise(resolve => setTimeout(() => { URL.revokeObjectURL(url); resolve(); }, 50));
};

function waitForAbort(signal) {
  let cancel;
  const promise = new Promise(resolve => {
    cancel = () => resolve(null);
    if (signal.aborted) cancel();
    else signal.addEventListener('abort', cancel, { once: true });
  });
  return { promise, dispose: () => signal.removeEventListener('abort', cancel) };
}

// A catalog path is not an available photograph: require actual HTTP and image decode.
// Redirect:error and same-origin mode also prevent a same-origin media redirect from leaving the app.
export async function readRaster(path, ownerSignal, budget) {
  const limit = Math.min(MAX_IMAGE_BYTES, budget.remaining);
  if (ownerSignal.aborted || limit <= 0 || ![FRAME_PATH, MAIN_PATH, MEDIA_PATH].some(p => safePath(path, p))) return null;
  // One real per-image budget for the HTTP read, bitmap decode and same-Blob fallback.
  // Owner cancellation and deadline share a signal; a rejected decode never restarts the budget.
  const controller = new AbortController();
  const { signal } = controller;
  const cancel = () => controller.abort();
  ownerSignal.addEventListener('abort', cancel, { once: true });
  const deadline = performance.now() + IMAGE_DEADLINE_MS;
  const timer = setTimeout(cancel, IMAGE_DEADLINE_MS);
  const alive = () => {
    // Fail closed even if a suspended/throttled browser delays delivery of its timer callback.
    if (!signal.aborted && (ownerSignal.aborted || performance.now() >= deadline)) cancel();
    return !signal.aborted;
  };
  let url;
  let pendingProbe = false;
  try {
    const response = await fetch(path, { method: 'GET', credentials: 'same-origin', mode: 'same-origin', redirect: 'error', cache: 'no-store', _vcRefreshRetried: true, signal });
    const type = (response.headers.get('content-type') || '').split(';')[0].trim();
    const size = Number(response.headers.get('content-length') || 0);
    if (!response.ok || !RASTER_TYPE.test(type) || size > limit || !alive()) {
      if (response.body) await response.body.cancel();
      return null;
    }
    // Bound streaming bytes as well as catalog count; never preload an unlimited image body.
    if (!response.body?.getReader) return null;
    const reader = response.body.getReader();
    const parts = [];
    let bytes = 0;
    try {
      while (alive()) {
        const { done, value } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        budget.remaining = Math.max(0, budget.remaining - value.byteLength);
        if (bytes > limit) { await reader.cancel(); return null; }
        parts.push(value);
      }
    } finally {
      reader.releaseLock();
    }
    if (!alive() || !bytes) return null;
    const blob = new Blob(parts, { type });
    let dimensions;
    let useProbe = typeof createImageBitmap !== 'function';
    // Decode straight from the same Blob with its image orientation. Some browsers support
    // raster formats in Image that their bitmap decoder does not, so a live decode rejection
    // may try the existing Image fallback, never an alternative URL or network request.
    if (!useProbe) {
      const abort = waitForAbort(signal);
      try {
        if (!alive()) return null;
        const decoded = createImageBitmap(blob, { imageOrientation: 'from-image' }).then(bitmap => {
          try { return alive() ? [bitmap.width, bitmap.height] : null; }
          finally { bitmap.close(); }
        });
        dimensions = await Promise.race([decoded, abort.promise]);
      } catch {
        if (!alive()) return null;
        useProbe = true;
      } finally { abort.dispose(); }
    }
    if (useProbe) {
      if (!alive()) return null;
      // Older/limited decoder fallback: detach the actual Image consumer before any URL retirement.
      url = URL.createObjectURL(blob);
      const probe = new Image();
      const abort = waitForAbort(signal);
      try {
        if (!alive()) return null;
        const decoded = typeof probe.decode === 'function'
          ? (probe.src = url, probe.decode())
          : new Promise((resolve, reject) => {
              probe.onload = resolve;
              probe.onerror = reject;
              probe.src = url;
            });
        dimensions = await Promise.race([decoded.then(() => [probe.naturalWidth, probe.naturalHeight]), abort.promise]);
      } finally {
        abort.dispose();
        pendingProbe = probe.complete === false;
        probe.onload = null;
        probe.onerror = null;
        probe.removeAttribute('src');
      }
    }
    if (!alive() || !dimensions?.[0] || !dimensions?.[1] || dimensions[0] * dimensions[1] > 20_000_000) return null;
    if (!url) url = URL.createObjectURL(blob);
    const result = { url, bytes };
    url = undefined; // The successful caller owns revocation.
    return result;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    ownerSignal.removeEventListener('abort', cancel);
    if (url) await retireObjectUrl(url, pendingProbe);
  }
}
