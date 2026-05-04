import React, { useEffect } from 'react';
import { AppView } from '../types';
import { STYLES } from '../constants';

interface HomeViewProps {
  onNavigate: (view: AppView) => void;
  selectedStyleId: string;
  onStyleChange: (styleId: string) => void;
  referenceImage: string | null;
  customStyle: string;
  onCustomStyleChange: (value: string) => void;
  isGenerating: boolean;
  generationError: string | null;
  onSelectReferenceImage: (file: File) => void;
  onGenerate: () => void;
}

const STYLE_GRADIENTS: Record<string, string> = {
  'sweet-3d':     'linear-gradient(160deg,#ffc7d9,#fb7185)',
  'magical-glow': 'linear-gradient(160deg,#ddd6fe,#a855f7)',
  'fluffy-cloud': 'linear-gradient(160deg,#bae6fd,#22d3ee)',
  'clay-motion':  'linear-gradient(160deg,#fed7aa,#f59e0b)',
  'sketchy-line': '#f5f0e3',
  'pixel-art':    'linear-gradient(160deg,#bbf7d0,#059669)',
};

// 风格卡摇摆动画：每卡一个节奏，非选中时才应用
const CARD_ANIMS = ['sway-n2', 'sway-2', 'sway-n3', 'sway-1', 'sway-3', 'sway-n1'];
const CARD_ROTS  = ['rot-n2',  'rot-2',  'rot-n3',  'rot-1',  'rot-3',  'rot-n1'];

// 首页只展示前 6 个"推荐"风格，其余从 Explore 页进入
const HOME_STYLES = STYLES.slice(0, 6);
const MORE_STYLES_COUNT = Math.max(0, STYLES.length - HOME_STYLES.length);

export const HomeView: React.FC<HomeViewProps> = ({
  onNavigate,
  selectedStyleId,
  onStyleChange,
  referenceImage,
  customStyle,
  onCustomStyleChange,
  isGenerating,
  generationError,
  onSelectReferenceImage,
  onGenerate,
}) => {
  const referenceInputId = 'reference-image-input';

  // 静默预加载生成页的 loading 视频——首页挂载 1.2s 后以 low priority 拉取，
  // 不和首屏关键资源抢带宽；走到 Result 页时浏览器已缓存好，避免黑屏空白
  useEffect(() => {
    const PREFETCH_DELAY_MS = 1200;
    const timer = window.setTimeout(() => {
      const existing = document.head.querySelector('link[data-prefetch="loading-video"]');
      if (existing) return;
      const link = document.createElement('link');
      link.rel = 'prefetch';
      link.as = 'video';
      link.href = '/loading-v2/loading.mp4';
      link.setAttribute('data-prefetch', 'loading-video');
      link.setAttribute('fetchpriority', 'low');
      document.head.appendChild(link);
    }, PREFETCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, []);

  const handleReferenceFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    onSelectReferenceImage(file);
    event.target.value = '';
  };

  return (
    <div className="grid-paper relative min-h-[100dvh] overflow-hidden">
      {/* Header: 品牌贴纸 */}
      <header
        className="relative flex items-center gap-3 px-5 pb-3 pt-5"
        style={{ paddingTop: 'max(1.25rem, env(safe-area-inset-top))' }}
      >
        <div className="sticker peel">
          <div className="sticker-inner px-4 py-1.5">
            <div className="font-display text-[22px] font-extrabold leading-tight text-[#3F2F2A]">
              阿甜贴纸工坊
            </div>
          </div>
        </div>
      </header>

      {/* Hero 上传贴纸（Intro + Upload 合并） */}
      <section className="relative px-5 pb-4 pt-2">
        <label
          htmlFor={referenceInputId}
          className="sticker breathe press block cursor-pointer"
        >
          <div className="sticker-inner">
            <div className="relative rounded-[22px] border-[2.5px] border-dashed border-[#e9c767] bg-[#fffae7] px-5 py-5">
              <span className="tape" style={{ top: '-7px', left: '24px' }} />
              <span className="tape" style={{ top: '-7px', right: '28px', transform: 'rotate(4deg)' }} />

              {/* Slogan */}
              <div className="font-display text-[24px] leading-[1.1] text-[#3F2F2A]">
                挑一张
                <br />
                送给朋友
              </div>
              <div className="font-hand mt-1 text-[14px] text-[#8a7050]">
                AI 帮你把一张脸变成表情包
              </div>

              {/* Upload area */}
              <div className="mt-3 flex items-center gap-4 rounded-[18px] bg-white/80 px-4 py-3.5">
                {referenceImage ? (
                  <div className="h-[72px] w-[72px] flex-shrink-0 overflow-hidden rounded-[18px]">
                    <img src={referenceImage} alt="参考图预览" className="h-full w-full object-cover" />
                  </div>
                ) : (
                  <div
                    className="grid h-[72px] w-[72px] flex-shrink-0 place-items-center rounded-[18px]"
                    style={{
                      background: 'linear-gradient(160deg,#fff3d9,#ffe0a8)',
                      boxShadow: 'inset 0 -4px 0 rgba(192,132,29,0.18)',
                    }}
                  >
                    <span
                      className="font-display text-[38px] font-extrabold leading-none"
                      style={{ color: '#c0841d' }}
                    >
                      ＋
                    </span>
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="font-display text-[18px] font-extrabold leading-[1.1] text-[#3F2F2A]">
                    {referenceImage ? '已贴好你的角色' : '贴上你的角色'}
                  </div>
                  <div className="font-hand mt-1 text-[13px] leading-tight text-[#8a7050]">
                    {referenceImage ? '点一下换别的照片' : '点一下上传照片'}
                  </div>
                  <div
                    className="font-hand mt-1.5 inline-flex items-center gap-1 text-[11px]"
                    style={{ color: '#c0841d' }}
                  >
                    <span>✨</span> JPG / PNG · 主体清晰
                  </div>
                </div>
              </div>
            </div>
          </div>
        </label>
      </section>

      {/* 自定义 prompt（可选） */}
      <section className="relative px-5 pb-3 pt-1">
        <div className="sticker rot-1">
          <div className="sticker-inner">
            <div className="rounded-[18px] bg-white px-4 py-3">
              <div className="mb-1.5 flex items-center gap-1.5">
                <span className="font-display text-[13px] font-extrabold text-[#3F2F2A]">
                  想加点特别的？
                </span>
                <span className="font-hand text-[12px] text-[#a89878]">可选</span>
              </div>
              <textarea
                value={customStyle}
                onChange={(e) => onCustomStyleChange(e.target.value)}
                placeholder="例如：戴棒球帽、眯眼笑、背景有爱心..."
                rows={2}
                maxLength={120}
                className="font-hand w-full resize-none bg-transparent text-[14px] leading-snug text-[#3F2F2A] outline-none placeholder:text-[#c0a77a]"
              />
              <div className="mt-1 flex justify-end">
                <span className="font-hand text-[11px] text-[#a89878]">
                  {customStyle.length}/120
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 风格贴纸墙 */}
      <section className="relative px-5 pb-3 pt-1">
        <div className="mb-3 flex items-center gap-2">
          <div className="sticker rot-n1">
            <div className="sticker-inner rounded-full px-2.5 py-1">
              <span className="font-display text-[13px] font-extrabold text-[#3F2F2A]">选风格</span>
            </div>
          </div>
          <div className="font-hand text-[14px] text-[#8a7050]">点一下就选中</div>
        </div>

        <div className="grid grid-cols-2 gap-x-3 gap-y-5 pb-2">
          {HOME_STYLES.map((style, index) => {
            const isSelected = style.id === selectedStyleId;
            const anim = CARD_ANIMS[index % CARD_ANIMS.length];
            const rot  = CARD_ROTS[index % CARD_ROTS.length];
            const bg   = STYLE_GRADIENTS[style.id] || '#ffffff';

            return (
              <button
                key={style.id}
                onClick={() => onStyleChange(style.id)}
                className={`press relative block text-left ${
                  isSelected ? 'sticker-selected peel' : `sticker ${anim}`
                } ${!isSelected ? rot : ''}`}
              >
                <div className="sticker-inner relative">
                  <div
                    className={`overflow-hidden ${isSelected ? 'rounded-[18px] bg-white' : 'rounded-[20px]'}`}
                  >
                    <div
                      className="flex h-[128px] items-center justify-center overflow-hidden p-2"
                      style={{ background: bg }}
                    >
                      {style.previewStickers?.[0] ? (
                        <img
                          src={style.previewStickers[0]}
                          alt={style.name}
                          loading="lazy"
                          className="max-h-full max-w-full object-contain"
                        />
                      ) : (
                        <span className="text-5xl">{style.icon}</span>
                      )}
                    </div>
                    <div className="bg-white px-2.5 py-1.5">
                      <div className="font-display text-[13px] font-extrabold leading-tight text-[#3F2F2A]">
                        {style.name}
                      </div>
                      <div className="font-hand text-[12px] text-[#8a7050]">{style.description}</div>
                    </div>
                  </div>
                  {isSelected && (
                    <div
                      className="absolute -right-2 -top-2 grid h-7 w-7 place-items-center rounded-full text-sm font-black text-white"
                      style={{ background: '#ff4b8c', boxShadow: '0 2px 4px rgba(0,0,0,0.2)' }}
                    >
                      ✓
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* 风格库入口（始终显示，即使当前只展示的就是全部） */}
        <div className="flex justify-center pb-4 pt-1">
          <button
            onClick={() => onNavigate(AppView.EXPLORE)}
            className="sticker rot-1 press"
          >
            <div
              className="sticker-inner rounded-full px-4 py-1.5"
              style={{ background: '#fff3d9' }}
            >
              <span className="font-hand text-[14px]" style={{ color: '#c0841d' }}>
                {MORE_STYLES_COUNT > 0
                  ? `还有 ${MORE_STYLES_COUNT} 种风格 → 去看看 ✨`
                  : '看每种风格的大图示例 ✨'}
              </span>
            </div>
          </button>
        </div>
      </section>

      {/* CTA 按钮贴纸（Sticky bottom） */}
      <div
        className="sticky bottom-0 z-40 p-5 pt-2"
        style={{ paddingBottom: 'calc(1.25rem + env(safe-area-inset-bottom))' }}
      >
        <div className="sticker rot-n1 press">
          <div className="sticker-inner">
            <button
              onClick={onGenerate}
              disabled={!referenceImage || isGenerating}
              className="font-display relative flex h-[60px] w-full items-center justify-center gap-2 overflow-hidden rounded-[22px] text-[22px] font-extrabold text-white transition-all disabled:cursor-not-allowed disabled:opacity-60"
              style={{
                background: 'linear-gradient(90deg,#ff7a59,#ff9d52)',
                boxShadow: 'inset 0 -5px 0 rgba(0,0,0,0.15)',
              }}
            >
              {isGenerating ? (
                <>
                  <div className="h-6 w-6 animate-spin rounded-full border-[3px] border-white/30 border-t-white" />
                  <span>生成中...</span>
                </>
              ) : (
                <>
                  <span className="text-2xl">✨</span>
                  生成 12 张贴纸
                </>
              )}
            </button>
          </div>
        </div>
        <div className="font-hand mt-2 text-center text-[14px] text-[#8a7050]">
          · 每套约 18 秒 · {HOME_STYLES.length} 种风格任选 ·
        </div>
        {generationError && (
          <div className="sticker rot-1 mt-3">
            <div className="sticker-inner">
              <div className="rounded-[16px] border-2 border-dashed border-red-300 bg-red-50 px-4 py-3 text-xs font-medium text-red-500">
                {generationError}
              </div>
            </div>
          </div>
        )}
      </div>

      <input
        id={referenceInputId}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={handleReferenceFile}
      />
    </div>
  );
};
