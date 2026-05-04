import { StickerSegment } from '../types';

// crypto.randomUUID 要求 secure context（https / localhost / 127.0.0.1）。
// 手机通过 LAN IP（192.168.x.x）连本地 dev server 时不在 secure context 里，
// crypto.randomUUID 会 undefined，segment 创建失败 → "还没有可下载的贴纸"。
// segment id 只是 React key，不需要加密级随机，用 Date + Math.random 兜底即可。
const makeSegmentId = (): string => {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `seg_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
};

export interface Rect {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

interface ScoredRect extends Rect {
  cnt: number;
  density: number;
}

export const loadImage = (file: File): Promise<HTMLImageElement> =>
  new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });

const isBackground = (r: number, g: number, b: number, a: number): boolean => {
  if (a < 20) return true;
  return r > 240 && g > 240 && b > 240;
};

// 单向合并：先按像素数降序挑出 "primary" 贴纸（cnt >= max*0.3），
// 再让小碎片（cnt < primary 阈值）就近吸收到 primary 里。
// 这样避免小碎片链式合并把多个贴纸连成一块。
const mergePrimariesAndFragments = (
  rects: ScoredRect[],
  fragmentAbsorbDistance: number,
  primaryRatioOfMax: number
): Rect[] => {
  if (rects.length === 0) return [];

  const sorted = [...rects].sort((a, b) => b.cnt - a.cnt);
  const maxCnt = sorted[0].cnt;
  const primaryMin = maxCnt * primaryRatioOfMax;

  const used = new Set<number>();
  const primaries: Rect[] = [];

  for (let i = 0; i < sorted.length; i += 1) {
    if (used.has(i) || sorted[i].cnt < primaryMin) continue;
    const p: Rect = { ...sorted[i] };
    used.add(i);

    for (let j = 0; j < sorted.length; j += 1) {
      if (used.has(j)) continue;
      if (sorted[j].cnt >= primaryMin) continue; // 小碎片才被吸收
      const o = sorted[j];
      const xDist = Math.max(0, p.minX - o.maxX, o.minX - p.maxX);
      const yDist = Math.max(0, p.minY - o.maxY, o.minY - p.maxY);
      if (xDist < fragmentAbsorbDistance && yDist < fragmentAbsorbDistance) {
        p.minX = Math.min(p.minX, o.minX);
        p.minY = Math.min(p.minY, o.minY);
        p.maxX = Math.max(p.maxX, o.maxX);
        p.maxY = Math.max(p.maxY, o.maxY);
        used.add(j);
      }
    }

    primaries.push(p);
  }

  return primaries;
};

export const extractStickerFromRect = async (
  source: HTMLImageElement | HTMLCanvasElement,
  rect: Rect,
  defaultName = 'sticker'
): Promise<StickerSegment | null> => {
  const padding = 2;
  const strokeWidth = 6;
  const width = source.width;
  const height = source.height;

  const finalX = Math.max(0, rect.minX - padding);
  const finalY = Math.max(0, rect.minY - padding);
  const finalW = Math.min(width - finalX, rect.maxX - rect.minX + padding * 2);
  const finalH = Math.min(height - finalY, rect.maxY - rect.minY + padding * 2);

  if (finalW <= 0 || finalH <= 0) return null;

  const segCanvas = document.createElement('canvas');
  segCanvas.width = finalW;
  segCanvas.height = finalH;
  const segCtx = segCanvas.getContext('2d');
  if (!segCtx) return null;

  segCtx.drawImage(source, finalX, finalY, finalW, finalH, 0, 0, finalW, finalH);

  const segImageData = segCtx.getImageData(0, 0, finalW, finalH);
  const segPixels = segImageData.data;

  // 从 4 条边启动 flood-fill，只把"能从边缘连通过来的白色"标记为真背景。
  // 这样贴纸内部的白色（脸、衣服、嘴）被非白色像素包围，不会被误抠掉。
  const bgMask = new Uint8Array(finalW * finalH);
  const bgStack: Array<[number, number]> = [];
  const pixelIdx = (x: number, y: number) => (y * finalW + x) * 4;
  const isBgPixel = (x: number, y: number) => {
    const i = pixelIdx(x, y);
    return isBackground(segPixels[i], segPixels[i + 1], segPixels[i + 2], segPixels[i + 3]);
  };
  const enqueueEdge = (x: number, y: number) => {
    if (x < 0 || x >= finalW || y < 0 || y >= finalH) return;
    const mi = y * finalW + x;
    if (bgMask[mi]) return;
    if (!isBgPixel(x, y)) return;
    bgMask[mi] = 1;
    bgStack.push([x, y]);
  };
  for (let x = 0; x < finalW; x += 1) {
    enqueueEdge(x, 0);
    enqueueEdge(x, finalH - 1);
  }
  for (let y = 0; y < finalH; y += 1) {
    enqueueEdge(0, y);
    enqueueEdge(finalW - 1, y);
  }
  while (bgStack.length > 0) {
    const [cx, cy] = bgStack.pop() as [number, number];
    enqueueEdge(cx + 1, cy);
    enqueueEdge(cx - 1, cy);
    enqueueEdge(cx, cy + 1);
    enqueueEdge(cx, cy - 1);
  }

  // 只对"真背景"像素设 alpha=0
  for (let y = 0; y < finalH; y += 1) {
    for (let x = 0; x < finalW; x += 1) {
      if (bgMask[y * finalW + x]) {
        segPixels[pixelIdx(x, y) + 3] = 0;
      }
    }
  }
  segCtx.putImageData(segImageData, 0, 0);

  const silhouetteCanvas = document.createElement('canvas');
  silhouetteCanvas.width = finalW;
  silhouetteCanvas.height = finalH;
  const sCtx = silhouetteCanvas.getContext('2d');
  if (!sCtx) return null;

  sCtx.drawImage(segCanvas, 0, 0);
  sCtx.globalCompositeOperation = 'source-in';
  sCtx.fillStyle = '#FFFFFF';
  sCtx.fillRect(0, 0, finalW, finalH);

  const finalCanvas = document.createElement('canvas');
  finalCanvas.width = finalW + strokeWidth * 2;
  finalCanvas.height = finalH + strokeWidth * 2;
  const fCtx = finalCanvas.getContext('2d');
  if (!fCtx) return null;

  fCtx.imageSmoothingEnabled = true;
  fCtx.imageSmoothingQuality = 'high';

  const steps = 24;
  for (let i = 0; i < steps; i += 1) {
    const angle = (i / steps) * 2 * Math.PI;
    const ox = strokeWidth + Math.cos(angle) * strokeWidth;
    const oy = strokeWidth + Math.sin(angle) * strokeWidth;
    fCtx.drawImage(silhouetteCanvas, ox, oy);
  }

  fCtx.drawImage(silhouetteCanvas, strokeWidth, strokeWidth);
  fCtx.globalCompositeOperation = 'source-over';
  fCtx.drawImage(segCanvas, strokeWidth, strokeWidth);

  // 用 blob URL 而不是 data URL —— base64 字符串塞进 <img src> 会阻塞主线程
  // （12 张 200KB-1MB 的 data URL 解析 + decode 会造成保存面板打开时卡顿）。
  // 字段名保持 dataUrl 不变（消费者只当成"图片可显示的 URL"使用，兼容即可）。
  const blob: Blob | null = await new Promise((resolve) =>
    finalCanvas.toBlob(resolve, 'image/png')
  );
  if (!blob) return null;

  return {
    id: makeSegmentId(),
    dataUrl: URL.createObjectURL(blob),
    originalX: finalX,
    originalY: finalY,
    width: finalCanvas.width,
    height: finalCanvas.height,
    name: defaultName,
    isNaming: false,
  };
};

export const processStickerSheet = async (
  image: HTMLImageElement,
  onProgress: (msg: string) => void
): Promise<StickerSegment[]> => {
  const canvas = document.createElement('canvas');
  canvas.width = image.width;
  canvas.height = image.height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Could not get canvas context');

  ctx.drawImage(image, 0, 0);
  const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { width, height, data } = imageData;
  const visited = new Uint8Array(width * height);
  const rawRects: ScoredRect[] = [];
  const getIdx = (x: number, y: number) => (y * width + x) * 4;

  onProgress('Scanning image for content...');

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const visitIdx = y * width + x;
      if (visited[visitIdx]) continue;

      const idx = getIdx(x, y);
      if (isBackground(data[idx], data[idx + 1], data[idx + 2], data[idx + 3])) continue;

      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let count = 0;

      const stack: Array<[number, number]> = [[x, y]];
      visited[visitIdx] = 1;

      while (stack.length > 0) {
        const [cx, cy] = stack.pop() as [number, number];
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;
        count += 1;

        const neighbors: Array<[number, number]> = [
          [cx + 1, cy],
          [cx - 1, cy],
          [cx, cy + 1],
          [cx, cy - 1],
        ];

        for (const [nx, ny] of neighbors) {
          if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;

          const nVisitIdx = ny * width + nx;
          if (visited[nVisitIdx]) continue;

          const nIdx = getIdx(nx, ny);
          if (isBackground(data[nIdx], data[nIdx + 1], data[nIdx + 2], data[nIdx + 3])) continue;

          visited[nVisitIdx] = 1;
          stack.push([nx, ny]);
        }
      }

      const w = maxX - minX;
      const h = maxY - minY;
      if (count > 50 && w > 5 && h > 5) {
        const density = count / (w * h);
        rawRects.push({ minX, maxX, minY, maxY, cnt: count, density });
      }
    }
  }

  onProgress(`Detected ${rawRects.length} components. Grouping...`);
  // 密度过滤：剔除稀疏 bbox（阴影/抗锯齿把多张贴纸连成链的那种 rect）
  const denseRects = rawRects.filter((r) => r.density > 0.15);
  // 单向合并：12 张主贴纸 + 文字碎片被吸收
  const mergedRects = mergePrimariesAndFragments(denseRects, 30, 0.3);
  onProgress(`Identified ${mergedRects.length} stickers. Extracting...`);

  const segments: StickerSegment[] = [];
  for (let i = 0; i < mergedRects.length; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    const segment = await extractStickerFromRect(canvas, mergedRects[i], `sticker_${i + 1}`);
    if (segment) segments.push(segment);
  }

  return segments;
};
