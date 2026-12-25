// Minimal, self-contained animated GIF (GIF89a) encoder.
// Input: a list of { data: Uint8ClampedArray(RGBA), delayCs } frames, all the
// same width/height. Output: Uint8Array of a valid .gif file.
//
// Palette is built once via median-cut over sampled pixels from all frames,
// then a coarse 16x16x16 RGB lookup table is precomputed so per-pixel
// quantization during encoding is O(1) instead of a brute-force nearest
// search against 256 colors.

function medianCutPalette(samples, maxColors) {
  // samples: Uint8ClampedArray of RGBA, we only read R,G,B
  const pixelCount = samples.length / 4;
  if (pixelCount === 0) {
    return Array.from({ length: maxColors }, () => [0, 0, 0]);
  }

  const allIdx = new Array(pixelCount);
  for (let i = 0; i < pixelCount; i++) allIdx[i] = i;

  function boxStats(idx) {
    let rMin = 255, rMax = 0, gMin = 255, gMax = 0, bMin = 255, bMax = 0;
    for (const i of idx) {
      const o = i * 4;
      const r = samples[o], g = samples[o + 1], b = samples[o + 2];
      if (r < rMin) rMin = r; if (r > rMax) rMax = r;
      if (g < gMin) gMin = g; if (g > gMax) gMax = g;
      if (b < bMin) bMin = b; if (b > bMax) bMax = b;
    }
    return { rMin, rMax, gMin, gMax, bMin, bMax };
  }

  let work = [{ idx: allIdx, stats: boxStats(allIdx) }];

  while (work.length < maxColors) {
    // pick the box with the largest channel range to split
    let bestI = -1, bestRange = -1, bestChannel = "r";
    work.forEach((box, i) => {
      if (box.idx.length < 2) return;
      const { rMin, rMax, gMin, gMax, bMin, bMax } = box.stats;
      const rr = rMax - rMin, gr = gMax - gMin, br = bMax - bMin;
      const m = Math.max(rr, gr, br);
      if (m > bestRange) {
        bestRange = m; bestI = i;
        bestChannel = m === rr ? "r" : m === gr ? "g" : "b";
      }
    });
    if (bestI === -1 || bestRange <= 0) break;

    const box = work[bestI];
    const chOffset = bestChannel === "r" ? 0 : bestChannel === "g" ? 1 : 2;
    box.idx.sort((a, b) => samples[a * 4 + chOffset] - samples[b * 4 + chOffset]);
    const mid = box.idx.length >> 1;
    const idxA = box.idx.slice(0, mid);
    const idxB = box.idx.slice(mid);
    work.splice(bestI, 1, { idx: idxA, stats: boxStats(idxA) }, { idx: idxB, stats: boxStats(idxB) });
  }

  const palette = work.map((box) => {
    let r = 0, g = 0, b = 0;
    for (const i of box.idx) {
      const o = i * 4;
      r += samples[o]; g += samples[o + 1]; b += samples[o + 2];
    }
    const n = box.idx.length || 1;
    return [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
  });

  while (palette.length < maxColors) palette.push([0, 0, 0]);
  return palette;
}

function buildLUT(palette) {
  // 16x16x16 buckets (4 bits per channel), map each bucket center to the
  // nearest palette entry once, up front.
  const LUT = new Uint8Array(16 * 16 * 16);
  for (let r = 0; r < 16; r++) {
    for (let g = 0; g < 16; g++) {
      for (let b = 0; b < 16; b++) {
        const cr = r * 16 + 8, cg = g * 16 + 8, cb = b * 16 + 8;
        let best = 0, bestDist = Infinity;
        for (let p = 0; p < palette.length; p++) {
          const [pr, pg, pb] = palette[p];
          const dr = cr - pr, dg = cg - pg, db = cb - pb;
          const d = dr * dr + dg * dg + db * db;
          if (d < bestDist) { bestDist = d; best = p; }
        }
        LUT[(r << 8) | (g << 4) | b] = best;
      }
    }
  }
  return LUT;
}

function quantizeFrame(rgba, LUT) {
  const n = rgba.length / 4;
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const o = i * 4;
    const r = rgba[o] >> 4, g = rgba[o + 1] >> 4, b = rgba[o + 2] >> 4;
    out[i] = LUT[(r << 8) | (g << 4) | b];
  }
  return out;
}

// --- LZW encoding per GIF spec ---
function lzwEncode(indices, minCodeSize) {
  const clearCode = 1 << minCodeSize;
  const eoiCode = clearCode + 1;
  let codeSize = minCodeSize + 1;
  let dict = new Map();
  let nextCode = eoiCode + 1;

  const bytes = [];
  let bitBuffer = 0, bitCount = 0;

  function emit(code) {
    bitBuffer |= code << bitCount;
    bitCount += codeSize;
    while (bitCount >= 8) {
      bytes.push(bitBuffer & 0xff);
      bitBuffer >>= 8;
      bitCount -= 8;
    }
  }

  function resetDict() {
    dict = new Map();
    for (let i = 0; i < clearCode; i++) dict.set(String.fromCharCode(i), i);
    nextCode = eoiCode + 1;
    codeSize = minCodeSize + 1;
  }

  resetDict();
  emit(clearCode);

  let w = "";
  for (let i = 0; i < indices.length; i++) {
    const k = String.fromCharCode(indices[i]);
    const wk = w + k;
    if (dict.has(wk)) {
      w = wk;
    } else {
      emit(dict.get(w));
      if (nextCode < 4096) {
        dict.set(wk, nextCode++);
        if (nextCode > (1 << codeSize) && codeSize < 12) codeSize++;
      } else {
        emit(clearCode);
        resetDict();
      }
      w = k;
    }
  }
  if (w !== "") emit(dict.get(w));
  emit(eoiCode);
  if (bitCount > 0) bytes.push(bitBuffer & 0xff);

  return bytes;
}

function packSubBlocks(bytes) {
  const numFull = Math.floor(bytes.length / 255);
  const rem = bytes.length % 255;
  const totalLen = bytes.length + numFull + (rem > 0 ? 1 : 0) + 1;
  const out = new Uint8Array(totalLen);
  let dst = 0;
  for (let i = 0; i < bytes.length; i += 255) {
    const len = Math.min(255, bytes.length - i);
    out[dst++] = len;
    for (let j = 0; j < len; j++) {
      out[dst++] = bytes[i + j];
    }
  }
  out[dst] = 0;
  return out;
}

function writeUint16LE(arr, v) {
  arr.push(v & 0xff, (v >> 8) & 0xff);
}

export function encodeGif({ width, height, frames, maxColors = 256, loop = true }) {
  if (!frames || frames.length === 0) {
    throw new Error("Cannot encode GIF with no frames.");
  }
  if (!width || !height || width > 65535 || height > 65535) {
    throw new Error(`Invalid GIF dimensions: ${width}x${height}`);
  }

  // Sample pixels across frames for palette building (cap sample size for speed).
  const sampleFrames = frames.filter((_, i) => i % Math.max(1, Math.floor(frames.length / 6)) === 0);
  let sampleCount = 0;
  for (const f of sampleFrames) sampleCount += f.data.length / 4;
  const stride = Math.max(1, Math.floor(sampleCount / 20000));

  const sampled = [];
  for (const f of sampleFrames) {
    for (let i = 0; i < f.data.length; i += 4 * stride) {
      sampled.push(f.data[i], f.data[i + 1], f.data[i + 2], 255);
    }
  }
  const palette = medianCutPalette(new Uint8ClampedArray(sampled), maxColors);
  const LUT = buildLUT(palette);

  const bits = Math.max(2, Math.ceil(Math.log2(palette.length)));
  const tableSize = 1 << bits;

  const chunks = [];
  let totalBytes = 0;
  function pushChunk(arr) {
    const u8 = arr instanceof Uint8Array ? arr : Uint8Array.from(arr);
    chunks.push(u8);
    totalBytes += u8.length;
  }

  const header = [];
  // Header
  header.push(0x47, 0x49, 0x46, 0x38, 0x39, 0x61); // GIF89a
  writeUint16LE(header, width);
  writeUint16LE(header, height);
  header.push(0xf0 | (bits - 1)); // global color table flag + size
  header.push(0); // background color index
  header.push(0); // pixel aspect ratio

  for (let i = 0; i < tableSize; i++) {
    const c = palette[i] || [0, 0, 0];
    header.push(c[0], c[1], c[2]);
  }

  if (loop) {
    header.push(0x21, 0xff, 0x0b);
    header.push(...Array.from("NETSCAPE2.0", (c) => c.charCodeAt(0)));
    header.push(3, 1, 0, 0, 0);
  }
  pushChunk(header);

  const minCodeSize = Math.max(2, bits);

  for (const frame of frames) {
    const indices = quantizeFrame(frame.data, LUT);

    const frameHeader = [];
    // Graphic Control Extension
    frameHeader.push(0x21, 0xf9, 4);
    frameHeader.push(0x04); // disposal method 1: do not dispose (opaque full frames)
    writeUint16LE(frameHeader, Math.max(2, frame.delayCs || 4));
    frameHeader.push(0); // transparent color index (unused)
    frameHeader.push(0);

    // Image Descriptor
    frameHeader.push(0x2c);
    writeUint16LE(frameHeader, 0);
    writeUint16LE(frameHeader, 0);
    writeUint16LE(frameHeader, width);
    writeUint16LE(frameHeader, height);
    frameHeader.push(0); // no local color table
    frameHeader.push(minCodeSize);
    pushChunk(frameHeader);

    const lzwBytes = lzwEncode(indices, minCodeSize);
    pushChunk(packSubBlocks(lzwBytes));
  }

  pushChunk([0x3b]); // trailer

  const result = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}
