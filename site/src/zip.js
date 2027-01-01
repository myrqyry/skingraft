// Pure ES module ZIP (STORE + optional native DEFLATE write; STORE/DEFLATE read)
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

export function crc32(bytes) {
  let c = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) c = CRC_TABLE[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function assembleZip(preparedEntries) {
  const enc = new TextEncoder();
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { name, rawSize, payload, crc, method } of preparedEntries) {
    const nameBytes = enc.encode(name);
    const compSize = payload.length;

    const lfh = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(lfh.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8 flag
    lv.setUint16(8, method, true); // 0 = STORE, 8 = DEFLATE
    lv.setUint16(10, 0, true);
    lv.setUint16(12, 0x5421, true);
    lv.setUint32(14, crc, true);
    lv.setUint32(18, compSize, true);
    lv.setUint32(22, rawSize, true);
    lv.setUint16(26, nameBytes.length, true);
    lv.setUint16(28, 0, true);
    lfh.set(nameBytes, 30);

    const cdh = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(cdh.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, method, true);
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0x5421, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, compSize, true);
    cv.setUint32(24, rawSize, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    cdh.set(nameBytes, 46);

    localParts.push(lfh, payload);
    centralParts.push(cdh);
    offset += lfh.length + compSize;
  }

  const cdLen = centralParts.reduce((a, b) => a + b.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, preparedEntries.length, true);
  ev.setUint16(10, preparedEntries.length, true);
  ev.setUint32(12, cdLen, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  return new Blob([...localParts, ...centralParts, eocd], { type: "application/octet-stream" });
}

export function buildZip(entries) {
  const prepared = entries.map(({ name, data }) => ({
    name,
    rawSize: data.length,
    payload: data,
    crc: crc32(data),
    method: 0,
  }));
  return assembleZip(prepared);
}

async function deflateRaw(bytes) {
  const cs = new CompressionStream("deflate-raw");
  const stream = new Blob([bytes]).stream().pipeThrough(cs);
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

const STORED_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".ogg", ".mp3"]);

// Bounded-concurrency map that preserves input order in the results array.
export async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const i = next++;
      results[i] = await fn(items[i], i);
    }
  }
  const count = Math.max(1, Math.min(limit, items.length));
  await Promise.all(Array.from({ length: count }, () => worker()));
  return results;
}

export async function buildZipCompressed(entries) {
  const canDeflate = typeof CompressionStream !== "undefined";
  const prepared = await mapLimit(entries, 8, async ({ name, data }) => {
    const crc = crc32(data);
    let payload = data;
    let method = 0;
    const dot = name.lastIndexOf(".");
    const alreadyCompressed = dot >= 0 && STORED_EXTENSIONS.has(name.slice(dot).toLowerCase());
    if (canDeflate && data.length > 0 && !alreadyCompressed) {
      try {
        const deflated = await deflateRaw(data);
        if (deflated.length < data.length) {
          payload = deflated;
          method = 8;
        }
      } catch {
        // Fallback to STORE for this entry if CompressionStream fails
      }
    }
    return { name, rawSize: data.length, payload, crc, method };
  });
  return assembleZip(prepared);
}

export async function readZip(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  const view = new DataView(arrayBuffer);
  const dec = new TextDecoder();

  let eocdPos = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { eocdPos = i; break; }
  }
  if (eocdPos < 0) throw new Error("Invalid .osk/.zip archive: missing EOCD");

  const total = view.getUint16(eocdPos + 10, true);
  let ptr = view.getUint32(eocdPos + 16, true);
  const entries = [];

  for (let i = 0; i < total; i++) {
    if (view.getUint32(ptr, true) !== 0x02014b50) break;
    const method = view.getUint16(ptr + 10, true);
    const compSize = view.getUint32(ptr + 20, true);
    const nameLen = view.getUint16(ptr + 28, true);
    const extraLen = view.getUint16(ptr + 30, true);
    const commentLen = view.getUint16(ptr + 32, true);
    const lfhOffset = view.getUint32(ptr + 42, true);
    const name = dec.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen));
    ptr += 46 + nameLen + extraLen + commentLen;

    if (name.endsWith("/")) continue;
    const lNameLen = view.getUint16(lfhOffset + 26, true);
    const lExtraLen = view.getUint16(lfhOffset + 28, true);
    const dataStart = lfhOffset + 30 + lNameLen + lExtraLen;
    entries.push({ name, method, slice: bytes.subarray(dataStart, dataStart + compSize) });
  }

  const decoded = await mapLimit(entries, 8, async ({ name, method, slice }) => {
    if (method === 0) return [name, new Uint8Array(slice)];
    if (method === 8 && typeof DecompressionStream !== "undefined") {
      const ds = new DecompressionStream("deflate-raw");
      const stream = new Blob([slice]).stream().pipeThrough(ds);
      const buf = await new Response(stream).arrayBuffer();
      return [name, new Uint8Array(buf)];
    }
    return null;
  });
  const out = new Map();
  for (const entry of decoded) {
    if (entry) out.set(entry[0], entry[1]);
  }
  return out;
}
