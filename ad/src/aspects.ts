export type Aspect = "9x16" | "4x5" | "1x1" | "16x9";

export type AspectConfig = {
  w: number;
  h: number;
  topSafe: number;
  bottomSafe: number;
  sideSafe: number;
  isLandscape: boolean;
};

// Native placement resolutions and keep-clear safe zones (platform UI bands).
export const ASPECTS: Record<Aspect, AspectConfig> = {
  "9x16": {
    w: 1080,
    h: 1920,
    topSafe: 220, // ~11.5% top status/header keep-clear
    bottomSafe: 500, // ~26% TikTok/Reels caption + CTA + handle stack
    sideSafe: 72,
    isLandscape: false,
  },
  "4x5": {
    w: 1080,
    h: 1350,
    topSafe: 88,
    bottomSafe: 148,
    sideSafe: 72,
    isLandscape: false,
  },
  "1x1": {
    w: 1080,
    h: 1080,
    topSafe: 64,
    bottomSafe: 88,
    sideSafe: 64,
    isLandscape: false,
  },
  "16x9": {
    w: 1920,
    h: 1080,
    topSafe: 64,
    bottomSafe: 80,
    sideSafe: 110,
    isLandscape: true,
  },
};
