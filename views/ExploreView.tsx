import React from 'react';
import { STYLES } from '../constants';

interface ExploreViewProps {
  onBack: () => void;
  onSelectStyle: (styleId: string) => void;
}

const STYLE_GRADIENTS: Record<string, string> = {
  'sweet-3d':         'linear-gradient(160deg,#ffc7d9,#fb7185)',
  'magical-glow':     'linear-gradient(160deg,#ddd6fe,#a855f7)',
  'fluffy-cloud':     'linear-gradient(160deg,#bae6fd,#22d3ee)',
  'clay-motion':      'linear-gradient(160deg,#fed7aa,#f59e0b)',
  'sketchy-line':     '#f5f0e3',
  'pixel-art':        'linear-gradient(160deg,#bbf7d0,#059669)',
  'jp-soft-polite':   'linear-gradient(160deg,#ffe4e6,#fda4af)',
  'jp-yuru-animals':  'linear-gradient(160deg,#e0f2fe,#7dd3fc)',
  'jp-japan-symbols': 'linear-gradient(160deg,#fef3c7,#fcd34d)',
  'kr-pastel-kitsch': 'linear-gradient(160deg,#fae8ff,#f0abfc)',
  'kr-meme-reaction': 'linear-gradient(160deg,#ecfccb,#a3e635)',
  'kr-lofi-emo':      'linear-gradient(160deg,#e7e5e4,#a8a29e)',
};

// 每种风格的 4 个 emoji 预览（fallback：previewStickers 缺失时使用）
const STYLE_PREVIEW_EMOJIS: Record<string, string[]> = {
  'sweet-3d':         ['🍰', '🥰', '🍭', '💗'],
  'magical-glow':     ['⚡', '👾', '🌀', '💜'],
  'fluffy-cloud':     ['☁️', '😽', '💧', '🐑'],
  'clay-motion':      ['🏺', '🎃', '🥯', '🍊'],
  'sketchy-line':     ['✏️', '📝', '🖇', '📐'],
  'pixel-art':        ['👾', '🕹', '💾', '🎮'],
};

// 摇摆节奏：同首页那组，每卡自带 rotate + 上下浮动，12 张卡循环两轮
const CARD_ANIMS = ['sway-n2', 'sway-2', 'sway-n3', 'sway-1', 'sway-3', 'sway-n1'];

export const ExploreView: React.FC<ExploreViewProps> = ({ onBack, onSelectStyle }) => {
  return (
    <div className="grid-paper relative min-h-[100dvh] overflow-hidden">
      {/* Header */}
      <header
        className="relative z-20 flex items-center gap-3 px-5 pb-3 pt-5"
        style={{ paddingTop: 'max(1.25rem, env(safe-area-inset-top))' }}
      >
        <button onClick={onBack} aria-label="返回" className="sticker rot-n2 press">
          <div className="sticker-inner rounded-full">
            <div className="grid h-9 w-9 place-items-center rounded-full bg-white text-lg">←</div>
          </div>
        </button>
        <div className="sticker rot-1 flex-1">
          <div className="sticker-inner px-4 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-display text-[18px] font-extrabold leading-snug text-[#3F2F2A]">
                挑一款喜欢的风格
              </div>
              <span className="font-hand flex-shrink-0 text-[13px] text-[#8a7050]">
                {STYLES.length} 种
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Style list */}
      <div
        className="space-y-5 px-5 pb-6 pt-3"
        style={{ paddingBottom: 'calc(1.5rem + env(safe-area-inset-bottom))' }}
      >
        {STYLES.map((style, index) => {
          const anim = CARD_ANIMS[index % CARD_ANIMS.length];
          const bg = STYLE_GRADIENTS[style.id] || '#ffffff';
          const stickers = style.previewStickers ?? [];
          const fallbackEmojis = STYLE_PREVIEW_EMOJIS[style.id] || [style.icon, style.icon, style.icon, style.icon];
          const previewCount = 4;
          const order = String(index + 1).padStart(2, '0');
          const isLightBg = style.id === 'sketchy-line';

          return (
            <button
              key={style.id}
              onClick={() => onSelectStyle(style.id)}
              className={`sticker ${anim} press block w-full text-left`}
            >
              <div className="sticker-inner relative">
                <div className="relative overflow-hidden rounded-[20px]">
                  {/* Top preview area */}
                  <div className="relative h-[140px]" style={{ background: bg }}>
                    <div className="absolute inset-0 grid grid-cols-4 items-center gap-2 p-3">
                      {Array.from({ length: previewCount }).map((_, ei) => {
                        const stickerUrl = stickers[ei];
                        return (
                          <div
                            key={ei}
                            className={`grid aspect-square place-items-center overflow-hidden rounded-lg ${
                              isLightBg ? 'bg-white' : 'bg-white/60'
                            }`}
                          >
                            {stickerUrl ? (
                              <img
                                src={stickerUrl}
                                alt=""
                                loading="lazy"
                                className="h-full w-full object-contain p-2"
                              />
                            ) : (
                              <span className="text-xl">{fallbackEmojis[ei]}</span>
                            )}
                          </div>
                        );
                      })}
                    </div>
                    <div
                      className={`font-display absolute left-3 top-2 text-[13px] font-extrabold ${
                        isLightBg ? 'text-neutral-800' : 'text-white'
                      }`}
                    >
                      #{order}
                    </div>
                  </div>

                  {/* Bottom info row */}
                  <div className="flex items-center justify-between bg-white px-4 py-3.5">
                    <div className="flex-1">
                      <div className="font-display text-[16px] font-extrabold leading-tight text-[#3F2F2A]">
                        {style.name}
                      </div>
                      <div className="font-hand mt-1 text-[13px] leading-snug text-[#8a7050]">
                        {style.description}
                      </div>
                    </div>
                    <div
                      className="font-display rounded-full px-3 py-1.5 text-[12px] font-extrabold text-white"
                      style={{
                        background: '#ff7a59',
                        boxShadow: 'inset 0 -3px 0 rgba(0,0,0,0.15)',
                      }}
                    >
                      应用
                    </div>
                  </div>
                </div>
              </div>
            </button>
          );
        })}

        {/* 底部 ribbon */}
        <div className="pb-2 pt-4 text-center">
          <div className="sticker sticker-sm rot-n2 inline-block">
            <div
              className="sticker-inner rounded-full px-3 py-1"
              style={{ background: '#fffae7' }}
            >
              <span className="font-hand text-[13px]" style={{ color: '#c0841d' }}>
                更多风格正在路上 ✨
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
