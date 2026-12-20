// Brand-lock theme for CodeCollab performance ad variants.
// All layout, typography, colors, and beat timings stay locked across variants;
// only the tested row fields (hook, benefit, proof, cta, accent, bg) change.
export const theme = {
  fontFamily:
    "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
  monoFamily:
    "'JetBrains Mono', 'Fira Code', ui-monospace, SFMono-Regular, Menlo, monospace",
  ink: "#EDEDED",
  muted: "#A1A1AA",
  surface: "#14141A",
  surfaceBorder: "rgba(255, 255, 255, 0.12)",
  paper: "#0A0A0A",
  emerald: "#10B981",
  violet: "#7C3AED",
  radius: 18,
  fps: 30,
  durationInSeconds: 20, // 600 frames @ 30fps — sweet spot across Reels/TikTok/Feed/YouTube
} as const;
