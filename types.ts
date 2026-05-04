export enum AppView {
  HOME = 'HOME',
  RESULT = 'RESULT',
  EXPLORE = 'EXPLORE',
}

export interface StickerStyle {
  id: string;
  name: string;
  description: string;
  aiPrompt?: string;
  previewImage?: string;
  previewStickers?: string[];
  icon: string;
  colorBg: string;
  borderColor: string;
  gradient: string;
}

export interface StickerSegment {
  id: string;
  dataUrl: string;
  originalX: number;
  originalY: number;
  width: number;
  height: number;
  name: string;
  isNaming: boolean;
}

export interface ProcessingStatus {
  stage: 'idle' | 'generating' | 'analyzing_layout' | 'segmenting' | 'ai_naming' | 'complete' | 'error';
  progress: number;
  message: string;
}
