import React, { useEffect, useMemo, useState } from 'react';
import { HomeView } from './views/HomeView';
import { ResultView } from './views/ResultView';
import { ExploreView } from './views/ExploreView';
import JSZip from 'jszip';
import { AppView, ProcessingStatus, StickerSegment } from './types';
import { STYLES } from './constants';
import { generateStickerSheet } from './services/geminiService';
import { Rect, extractStickerFromRect, loadImage, processStickerSheet } from './services/imageProcessor';

const INITIAL_STATUS: ProcessingStatus = {
  stage: 'idle',
  progress: 0,
  message: '',
};

const MOCK_STICKER_COUNT = 12;

const getMockStickerCandidates = (index: number) => {
  const padded = String(index).padStart(2, '0');
  return [
    `/mock-stickers/sticker-${padded}.png`,
    `/mock-stickers/sticker-${padded}.jpg`,
    `/mock-stickers/sticker-${padded}.jpeg`,
    `/mock-stickers/sticker-${padded}.webp`,
    `/mock-stickers/sticker-${index}.png`,
    `/mock-stickers/sticker-${index}.jpg`,
    `/mock-stickers/sticker-${index}.jpeg`,
    `/mock-stickers/sticker-${index}.webp`,
    `/mock-stickers/mock-${padded}.png`,
    `/mock-stickers/mock-${index}.png`,
  ];
};

const probeImageUrl = async (url: string) => {
  try {
    const response = await fetch(url, { cache: 'no-store' });
    if (!response.ok) return false;
    const contentType = response.headers.get('content-type') || '';
    return contentType.startsWith('image/');
  } catch {
    return false;
  }
};

const makePlaceholderSticker = (index: number) => {
  const label = `Mock ${index}`;
  const colors = [
    ['#ffd8e5', '#ff98b7'],
    ['#d7f0ff', '#9dd3ff'],
    ['#e7dcff', '#c2a7ff'],
    ['#d9f8e6', '#97e3bd'],
  ];
  const [start, end] = colors[(index - 1) % colors.length];
  const svg = `
<svg xmlns="http://www.w3.org/2000/svg" width="320" height="320" viewBox="0 0 320 320">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="${start}" />
      <stop offset="100%" stop-color="${end}" />
    </linearGradient>
  </defs>
  <rect width="320" height="320" rx="48" fill="url(#g)" />
  <circle cx="160" cy="128" r="52" fill="#ffffff" fill-opacity="0.85" />
  <rect x="98" y="198" width="124" height="48" rx="24" fill="#ffffff" fill-opacity="0.9" />
  <text x="160" y="208" text-anchor="middle" dominant-baseline="middle" font-size="26" font-family="Arial, sans-serif" fill="#6b5a66">${label}</text>
</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
};

const loadMockStickerUrls = async (count: number): Promise<string[]> => {
  const found: string[] = [];

  for (let i = 1; i <= count; i += 1) {
    const candidates = getMockStickerCandidates(i);
    let resolved = '';

    for (const candidate of candidates) {
      // eslint-disable-next-line no-await-in-loop
      const exists = await probeImageUrl(candidate);
      if (exists) {
        resolved = candidate;
        break;
      }
    }

    if (resolved) found.push(resolved);
  }

  if (found.length > 0) return found;
  return Array.from({ length: count }, (_, index) => makePlaceholderSticker(index + 1));
};

function App() {
  const [currentView, setCurrentView] = useState<AppView>(AppView.HOME);

  const [selectedStyleId, setSelectedStyleId] = useState(STYLES[0].id);
  const [referenceImage, setReferenceImage] = useState<string | null>(null);
  const [customStyle, setCustomStyle] = useState('');
  const [generatedSheetImage, setGeneratedSheetImage] = useState<string | null>(null);

  const [segments, setSegments] = useState<StickerSegment[]>([]);
  const [processingStatus, setProcessingStatus] = useState<ProcessingStatus>(INITIAL_STATUS);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [isGeneratingSheet, setIsGeneratingSheet] = useState(false);
  const [isDownloadingAll, setIsDownloadingAll] = useState(false);
  const [sourceImageUrl, setSourceImageUrl] = useState<string | null>(null);
  const [sourceImageEl, setSourceImageEl] = useState<HTMLImageElement | null>(null);

  const selectedStyle = useMemo(
    () => STYLES.find((style) => style.id === selectedStyleId) || STYLES[0],
    [selectedStyleId]
  );

  // 视图切换时把 document 滚动位置复位到顶部——自然流策略下所有视图共用一个 scroll，
  // 不复位就会在新视图上停在上一个视图的滚动位置（表现为"点开在中间"）。
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [currentView]);

  useEffect(() => {
    // mock=* 调试路径在生产也启用（用于线上 HTTPS 环境下真机调试、Web Share API 验证等）。
    // 不会被普通用户触发（需手动拼 ?mock=xxx），也不走 Gemini API，不会消耗 quota。
    const params = new URLSearchParams(window.location.search);
    const mockMode = params.get('mock');

    if (mockMode === 'loading') {
      setCurrentView(AppView.RESULT);
      replaceSegments([]);
      setProcessingStatus({
        stage: 'generating',
        progress: 72,
        message: 'AI 正在补充文字与细节...',
      });
      return;
    }

    if (mockMode === 'pipeline') {
      const sheet = params.get('sheet') || 'generated-sheet';
      const url = `/mock-stickers/${sheet}.jpg`;
      let cancelled = false;
      (async () => {
        try {
          const response = await fetch(url, { cache: 'no-store' });
          if (cancelled) return;
          if (!response.ok) throw new Error(`Mock sheet not found at ${url} (${response.status})`);
          const blob = await response.blob();
          if (cancelled) return;
          const dataUrl: string = await new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(String(reader.result || ''));
            reader.onerror = () => reject(new Error('Failed to read mock sheet'));
            reader.readAsDataURL(blob);
          });
          if (cancelled) return;
          setGeneratedSheetImage(dataUrl);
          const file = new File([blob], `${sheet}.jpg`, { type: blob.type || 'image/jpeg' });
          if (cancelled) return;
          await processStickerFile(file);
        } catch (error) {
          if (cancelled) return;
          console.error('[mock=pipeline] failed:', error);
          replaceSegments([]);
          setSourceImageUrl(null);
          setSourceImageEl(null);
          setGeneratedSheetImage(null);
          setProcessingStatus({
            stage: 'error',
            progress: 0,
            message: 'Mock sheet 加载失败',
          });
          setGenerationError(error instanceof Error ? error.message : 'Mock sheet 加载失败');
          setCurrentView(AppView.RESULT);
        }
      })();
      return () => {
        cancelled = true;
      };
    }

    if (mockMode !== 'result') return;

    let cancelled = false;

    const bootstrapMockResult = async () => {
      const count = Number(params.get('mockCount') || MOCK_STICKER_COUNT);
      const safeCount = Number.isFinite(count) ? Math.min(24, Math.max(1, count)) : MOCK_STICKER_COUNT;
      const urls = await loadMockStickerUrls(safeCount);
      if (cancelled) return;

      const mockSegments: StickerSegment[] = urls.map((url, index) => ({
        id: `mock_${index + 1}`,
        dataUrl: url,
        originalX: 0,
        originalY: 0,
        width: 320,
        height: 320,
        name: `贴纸_${String(index + 1).padStart(2, '0')}`,
        isNaming: false,
      }));

      setCurrentView(AppView.RESULT);
      setGenerationError(null);
      replaceSegments(mockSegments);
      // 拿第一张 mock 贴纸当 AI 原图占位（仅调试 UI 用，真实流程由 API 返回真图）
      setGeneratedSheetImage(urls[0] || null);
      setSourceImageUrl(null);
      setSourceImageEl(null);
      setProcessingStatus({
        stage: 'complete',
        progress: 100,
        message:
          urls[0]?.startsWith('/mock-stickers/')
            ? 'Mock 贴纸已加载（开发模式）'
            : '未找到本地 mock 图，已加载占位贴纸（开发模式）',
      });
    };

    bootstrapMockResult().catch((error) => {
      console.error('Failed to bootstrap mock result:', error);
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const readFileAsDataUrl = (file: File): Promise<string> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result as string);
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });

  const startGeneratingProgressTicker = () => {
    const startedAt = Date.now();
    const generationMessages = [
      '正在上传参考图...',
      'AI 正在绘制角色动作...',
      'AI 正在补充文字与细节...',
      '正在整理贴纸布局，请稍候...',
    ];

    const timer = window.setInterval(() => {
      setProcessingStatus((prev) => {
        if (prev.stage !== 'generating') return prev;

        const elapsed = Date.now() - startedAt;
        const ratio = Math.min(elapsed / 30000, 1);
        const eased = 1 - Math.pow(1 - ratio, 1.8);
        const targetProgress = 12 + eased * 63;
        const nextProgress = Math.max(prev.progress, Math.min(75, Math.round(targetProgress)));
        const messageIndex = Math.min(generationMessages.length - 1, Math.floor(elapsed / 7000));

        return {
          ...prev,
          progress: nextProgress,
          message: generationMessages[messageIndex],
        };
      });
    }, 800);

    return () => window.clearInterval(timer);
  };

  const processStickerFile = async (file: File) => {
    try {
      setCurrentView(AppView.RESULT);
      setGenerationError(null);
      replaceSegments([]);
      setProcessingStatus({
        stage: 'analyzing_layout',
        progress: 20,
        message: '正在读取图片...',
      });

      const image = await loadImage(file);
      setSourceImageUrl(image.src);
      setSourceImageEl(image);

      setProcessingStatus({
        stage: 'segmenting',
        progress: 40,
        message: '正在识别贴纸边界...',
      });

      const detectedSegments = await processStickerSheet(image, (message) => {
        setProcessingStatus((prev) => ({ ...prev, message }));
      });

      if (detectedSegments.length === 0) {
        setProcessingStatus({
          stage: 'error',
          progress: 0,
          message: '未检测到可切分的贴纸',
        });
        setGenerationError('没有检测到贴纸，请尝试背景更干净的图片或手动补充区域。');
        return;
      }

      // Mobile flow: skip AI naming and keep generation/cutting fast.
      replaceSegments(detectedSegments.map((segment) => ({ ...segment, isNaming: false })));
      setProcessingStatus({
        stage: 'complete',
        progress: 100,
        message: '贴纸已准备完成',
      });
    } catch (error) {
      console.error('Failed to process sticker file:', error);
      setProcessingStatus({
        stage: 'error',
        progress: 0,
        message: '图片处理失败',
      });
      setGenerationError(error instanceof Error ? error.message : '图片处理失败，请重试');
    }
  };

  const handleSelectReferenceImage = async (file: File) => {
    try {
      const dataUrl = await readFileAsDataUrl(file);
      setReferenceImage(dataUrl);
      setGenerationError(null);
    } catch (error) {
      console.error('Failed to read reference image:', error);
      setGenerationError('图片读取失败，请重新上传。');
    }
  };

  const handleGenerateFromReference = async () => {
    if (!referenceImage) {
      setGenerationError('请先上传角色参考图。');
      return;
    }

    setCurrentView(AppView.RESULT);
    setIsGeneratingSheet(true);
    setGenerationError(null);
    replaceSegments([]);
    setGeneratedSheetImage(null);
    setProcessingStatus({
      stage: 'generating',
      progress: 8,
      message: '正在上传参考图...',
    });
    const stopGeneratingTicker = startGeneratingProgressTicker();

    try {
      const generatedImage = await generateStickerSheet(
        referenceImage,
        selectedStyle.aiPrompt || selectedStyle.description || selectedStyle.name,
        customStyle
      );
      setGeneratedSheetImage(generatedImage);
      setProcessingStatus({
        stage: 'generating',
        progress: 78,
        message: 'AI 贴纸图已完成，正在进入切图...',
      });
      stopGeneratingTicker();

      const response = await fetch(generatedImage);
      const blob = await response.blob();
      const file = new File([blob], 'generated_sticker_sheet.png', {
        type: blob.type || 'image/png',
      });
      await processStickerFile(file);
    } catch (error) {
      console.error('Failed to generate sticker sheet:', error);
      setProcessingStatus({
        stage: 'error',
        progress: 0,
        message: 'AI 生成失败',
      });
      setGenerationError(error instanceof Error ? error.message : 'AI 生成失败，请稍后重试。');
    } finally {
      stopGeneratingTicker();
      setIsGeneratingSheet(false);
    }
  };

  const handleDownloadAll = async () => {
    if (segments.length === 0) return;

    setIsDownloadingAll(true);
    try {
      // 桌面（到达这里的都是非微信/非 iOS，移动端走 guided save 面板）
      // → 打包成一个 zip，避免"允许下载多个文件"弹窗 + 12 次触发
      const zip = new JSZip();
      const usedNames = new Set<string>();

      for (let i = 0; i < segments.length; i += 1) {
        const segment = segments[i];
        const baseName = segment.name || `sticker_${i + 1}`;
        let filename = baseName;
        let counter = 1;
        while (usedNames.has(filename)) {
          filename = `${baseName}_${counter}`;
          counter += 1;
        }
        usedNames.add(filename);

        // dataUrl → Blob → binary
        const response = await fetch(segment.dataUrl);
        const blob = await response.blob();
        zip.file(`${filename}.png`, blob);
      }

      const zipBlob = await zip.generateAsync({ type: 'blob' });
      const url = URL.createObjectURL(zipBlob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `stickers-${Date.now()}.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } finally {
      setIsDownloadingAll(false);
    }
  };

  const handleManualCrop = async (rect: Rect) => {
    if (!sourceImageEl) return;

    const newSegment = await extractStickerFromRect(
      sourceImageEl,
      rect,
      `sticker_${segments.length + 1}`
    );
    if (!newSegment) return;

    // Mobile flow: manual add also skips AI naming.
    setSegments((prev) => [...prev, { ...newSegment, isNaming: false }]);
    setProcessingStatus({
      stage: 'complete',
      progress: 100,
      message: '已添加贴纸，可继续下载',
    });
  };

  // segment.dataUrl 现在是 blob URL。全量替换 segments 时需要 revoke 旧的，
  // 否则每次重新生成都会泄漏 12 个 PNG blob（几 MB）。
  // 追加场景（handleManualCrop）不需要 revoke，保留已有。
  const replaceSegments = (next: StickerSegment[]) => {
    setSegments((prev) => {
      prev.forEach((s) => {
        if (s.dataUrl.startsWith('blob:')) URL.revokeObjectURL(s.dataUrl);
      });
      return next;
    });
  };

  const renderView = () => {
    switch (currentView) {
      case AppView.RESULT:
        return (
          <ResultView
            onBack={() => setCurrentView(AppView.HOME)}
            processingStatus={processingStatus}
            segments={segments}
            sourceImageUrl={sourceImageUrl}
            errorMessage={generationError}
            onDownloadAll={handleDownloadAll}
            isDownloadingAll={isDownloadingAll}
            onManualCrop={handleManualCrop}
          />
        );
      case AppView.EXPLORE:
        return (
          <ExploreView
            onBack={() => setCurrentView(AppView.HOME)}
            onSelectStyle={(id) => {
              setSelectedStyleId(id);
              setCurrentView(AppView.HOME);
            }}
          />
        );
      case AppView.HOME:
      default:
        return (
          <HomeView
            onNavigate={setCurrentView}
            selectedStyleId={selectedStyleId}
            onStyleChange={setSelectedStyleId}
            referenceImage={referenceImage}
            customStyle={customStyle}
            onCustomStyleChange={setCustomStyle}
            isGenerating={isGeneratingSheet}
            generationError={generationError}
            onSelectReferenceImage={handleSelectReferenceImage}
            onGenerate={handleGenerateFromReference}
          />
        );
    }
  };

  return (
    <div className="min-h-screen bg-[#fffdf5] font-sans relative overflow-x-hidden">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[50vh] overflow-hidden">
        <div className="absolute top-[-8rem] left-[-5rem] h-72 w-72 rounded-full bg-primary/18 blur-3xl" />
        <div className="absolute top-[10vh] right-[-4rem] h-72 w-72 rounded-full bg-accent/18 blur-3xl" />
      </div>

      <div className="relative mx-auto w-full max-w-[440px]">
        <main className="relative">{renderView()}</main>
      </div>
    </div>
  );
}

export default App;
