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
  let boxes = [buildBox(samples, 0, samples.length / 4)];

  function buildBox(px, start, count) {
    let rMin = 255, rMax = 0, gMin = 255, gMax = 0, bMin = 255, bMax = 0;
    const indices = [];
    for (let i = start; i < start + count; i++) {
      indices.push(i);
    }
    return { pixels: px, indices, rMin, rMax, gMin, gMax, bMin, bMax };
  }

  // Rebuild using an index array over all pixels so we can split boxes.
  const allIdx = [];
  for (let i = 0; i < samples.length / 4; i++) allIdx.push(i);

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
  const out = [];
  for (let i = 0; i < bytes.length; i += 255) {
    const chunk = bytes.slice(i, i + 255);
    out.push(chunk.length, ...chunk);
  }
  out.push(0);
  return out;
}

function writeUint16LE(arr, v) {
  arr.push(v & 0xff, (v >> 8) & 0xff);
}

export function encodeGif({ width, height, frames, maxColors = 256, loop = true }) {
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

  const out = [];
  // Header
  out.push(0x47, 0x49, 0x46, 0x38, 0x39, 0x61); // GIF89a
  writeUint16LE(out, width);
  writeUint16LE(out, height);
  out.push(0xf0 | (bits - 1)); // global color table flag + size
  out.push(0); // background color index
  out.push(0); // pixel aspect ratio

  for (let i = 0; i < tableSize; i++) {
    const c = palette[i] || [0, 0, 0];
    out.push(c[0], c[1], c[2]);
  }

  if (loop) {
    out.push(0x21, 0xff, 0x0b);
    out.push(...Array.from("NETSCAPE2.0", (c) => c.charCodeAt(0)));
    out.push(3, 1, 0, 0, 0);
  }

  for (const frame of frames) {
    const indices = quantizeFrame(frame.data, LUT);

    // Graphic Control Extension
    out.push(0x21, 0xf9, 4);
    out.push(0x04); // disposal: restore to background not needed; use "do not dispose"->1? use 4? keep simple: 0x00
    writeUint16LE(out, Math.max(2, frame.delayCs || 4));
    out.push(0); // transparent color index (unused)
    out.push(0);

    // Image Descriptor
    out.push(0x2c);
    writeUint16LE(out, 0);
    writeUint16LE(out, 0);
    writeUint16LE(out, width);
    writeUint16LE(out, height);
    out.push(0); // no local color table

    const minCodeSize = Math.max(2, bits);
    out.push(minCodeSize);
    const lzwBytes = lzwEncode(indices, minCodeSize);
    out.push(...packSubBlocks(lzwBytes));
  }

  out.push(0x3b); // trailer
  return new Uint8Array(out);
}
