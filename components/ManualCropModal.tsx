import React, { useRef, useState } from 'react';
import { Check, Crop, X } from 'lucide-react';
import { Rect } from '../services/imageProcessor';

interface ManualCropModalProps {
  imageUrl: string;
  onClose: () => void;
  onConfirm: (rect: Rect) => void;
}

export const ManualCropModal: React.FC<ManualCropModalProps> = ({ imageUrl, onClose, onConfirm }) => {
  const imageRef = useRef<HTMLImageElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [startPos, setStartPos] = useState<{ x: number; y: number } | null>(null);
  const [currentRect, setCurrentRect] = useState<Rect | null>(null);

  const getImageCoords = (event: React.MouseEvent | React.TouchEvent) => {
    if (!imageRef.current) return null;
    const rect = imageRef.current.getBoundingClientRect();

    const clientX = 'touches' in event ? event.touches[0].clientX : event.clientX;
    const clientY = 'touches' in event ? event.touches[0].clientY : event.clientY;

    const x = clientX - rect.left;
    const y = clientY - rect.top;
    const scaleX = imageRef.current.naturalWidth / rect.width;
    const scaleY = imageRef.current.naturalHeight / rect.height;

    return {
      x: Math.max(0, Math.min(imageRef.current.naturalWidth, x * scaleX)),
      y: Math.max(0, Math.min(imageRef.current.naturalHeight, y * scaleY)),
    };
  };

  const handleStart = (event: React.MouseEvent | React.TouchEvent) => {
    event.preventDefault();
    const coords = getImageCoords(event);
    if (!coords) return;

    setIsDrawing(true);
    setStartPos(coords);
    setCurrentRect({ minX: coords.x, maxX: coords.x, minY: coords.y, maxY: coords.y });
  };

  const handleMove = (event: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawing || !startPos) return;
    event.preventDefault();

    const coords = getImageCoords(event);
    if (!coords) return;

    setCurrentRect({
      minX: Math.min(startPos.x, coords.x),
      maxX: Math.max(startPos.x, coords.x),
      minY: Math.min(startPos.y, coords.y),
      maxY: Math.max(startPos.y, coords.y),
    });
  };

  const handleConfirm = () => {
    if (!currentRect) return;
    const width = currentRect.maxX - currentRect.minX;
    const height = currentRect.maxY - currentRect.minY;
    if (width < 8 || height < 8) return;
    onConfirm(currentRect);
  };

  const getOverlayStyle = () => {
    if (!currentRect || !imageRef.current) return {};

    const nw = imageRef.current.naturalWidth;
    const nh = imageRef.current.naturalHeight;
    const left = (currentRect.minX / nw) * 100;
    const top = (currentRect.minY / nh) * 100;
    const width = ((currentRect.maxX - currentRect.minX) / nw) * 100;
    const height = ((currentRect.maxY - currentRect.minY) / nh) * 100;

    return { left: `${left}%`, top: `${top}%`, width: `${width}%`, height: `${height}%` };
  };

  return (
    <div className="fixed inset-0 z-[70] bg-black/70 backdrop-blur-sm flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-4xl bg-white rounded-[24px] shadow-2xl border border-rose-100 p-4 sm:p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-lg font-black text-text-main font-display flex items-center gap-2">
              <Crop size={18} className="text-primary" />
              手动补充贴纸区域
            </h3>
            <p className="text-xs text-text-sub mt-1">按住并拖拽选中区域，确认后会自动切图并加入列表。</p>
          </div>
          <button
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-rose-50 text-text-sub hover:bg-rose-100 transition-colors flex items-center justify-center"
          >
            <X size={18} />
          </button>
        </div>

        <div className="relative rounded-2xl overflow-hidden border border-rose-100 bg-slate-100">
          <img
            ref={imageRef}
            src={imageUrl}
            alt="手动裁剪原图"
            className="max-w-full max-h-[65vh] object-contain select-none cursor-crosshair touch-none mx-auto"
            onMouseDown={handleStart}
            onMouseMove={handleMove}
            onMouseUp={() => setIsDrawing(false)}
            onMouseLeave={() => setIsDrawing(false)}
            onTouchStart={handleStart}
            onTouchMove={handleMove}
            onTouchEnd={() => setIsDrawing(false)}
            draggable={false}
          />

          {currentRect && (
            <div
              className="absolute border-2 border-primary bg-primary/20 shadow-[0_0_0_9999px_rgba(0,0,0,0.35)] pointer-events-none"
              style={getOverlayStyle()}
            />
          )}
        </div>

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            onClick={onClose}
            className="h-10 px-4 rounded-xl bg-white border border-rose-200 text-text-sub font-bold hover:bg-rose-50 transition-colors"
          >
            取消
          </button>
          <button
            onClick={handleConfirm}
            disabled={!currentRect}
            className="h-10 px-4 rounded-xl bg-primary text-white font-bold shadow-bouncy border-b-4 border-rose-300 disabled:opacity-50 disabled:cursor-not-allowed active:border-b-0 active:translate-y-1 flex items-center gap-2"
          >
            <Check size={16} />
            添加贴纸
          </button>
        </div>
      </div>
    </div>
  );
};
