import React, { useEffect, useRef, useState } from 'react';
import { ProcessingStatus, StickerSegment } from '../types';
import { Rect } from '../services/imageProcessor';

interface ResultViewProps {
  onBack: () => void;
  processingStatus: ProcessingStatus;
  segments: StickerSegment[];
  sourceImageUrl: string | null;
  errorMessage: string | null;
  onDownloadAll: () => Promise<void>;
  isDownloadingAll: boolean;
  onManualCrop: (rect: Rect) => void;
}

interface StickerPose {
  x: number;
  y: number;
  rotate: number;
}

const X_MIN = 12;
const X_MAX = 88;
const Y_MIN = 10;
const Y_MAX = 82;
const MIN_SPACING = 14;

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

const hashString = (value: string) => {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
};

const seededRandom = (seed: number) => {
  const v = Math.sin(seed) * 10000;
  return v - Math.floor(v);
};

const buildBasePose = (index: number, total: number, seed: number): StickerPose => {
  const goldenAngle = 2.3999632297;
  const spread = Math.sqrt((index + 0.5) / Math.max(total, 1));
  const angle = index * goldenAngle + (seededRandom(seed + 17) - 0.5) * 0.8;
  const x = 50 + Math.cos(angle) * spread * 36 + (seededRandom(seed + 29) - 0.5) * 5;
  const y = 45 + Math.sin(angle) * spread * 32 + (seededRandom(seed + 43) - 0.5) * 6;
  const rotate = (seededRandom(seed + 61) - 0.5) * 16;
  return { x: clamp(x, X_MIN, X_MAX), y: clamp(y, Y_MIN, Y_MAX), rotate };
};

const resolveOverlap = (pose: StickerPose, occupied: StickerPose[], seed: number): StickerPose => {
  const next = { ...pose };
  for (let i = 0; i < 28; i += 1) {
    let moved = false;
    for (const item of occupied) {
      const dx = next.x - item.x;
      const dy = (next.y - item.y) * 1.15;
      const dist = Math.sqrt(dx * dx + dy * dy) || 0.0001;
      if (dist < MIN_SPACING) {
        const push = (MIN_SPACING - dist) * 0.7;
        next.x += (dx / dist) * push;
        next.y += ((dy / dist) * push) / 1.15;
        next.x = clamp(next.x, X_MIN, X_MAX);
        next.y = clamp(next.y, Y_MIN, Y_MAX);
        moved = true;
      }
    }
    if (!moved) break;
    if (i === 27) {
      next.x = clamp(next.x + (seededRandom(seed + 97) - 0.5) * 4, X_MIN, X_MAX);
      next.y = clamp(next.y + (seededRandom(seed + 113) - 0.5) * 4, Y_MIN, Y_MAX);
    }
  }
  return next;
};

const buildScatteredLayout = (
  ids: string[],
  occupied: StickerPose[],
  startIndex: number,
  total: number
): Record<string, StickerPose> => {
  const next: Record<string, StickerPose> = {};
  const used = [...occupied];
  ids.forEach((id, offset) => {
    const seed = hashString(`${id}_${startIndex}_${total}_${offset}`);
    const candidate = buildBasePose(startIndex + offset, total, seed);
    const pose = resolveOverlap(candidate, used, seed);
    next[id] = pose;
    used.push(pose);
  });
  return next;
};

const getPointer = (e: MouseEvent | TouchEvent | React.MouseEvent | React.TouchEvent) => {
  if ('touches' in e) {
    const t = e.touches[0] || e.changedTouches[0];
    return { x: t.clientX, y: t.clientY };
  }
  return { x: e.clientX, y: e.clientY };
};

// K 语言贴纸背景色池（用于未设 dataUrl 的 placeholder 态；实际贴纸渲染用 segment.dataUrl）
const STICKER_BG_POOL = [
  'linear-gradient(160deg,#ffc7d9,#fb7185)',
  'linear-gradient(160deg,#ddd6fe,#a855f7)',
  'linear-gradient(160deg,#bae6fd,#22d3ee)',
  'linear-gradient(160deg,#fed7aa,#f59e0b)',
  'linear-gradient(160deg,#bbf7d0,#059669)',
  'linear-gradient(160deg,#fff78a,#f59e0b)',
];

const FLOAT_CLASSES = ['float-a', 'float-b', 'float-c'];
const GENERATING_LOADING_VIDEO_SRC = '/loading-v2/loading.mp4';

export const ResultView: React.FC<ResultViewProps> = ({
  onBack,
  processingStatus,
  segments,
  sourceImageUrl,
  errorMessage,
  onDownloadAll,
  isDownloadingAll,
  onManualCrop,
}) => {
  const canvasRef = useRef<HTMLDivElement>(null);
  const dragOffsetRef = useRef({ dx: 0, dy: 0 });
  const loadingVideoRef = useRef<HTMLVideoElement>(null);

  const [poses, setPoses] = useState<Record<string, StickerPose>>({});
  const [selectedStickerId, setSelectedStickerId] = useState<string | null>(null);
  const [draggingStickerId, setDraggingStickerId] = useState<string | null>(null);
  const [hasLoadingVideoError, setHasLoadingVideoError] = useState(false);

  const isProcessing = ['generating', 'analyzing_layout', 'segmenting', 'ai_naming'].includes(
    processingStatus.stage
  );
  const progressValue = Math.round(clamp(processingStatus.progress, 0, 100));

  // 散开布局
  useEffect(() => {
    setPoses((prev) => {
      const kept: Record<string, StickerPose> = {};
      segments.forEach((s) => {
        if (prev[s.id]) kept[s.id] = prev[s.id];
      });
      const newIds = segments.filter((s) => !prev[s.id]).map((s) => s.id);
      if (newIds.length === 0) return kept;
      const occupied = Object.values(kept);
      const placed = buildScatteredLayout(newIds, occupied, occupied.length, segments.length);
      return { ...kept, ...placed };
    });
    setSelectedStickerId((prev) => (prev && segments.some((s) => s.id === prev) ? prev : null));
  }, [segments]);

  const startDrag = (segmentId: string, event: React.MouseEvent | React.TouchEvent) => {
    if (!canvasRef.current || !poses[segmentId]) return;
    event.preventDefault();
    const pointer = getPointer(event);
    const rect = canvasRef.current.getBoundingClientRect();
    const pose = poses[segmentId];
    const sx = (pose.x / 100) * rect.width;
    const sy = (pose.y / 100) * rect.height;
    dragOffsetRef.current = { dx: pointer.x - rect.left - sx, dy: pointer.y - rect.top - sy };
    setDraggingStickerId(segmentId);
    setSelectedStickerId(segmentId);
  };

  useEffect(() => {
    if (!draggingStickerId) return;
    const move = (event: MouseEvent | TouchEvent) => {
      if (!canvasRef.current) return;
      if (event.cancelable) event.preventDefault();
      const pointer = getPointer(event);
      const rect = canvasRef.current.getBoundingClientRect();
      const x = ((pointer.x - rect.left - dragOffsetRef.current.dx) / rect.width) * 100;
      const y = ((pointer.y - rect.top - dragOffsetRef.current.dy) / rect.height) * 100;
      setPoses((prev) => ({
        ...prev,
        [draggingStickerId]: {
          ...prev[draggingStickerId],
          x: clamp(x, X_MIN, X_MAX),
          y: clamp(y, Y_MIN, Y_MAX),
        },
      }));
    };
    const stop = () => setDraggingStickerId(null);
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', stop);
    window.addEventListener('touchmove', move, { passive: false });
    window.addEventListener('touchend', stop);
    return () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', stop);
      window.removeEventListener('touchmove', move);
      window.removeEventListener('touchend', stop);
    };
  }, [draggingStickerId]);

  useEffect(() => {
    if (!draggingStickerId) return;
    const html = document.documentElement;
    const body = document.body;
    const ph = html.style.overflow;
    const pb = body.style.overflow;
    const pt = body.style.touchAction;
    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    body.style.touchAction = 'none';
    return () => {
      html.style.overflow = ph;
      body.style.overflow = pb;
      body.style.touchAction = pt;
    };
  }, [draggingStickerId]);

  useEffect(() => {
    if (processingStatus.stage !== 'generating') return;
    setHasLoadingVideoError(false);
  }, [processingStatus.stage]);

  useEffect(() => {
    if (processingStatus.stage !== 'generating' || hasLoadingVideoError) return;
    const video = loadingVideoRef.current;
    if (!video) return;

    const playPromise = video.play();
    if (playPromise) {
      playPromise.catch(() => {
        setHasLoadingVideoError(true);
      });
    }
  }, [processingStatus.stage, hasLoadingVideoError]);

  // 手机：Web Share API 直接弹系统分享表，"存储图像"选项进相册（iOS 15+ / Chrome Android 支持）
  // 桌面 / 旧浏览器：降级到经典 <a download>，下载到本地文件夹
  const handleDownloadOne = async (segment: StickerSegment) => {
    const filename = `${segment.name || 'sticker'}.png`;
    try {
      const response = await fetch(segment.dataUrl);
      const blob = await response.blob();
      const file = new File([blob], filename, { type: 'image/png' });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file] });
        return;
      }
    } catch (err) {
      // 用户取消分享 → AbortError；其它错误走 fallback
      if ((err as Error).name === 'AbortError') return;
    }
    const link = document.createElement('a');
    link.href = segment.dataUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const userAgent = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  const isWeChat = /MicroMessenger/i.test(userAgent);
  const isIOS = /iP(hone|ad|od)/i.test(userAgent);
  const forceGuided =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('guided') === '1';
  const useGuidedSave = isWeChat || isIOS || forceGuided;

  const handleDownloadAllClick = async () => {
    if (isProcessing) return;
    await onDownloadAll();
  };

  const stepState = (stage: ProcessingStatus['stage']) => {
    const order: ProcessingStatus['stage'][] = ['generating', 'segmenting', 'complete'];
    const currentIdx = order.indexOf(stage);
    return {
      upload: currentIdx >= 0 ? 'done' : 'pending',
      paint: stage === 'generating' ? 'active' : currentIdx >= 1 ? 'done' : 'pending',
      cut:
        stage === 'segmenting' || stage === 'analyzing_layout'
          ? 'active'
          : stage === 'complete'
          ? 'done'
          : 'pending',
    };
  };

  // ========== LOADING 态 ==========
  if (isProcessing) {
    const steps = stepState(processingStatus.stage);
    const statusText =
      processingStatus.stage === 'generating'
        ? '正在补充文字与细节'
        : processingStatus.stage === 'segmenting'
        ? '正在切分贴纸'
        : processingStatus.message || '处理中';

    return (
      <div className="grid-paper relative flex min-h-[100dvh] flex-col overflow-hidden">
        {/* Header */}
        <header
          className="relative z-20 flex flex-shrink-0 items-center gap-3 px-5 pb-3 pt-5"
          style={{ paddingTop: 'max(1.25rem, env(safe-area-inset-top))' }}
        >
          <button onClick={onBack} aria-label="返回" className="sticker rot-n2 press">
            <div className="sticker-inner rounded-full">
              <div className="grid h-9 w-9 place-items-center rounded-full bg-white text-lg">←</div>
            </div>
          </button>
          <div className="sticker rot-1">
            <div className="sticker-inner rounded-full px-4 py-1.5">
              <div className="font-display text-[15px] font-extrabold leading-tight text-[#3F2F2A]">
                正在画你的贴纸
              </div>
            </div>
          </div>
        </header>

        {/* Main loading canvas */}
        <main className="relative flex flex-1 flex-col items-center justify-center px-6">
          {/* 大贴纸 */}
          <div className="sticker wobble relative">
            <div className="sticker-inner" style={{ borderRadius: 34 }}>
              <div
                className="relative grid h-[220px] w-[220px] place-items-center overflow-hidden rounded-[28px]"
                style={{ background: '#fffae7' }}
              >
                <div className="relative flex h-full w-full flex-col items-center justify-center gap-2 p-3">
                  {hasLoadingVideoError ? (
                    <div className="relative flex flex-col items-center gap-2">
                      <div className="bob text-6xl">🎨</div>
                      <div className="font-hand text-[18px] leading-none text-white">绘制中...</div>
                    </div>
                  ) : (
                    <div className="relative h-full w-full">
                      <div className="absolute inset-0 overflow-hidden rounded-[24px] border border-white/35 bg-white/14 shadow-[0_24px_54px_-36px_rgba(63,47,42,0.6)] backdrop-blur-[2px]">
                        <video
                          ref={loadingVideoRef}
                          src={GENERATING_LOADING_VIDEO_SRC}
                          autoPlay
                          muted
                          loop
                          playsInline
                          preload="auto"
                          aria-label="生成中的等待动画"
                          className="block h-full w-full object-cover"
                          onError={() => setHasLoadingVideoError(true)}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
            <span
              className="tape"
              style={{ top: '-6px', left: '50%', transform: 'translateX(-50%) rotate(-2deg)' }}
            />
          </div>

          {/* Status pill */}
          <div className="sticker rot-1 mt-7">
            <div className="sticker-inner rounded-full px-5 py-2">
              <div className="flex items-center gap-2">
                <span className="pulse h-2 w-2 rounded-full" style={{ background: '#ff7a59' }} />
                <span className="font-display text-[14px] font-extrabold text-[#3F2F2A]">
                  {statusText}
                </span>
              </div>
            </div>
          </div>

          {/* Progress */}
          <div className="sticker rot-n1 mt-5 w-[280px]">
            <div className="sticker-inner">
              <div
                className="rounded-[18px] border-2 border-dashed px-4 py-3"
                style={{ background: '#fffae7', borderColor: '#e9c767' }}
              >
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-display text-[18px] font-extrabold leading-none text-[#3F2F2A]">
                    {progressValue}%
                  </span>
                  <span className="font-hand text-[13px] text-[#8a7050]">
                    约 30 秒
                  </span>
                </div>
                <div
                  className="h-3 overflow-hidden rounded-full border bg-white"
                  style={{ borderColor: 'rgba(233,199,103,0.5)' }}
                >
                  <div
                    className="progress-fill h-full rounded-full transition-all duration-500"
                    style={{ width: `${progressValue}%` }}
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Steps trail — 视觉降级：无 sticker 壳、小字、淡色，只做地标 */}
          <div className="mt-5 flex items-center justify-center gap-2 font-hand text-[11px]">
            <StepMark label="上传" state={steps.upload as 'done' | 'active' | 'pending'} />
            <span style={{ color: '#d4bf9b' }}>·</span>
            <StepMark
              label={steps.paint === 'done' ? '作画' : '作画中'}
              state={steps.paint as 'done' | 'active' | 'pending'}
            />
            <span style={{ color: '#d4bf9b' }}>·</span>
            <StepMark
              label="切图"
              state={steps.cut as 'done' | 'active' | 'pending'}
            />
          </div>
        </main>

      </div>
    );
  }

  // ========== 错误/空态 ==========
  if (segments.length === 0) {
    return (
      <div className="grid-paper relative flex min-h-[100dvh] flex-col items-center justify-center overflow-hidden px-6">
        <div className="sticker rot-n1">
          <div className="sticker-inner">
            <div
              className="rounded-[22px] border-2 border-dashed px-6 py-6 text-center"
              style={{ background: '#fffae7', borderColor: '#e9c767', maxWidth: 300 }}
            >
              <div className="mb-2 text-4xl">🙊</div>
              <div className="font-display text-[18px] font-extrabold text-[#3F2F2A]">
                还没有可下载的贴纸
              </div>
              <div className="font-hand mt-2 text-[14px] leading-5 text-[#8a7050]">
                {errorMessage || '返回首页上传角色图后，AI 会帮你生成 12 张贴纸'}
              </div>
              <button
                onClick={onBack}
                className="font-display mt-4 rounded-full px-5 py-2 text-[14px] font-extrabold text-white"
                style={{
                  background: 'linear-gradient(90deg,#ff7a59,#ff9d52)',
                  boxShadow: 'inset 0 -3px 0 rgba(0,0,0,0.15)',
                }}
              >
                返回继续生成
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ========== DONE 态 ==========
  return (
    <div className="grid-paper relative flex h-[100dvh] flex-col overflow-hidden">
      {/* Header */}
      <header
        className="relative z-30 flex flex-shrink-0 items-center justify-between px-5 pb-3 pt-5"
        style={{ paddingTop: 'max(1.25rem, env(safe-area-inset-top))' }}
      >
        <div className="flex items-center gap-2.5">
          <button onClick={onBack} aria-label="返回" className="sticker rot-n2 press">
            <div className="sticker-inner rounded-full">
              <div className="grid h-9 w-9 place-items-center rounded-full bg-white text-lg">←</div>
            </div>
          </button>
          <div className="sticker rot-1">
            <div className="sticker-inner px-3 py-1">
              <div className="font-display text-[15px] font-extrabold leading-tight text-[#3F2F2A]">
                新鲜出炉 · {segments.length} 张
              </div>
            </div>
          </div>
        </div>
        <button onClick={onBack} className="sticker rot-2 press">
          <div
            className="sticker-inner rounded-full px-2.5 py-1"
            style={{ background: '#fff3d9' }}
          >
            <span className="font-hand text-[13px]" style={{ color: '#c0841d' }}>
              ↻ 再来一套
            </span>
          </div>
        </button>
      </header>

      {/* Canvas with scattered stickers */}
      <main
        ref={canvasRef}
        className="relative flex-1 overflow-hidden"
        onClick={(e) => {
          if (e.target === canvasRef.current) setSelectedStickerId(null);
        }}
      >
        {segments.map((segment, index) => {
          const pose = poses[segment.id];
          if (!pose) return null;
          const isSelected = selectedStickerId === segment.id;
          const isDragging = draggingStickerId === segment.id;
          const floatClass = FLOAT_CLASSES[index % FLOAT_CLASSES.length];
          const bg = STICKER_BG_POOL[index % STICKER_BG_POOL.length];

          return (
            <div
              key={segment.id}
              className={`absolute touch-none ${isSelected ? 'z-30' : 'z-10'}`}
              style={{
                left: `${pose.x}%`,
                top: `${pose.y}%`,
                transform: 'translate(-50%, -50%)',
                width: 98,
              }}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedStickerId(segment.id);
              }}
              onMouseDown={(e) => startDrag(segment.id, e)}
              onTouchStart={(e) => startDrag(segment.id, e)}
            >
              <div
                className={`relative ${isSelected ? 'sticker-selected' : `sticker ${floatClass}`}`}
                style={{
                  transform: isSelected
                    ? `rotate(${pose.rotate}deg) scale(${isDragging ? 1.12 : 1.08})`
                    : `rotate(${pose.rotate}deg) ${isDragging ? 'scale(1.08)' : ''}`,
                }}
              >
                <div className="sticker-inner">
                  <div
                    className="grid aspect-square place-items-center overflow-hidden rounded-[18px]"
                    style={{ background: bg }}
                  >
                    <img
                      src={segment.dataUrl}
                      alt={segment.name}
                      className="pointer-events-none h-full w-full object-contain p-1"
                    />
                  </div>
                </div>
                {isSelected && (
                  <div
                    className="absolute -right-2 -top-2 grid h-7 w-7 place-items-center rounded-full text-sm font-black text-white"
                    style={{ background: '#ff4b8c', boxShadow: '0 2px 4px rgba(0,0,0,0.2)' }}
                  >
                    ★
                  </div>
                )}
              </div>

              {/* Bubble: 下载这张 */}
              {isSelected && !isDragging && (
                <div
                  className="absolute left-1/2 top-full mt-3 -translate-x-1/2"
                  onMouseDown={(e) => e.stopPropagation()}
                  onTouchStart={(e) => e.stopPropagation()}
                >
                  <div className="relative whitespace-nowrap">
                    <button
                      onClick={(e) => {
                        e.stopPropagation();
                        handleDownloadOne(segment);
                      }}
                      className="font-hand flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[14px] text-[#3F2F2A]"
                      style={{ boxShadow: '0 8px 20px -8px rgba(0,0,0,0.25)' }}
                    >
                      <span>⇣ {useGuidedSave ? '保存到相册' : '下载这张'}</span>
                    </button>
                    <span className="tape" style={{ top: '-6px', left: 18 }} />
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </main>

      {/* Bottom CTA — 仅桌面显示 ZIP 打包下载；移动端用 canvas 单张保存（Web Share API） */}
      {!useGuidedSave && (
        <div
          className="relative z-30 flex-shrink-0 p-5 pt-3"
          style={{
            paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))',
            background: 'linear-gradient(to top, #fffdf5, rgba(255,253,245,0.9), transparent)',
          }}
        >
          <div className="mb-3 flex items-center justify-center px-1">
            <div className="font-hand text-[14px] text-[#8a7050]">· 一键打包所有贴纸 ·</div>
          </div>
          <div className="sticker rot-n1 press">
            <div className="sticker-inner">
              <button
                onClick={handleDownloadAllClick}
                disabled={isDownloadingAll}
                className="font-display relative flex h-[60px] w-full items-center justify-center gap-2 overflow-hidden rounded-[22px] text-[20px] font-extrabold text-white disabled:opacity-60"
                style={{
                  background: 'linear-gradient(90deg,#ff7a59,#ff9d52)',
                  boxShadow: 'inset 0 -5px 0 rgba(0,0,0,0.15)',
                }}
              >
                {isDownloadingAll ? (
                  <>
                    <div className="h-5 w-5 animate-spin rounded-full border-[3px] border-white/30 border-t-white" />
                    打包中...
                  </>
                ) : (
                  <>
                    <span className="text-2xl">⇣</span>
                    {`下载 ${segments.length} 张 · ZIP`}
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// ========== 辅助组件 ==========

const StepMark: React.FC<{
  label: string;
  state: 'done' | 'active' | 'pending';
}> = ({ label, state }) => {
  // 三态：已完成（勾）、进行中（实心点，橙）、未开始（空心点，淡）
  const color =
    state === 'active' ? '#c0841d' : state === 'done' ? '#8a7050' : '#c9b48e';
  const glyph = state === 'done' ? '✓' : state === 'active' ? '●' : '○';
  return (
    <span className="inline-flex items-center gap-1" style={{ color }}>
      <span style={{ fontSize: 10 }}>{glyph}</span>
      <span>{label}</span>
    </span>
  );
};

