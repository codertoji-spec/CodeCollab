import React from "react";
import {
  AbsoluteFill,
  Easing,
  Img,
  Sequence,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { ASPECTS, Aspect } from "./aspects";
import { Variant } from "./schema";
import { theme } from "./theme";

const clamp = {
  extrapolateLeft: "clamp",
  extrapolateRight: "clamp",
} as const;

const BrandIcon: React.FC<{ size?: number; accent: string }> = ({
  size = 44,
  accent,
}) => (
  <svg viewBox="0 0 64 64" width={size} height={size} style={{ flexShrink: 0 }}>
    <defs>
      <linearGradient id="ccBg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#1E192D" />
        <stop offset="100%" stopColor="#0E0C15" />
      </linearGradient>
    </defs>
    <rect
      x="2"
      y="2"
      width="60"
      height="60"
      rx="16"
      fill="url(#ccBg)"
      stroke={accent}
      strokeOpacity={0.45}
      strokeWidth="2.5"
    />
    <path
      d="M24 20 L13 32 L24 44"
      fill="none"
      stroke={accent}
      strokeWidth="5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M40 20 L51 32 L40 44"
      fill="none"
      stroke={accent}
      strokeWidth="5"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <line
      x1="35"
      y1="18"
      x2="29"
      y2="46"
      stroke="#A78BFA"
      strokeWidth="4.5"
      strokeLinecap="round"
    />
  </svg>
);

const CursorChip: React.FC<{
  name: string;
  color: string;
  x: number;
  y: number;
  opacity: number;
}> = ({ name, color, x, y, opacity }) => (
  <div
    style={{
      position: "absolute",
      left: x,
      top: y,
      opacity,
      display: "flex",
      alignItems: "flex-start",
      gap: 4,
      pointerEvents: "none",
      zIndex: 20,
    }}
  >
    <svg width="20" height="22" viewBox="0 0 20 22" fill="none">
      <path
        d="M2 2L17 9.5L10.2 12L7.5 19L2 2Z"
        fill={color}
        stroke="#0A0A0A"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
    <div
      style={{
        marginTop: 14,
        backgroundColor: color,
        color: "#0A0A0A",
        fontSize: 16,
        fontWeight: 700,
        padding: "3px 10px",
        borderRadius: 6,
        boxShadow: "0 6px 18px rgba(0,0,0,0.45)",
      }}
    >
      {name}
    </div>
  </div>
);

const BrowserWindow: React.FC<{
  src: string;
  title: string;
  accent: string;
  scale?: number;
  panX?: number;
  panY?: number;
  objectPosition?: string;
  maxWidth: number;
  maxHeight: number;
}> = ({
  src,
  title,
  accent,
  scale = 1,
  panX = 0,
  panY = 0,
  objectPosition = "center center",
  maxWidth,
  maxHeight,
}) => {
  const frameWidth = Math.min(maxWidth, Math.round((maxHeight - 36) * 1.6));
  const contentHeight = Math.round(frameWidth / 1.6);
  return (
    <div
      style={{
        width: frameWidth,
        maxWidth: "100%",
        borderRadius: theme.radius,
        overflow: "hidden",
        border: `1.5px solid rgba(255,255,255,0.16)`,
        backgroundColor: "#0F0F14",
        boxShadow: `0 24px 70px rgba(0,0,0,0.75), 0 0 42px ${accent}22`,
      }}
    >
      <div
        style={{
          height: 36,
          padding: "0 14px",
          backgroundColor: "#17171F",
          borderBottom: "1px solid rgba(255,255,255,0.08)",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
        }}
      >
        <div style={{ display: "flex", gap: 7, alignItems: "center" }}>
          <span style={{ width: 10, height: 10, borderRadius: 99, background: "#EF4444" }} />
          <span style={{ width: 10, height: 10, borderRadius: 99, background: "#F59E0B" }} />
          <span style={{ width: 10, height: 10, borderRadius: 99, background: "#10B981" }} />
        </div>
        <div
          style={{
            fontFamily: theme.monoFamily,
            fontSize: 13,
            color: theme.muted,
            letterSpacing: "0.01em",
          }}
        >
          {title}
        </div>
        <div
          style={{
            fontSize: 11,
            fontWeight: 700,
            color: theme.emerald,
            backgroundColor: "rgba(16, 185, 129, 0.14)",
            border: "1px solid rgba(16, 185, 129, 0.35)",
            padding: "2px 8px",
            borderRadius: 99,
          }}
        >
          PQ-TLS
        </div>
      </div>
      <div
        style={{
          width: "100%",
          height: contentHeight,
          overflow: "hidden",
          position: "relative",
          backgroundColor: "#0A0A0A",
        }}
      >
        <Img
          src={staticFile(src)}
          style={{
            width: "100%",
            height: "100%",
            objectFit: "cover",
            objectPosition,
            transform: `scale(${scale}) translate(${panX}px, ${panY}px)`,
            transformOrigin: "center center",
          }}
        />
      </div>
    </div>
  );
};

export const AdTemplate: React.FC<{ v: Variant; aspect: Aspect }> = ({
  v,
  aspect,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const cfg = ASPECTS[aspect];
  const innerW = cfg.w - cfg.sideSafe * 2;
  const innerH = cfg.h - cfg.topSafe - cfg.bottomSafe;

  // Ambient background drift (pure function of frame)
  const glowShift = interpolate(frame, [0, 600], [-60, 60], clamp);

  // Beat boundaries in frames @ 30fps (20s total = 600 frames)
  const T_HOOK_END = 90; // 0-3s
  const T_CTX_START = 90; // 3-7s
  const T_CTX_END = 210;
  const T_DEMO_START = 210; // 7-14.5s
  const T_DEMO_END = 435;
  const T_PROOF_START = 435; // 14.5-17.5s
  const T_PROOF_END = 525;
  const T_CTA_START = 525; // 17.5-20s (holds 2.5s)

  // Beat 1 animations (Hook lands < 0.5s!)
  const hookSpring = spring({
    frame,
    fps,
    config: { damping: 16, stiffness: 190, mass: 0.8 },
  });
  const hookOpacity =
    interpolate(frame, [0, 7], [0, 1], clamp) *
    interpolate(frame, [T_HOOK_END - 10, T_HOOK_END], [1, 0], clamp);
  const hookY = interpolate(hookSpring, [0, 1], [44, 0]);
  const hookLineWidth = interpolate(frame, [8, 28], [0, 100], {
    ...clamp,
    easing: Easing.out(Easing.cubic),
  });

  // Animated remote cursors during the hook
  const mayaX = interpolate(frame, [10, 75], [innerW * 0.78, innerW * 0.68], clamp);
  const mayaY = interpolate(frame, [10, 75], [innerH * 0.56, innerH * 0.44], clamp);
  const alexX = interpolate(frame, [14, 78], [innerW * 0.08, innerW * 0.18], clamp);
  const alexY = interpolate(frame, [14, 78], [innerH * 0.62, innerH * 0.50], clamp);

  // Responsive typography sizes per aspect
  const hookFontSize = cfg.isLandscape
    ? 74
    : aspect === "9x16"
    ? 68
    : aspect === "4x5"
    ? 62
    : 54;
  const bodyFontSize = cfg.isLandscape ? 42 : aspect === "1x1" ? 34 : 40;
  const proofFontSize = cfg.isLandscape ? 40 : aspect === "1x1" ? 32 : 38;

  const shotMaxW = cfg.isLandscape ? Math.round(innerW * 0.56) : innerW;
  const shotMaxH = cfg.isLandscape
    ? Math.round(innerH * 0.76)
    : aspect === "9x16"
    ? 620
    : aspect === "4x5"
    ? 590
    : 490;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: v.bg,
        color: theme.ink,
        fontFamily: theme.fontFamily,
        overflow: "hidden",
      }}
    >
      {/* Subtle CodeCollab radial glow backdrop */}
      <AbsoluteFill
        style={{
          backgroundImage: `
            radial-gradient(900px 520px at ${50 + glowShift * 0.25}% 18%, ${v.accent}22, transparent 62%),
            radial-gradient(700px 440px at ${50 - glowShift * 0.2}% 82%, ${theme.violet}26, transparent 65%)
          `,
        }}
      />

      {/* Subtle architectural grid */}
      <AbsoluteFill
        style={{
          opacity: 0.08,
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.25) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.25) 1px, transparent 1px)",
          backgroundSize: "64px 64px",
        }}
      />

      {/* Safe-area stage */}
      <AbsoluteFill
        style={{
          paddingTop: cfg.topSafe,
          paddingBottom: cfg.bottomSafe,
          paddingLeft: cfg.sideSafe,
          paddingRight: cfg.sideSafe,
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
        }}
      >
        {/* Top brand header (persists smoothly across beats 1-4) */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            opacity: interpolate(frame, [0, 8], [0, 1], clamp),
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <BrandIcon size={42} accent={v.accent} />
            <div>
              <div
                style={{
                  fontSize: 22,
                  fontWeight: 800,
                  letterSpacing: "-0.02em",
                  color: theme.ink,
                }}
              >
                CodeCollab
              </div>
              <div
                style={{
                  fontSize: 13,
                  color: theme.muted,
                  fontWeight: 500,
                }}
              >
                Browser IDE · Yjs CRDT · 60+ Languages
              </div>
            </div>
          </div>

          <div
            style={{
              padding: "7px 14px",
              borderRadius: 99,
              border: `1px solid ${v.accent}55`,
              backgroundColor: `${v.accent}18`,
              color: v.accent,
              fontSize: 14,
              fontWeight: 700,
              letterSpacing: "0.02em",
            }}
          >
            LIVE IN BROWSER
          </div>
        </div>

        {/* Main Center Stage */}
        <div
          style={{
            position: "relative",
            flex: 1,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {/* BEAT 1: HOOK (0-3s) */}
          <Sequence from={0} durationInFrames={T_HOOK_END} layout="none">
            <div
              style={{
                width: "100%",
                display: "flex",
                flexDirection: cfg.isLandscape ? "row" : "column",
                alignItems: "center",
                justifyContent: "center",
                gap: cfg.isLandscape ? 48 : 34,
                opacity: hookOpacity,
                transform: `translateY(${hookY}px)`,
              }}
            >
              <div style={{ flex: 1, textAlign: cfg.isLandscape ? "left" : "center" }}>
                <div
                  style={{
                    display: "inline-block",
                    fontSize: 16,
                    fontWeight: 700,
                    textTransform: "uppercase",
                    letterSpacing: "0.1em",
                    color: v.accent,
                    marginBottom: 18,
                  }}
                >
                  Stop Fighting Setup
                </div>
                <h1
                  style={{
                    margin: 0,
                    fontSize: hookFontSize,
                    fontWeight: 850,
                    lineHeight: 1.06,
                    letterSpacing: "-0.03em",
                    color: "#FFFFFF",
                  }}
                >
                  {v.hook}
                </h1>
                <div
                  style={{
                    marginTop: 22,
                    marginLeft: cfg.isLandscape ? 0 : "auto",
                    marginRight: cfg.isLandscape ? 0 : "auto",
                    height: 6,
                    width: `${hookLineWidth}%`,
                    maxWidth: 260,
                    borderRadius: 99,
                    background: `linear-gradient(90deg, ${v.accent}, ${theme.violet})`,
                  }}
                />
              </div>

              {/* Preview card with real Landing screenshot */}
              <div
                style={{
                  transform: `scale(${interpolate(frame, [0, T_HOOK_END], [0.96, 1.02], clamp)})`,
                }}
              >
                <BrowserWindow
                  src="shots/landing.png"
                  title="code-collab-woad.vercel.app"
                  accent={v.accent}
                  maxWidth={cfg.isLandscape ? 680 : Math.min(innerW, 860)}
                  maxHeight={cfg.isLandscape ? 470 : aspect === "1x1" ? 410 : 540}
                  objectPosition="center 65%"
                  scale={interpolate(frame, [0, T_HOOK_END], [1.0, 1.05], clamp)}
                />
              </div>

              <CursorChip
                name="maya"
                color={v.accent}
                x={mayaX}
                y={mayaY}
                opacity={interpolate(frame, [10, 22, 78, 90], [0, 1, 1, 0], clamp)}
              />
              <CursorChip
                name="alex"
                color="#A78BFA"
                x={alexX}
                y={alexY}
                opacity={interpolate(frame, [14, 26, 78, 90], [0, 1, 1, 0], clamp)}
              />
            </div>
          </Sequence>

          {/* BEAT 2: CONTEXT / AGITATE (3-7s) */}
          <Sequence from={T_CTX_START} durationInFrames={T_CTX_END - T_CTX_START} layout="none">
            <ContextBeat
              accent={v.accent}
              isLandscape={cfg.isLandscape}
              shotMaxW={shotMaxW}
              shotMaxH={shotMaxH}
              bodyFontSize={bodyFontSize}
            />
          </Sequence>

          {/* BEAT 3: PAYOFF / PRODUCT DEMO (7-14.5s) */}
          <Sequence from={T_DEMO_START} durationInFrames={T_DEMO_END - T_DEMO_START} layout="none">
            <PayoffBeat
              benefit={v.benefit}
              accent={v.accent}
              isLandscape={cfg.isLandscape}
              shotMaxW={shotMaxW}
              shotMaxH={shotMaxH}
              bodyFontSize={bodyFontSize}
            />
          </Sequence>

          {/* BEAT 4: PROOF (14.5-17.5s) */}
          <Sequence from={T_PROOF_START} durationInFrames={T_PROOF_END - T_PROOF_START} layout="none">
            <ProofBeat
              proof={v.proof}
              accent={v.accent}
              isLandscape={cfg.isLandscape}
              shotMaxW={shotMaxW}
              shotMaxH={shotMaxH}
              proofFontSize={proofFontSize}
            />
          </Sequence>

          {/* BEAT 5: CTA (17.5-20s, holds >=2.5s) */}
          <Sequence from={T_CTA_START} durationInFrames={600 - T_CTA_START} layout="none">
            <CtaBeat v={v} hookFontSize={hookFontSize} isLandscape={cfg.isLandscape} />
          </Sequence>
        </div>

        {/* Bottom subtle progress bar inside safe zone */}
        <div
          style={{
            height: 4,
            width: "100%",
            backgroundColor: "rgba(255,255,255,0.1)",
            borderRadius: 99,
            overflow: "hidden",
          }}
        >
          <div
            style={{
              height: "100%",
              width: `${interpolate(frame, [0, 600], [0, 100], clamp)}%`,
              backgroundColor: v.accent,
              borderRadius: 99,
            }}
          />
        </div>
      </AbsoluteFill>
    </AbsoluteFill>
  );
};

const ContextBeat: React.FC<{
  accent: string;
  isLandscape: boolean;
  shotMaxW: number;
  shotMaxH: number;
  bodyFontSize: number;
}> = ({ accent, isLandscape, shotMaxW, shotMaxH, bodyFontSize }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 16, stiffness: 140 } });
  const fadeOut = interpolate(frame, [108, 120], [1, 0], clamp);
  const opacity = interpolate(frame, [0, 10], [0, 1], clamp) * fadeOut;

  return (
    <div
      style={{
        width: "100%",
        display: "flex",
        flexDirection: isLandscape ? "row" : "column",
        alignItems: "center",
        justifyContent: "center",
        gap: isLandscape ? 48 : 28,
        opacity,
        transform: `translateY(${interpolate(enter, [0, 1], [32, 0])}px)`,
      }}
    >
      <div style={{ flex: 1, textAlign: isLandscape ? "left" : "center" }}>
        <div
          style={{
            fontSize: 16,
            fontWeight: 700,
            color: accent,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            marginBottom: 12,
          }}
        >
          One Link. Instant Room.
        </div>
        <h2
          style={{
            margin: 0,
            fontSize: bodyFontSize + 6,
            fontWeight: 800,
            lineHeight: 1.12,
            letterSpacing: "-0.025em",
            color: "#FFFFFF",
          }}
        >
          No local installs. No stale branches.
        </h2>
        <p
          style={{
            margin: "14px 0 0",
            fontSize: 24,
            lineHeight: 1.4,
            color: theme.muted,
          }}
        >
          Create a workspace, share an Editor or Viewer code, and start coding together immediately.
        </p>
      </div>

      <BrowserWindow
        src="shots/dashboard.png"
        title="codecollab.dev/dashboard"
        accent={accent}
        maxWidth={shotMaxW}
        maxHeight={shotMaxH}
        scale={interpolate(frame, [0, 120], [1.0, 1.07], clamp)}
      />
    </div>
  );
};

const PayoffBeat: React.FC<{
  benefit: string;
  accent: string;
  isLandscape: boolean;
  shotMaxW: number;
  shotMaxH: number;
  bodyFontSize: number;
}> = ({ benefit, accent, isLandscape, shotMaxW, shotMaxH, bodyFontSize }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 16, stiffness: 150 } });
  const fadeOut = interpolate(frame, [212, 225], [1, 0], clamp);
  const opacity = interpolate(frame, [0, 10], [0, 1], clamp) * fadeOut;

  const pills = [
    { label: "Yjs CRDT Sync", delay: 14 },
    { label: "Live Multi-Cursors", delay: 28 },
    { label: "▶ Run 60+ Languages", delay: 42 },
  ];

  return (
    <div
      style={{
        width: "100%",
        display: "flex",
        flexDirection: isLandscape ? "row" : "column",
        alignItems: "center",
        justifyContent: "center",
        gap: isLandscape ? 48 : 26,
        opacity,
        transform: `translateY(${interpolate(enter, [0, 1], [32, 0])}px)`,
      }}
    >
      <div style={{ flex: 1, textAlign: isLandscape ? "left" : "center" }}>
        <div
          style={{
            fontSize: 16,
            fontWeight: 700,
            color: theme.emerald,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            marginBottom: 10,
          }}
        >
          Real-Time Workspace
        </div>
        <h2
          style={{
            margin: 0,
            fontSize: bodyFontSize + 2,
            fontWeight: 800,
            lineHeight: 1.14,
            letterSpacing: "-0.025em",
            color: "#FFFFFF",
          }}
        >
          {benefit}
        </h2>

        <div
          style={{
            marginTop: 22,
            display: "flex",
            flexWrap: "wrap",
            justifyContent: isLandscape ? "flex-start" : "center",
            gap: 12,
          }}
        >
          {pills.map((p) => {
            const pOp = interpolate(frame - p.delay, [0, 10], [0, 1], clamp);
            const pY = interpolate(frame - p.delay, [0, 10], [14, 0], clamp);
            return (
              <div
                key={p.label}
                style={{
                  opacity: pOp,
                  transform: `translateY(${pY}px)`,
                  padding: "10px 18px",
                  borderRadius: 12,
                  backgroundColor: "rgba(255,255,255,0.06)",
                  border: `1px solid ${accent}44`,
                  fontSize: 19,
                  fontWeight: 600,
                  color: theme.ink,
                }}
              >
                {p.label}
              </div>
            );
          })}
        </div>
      </div>

      <BrowserWindow
        src="shots/room-collab.png"
        title="Realtime Yjs Sync · Editor"
        accent={accent}
        maxWidth={shotMaxW}
        maxHeight={shotMaxH}
        objectPosition="center center"
        scale={interpolate(frame, [0, 225], [1.0, 1.03], clamp)}
      />
    </div>
  );
};

const ProofBeat: React.FC<{
  proof: string;
  accent: string;
  isLandscape: boolean;
  shotMaxW: number;
  shotMaxH: number;
  proofFontSize: number;
}> = ({ proof, accent, isLandscape, shotMaxW, shotMaxH, proofFontSize }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const enter = spring({ frame, fps, config: { damping: 16, stiffness: 150 } });
  const fadeOut = interpolate(frame, [78, 90], [1, 0], clamp);
  const opacity = interpolate(frame, [0, 10], [0, 1], clamp) * fadeOut;

  const langCount = Math.round(interpolate(frame, [4, 34], [1, 60], clamp));
  const snapCount = Math.round(interpolate(frame, [6, 38], [1, 100], clamp));

  return (
    <div
      style={{
        width: "100%",
        display: "flex",
        flexDirection: isLandscape ? "row" : "column",
        alignItems: "center",
        justifyContent: "center",
        gap: isLandscape ? 44 : 24,
        opacity,
        transform: `translateY(${interpolate(enter, [0, 1], [28, 0])}px)`,
      }}
    >
      <div style={{ flex: 1, textAlign: isLandscape ? "left" : "center" }}>
        <div
          style={{
            fontSize: 16,
            fontWeight: 700,
            color: accent,
            letterSpacing: "0.08em",
            textTransform: "uppercase",
            marginBottom: 10,
          }}
        >
          Built for Speed & Security
        </div>
        <h2
          style={{
            margin: 0,
            fontSize: proofFontSize,
            fontWeight: 800,
            lineHeight: 1.15,
            color: "#FFFFFF",
          }}
        >
          {proof}
        </h2>

        <div
          style={{
            marginTop: 24,
            display: "grid",
            gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
            gap: 14,
          }}
        >
          {[
            { val: `${langCount}+`, lbl: "Languages" },
            { val: "ML-KEM", lbl: "PQ Encrypted" },
            { val: `${snapCount}`, lbl: "Snapshots / Room" },
          ].map((stat) => (
            <div
              key={stat.lbl}
              style={{
                padding: "16px 12px",
                borderRadius: 14,
                backgroundColor: "rgba(255,255,255,0.05)",
                border: "1px solid rgba(255,255,255,0.12)",
                textAlign: "center",
              }}
            >
              <div
                style={{
                  fontSize: 32,
                  fontWeight: 800,
                  color: accent,
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {stat.val}
              </div>
              <div style={{ fontSize: 15, color: theme.muted, marginTop: 4 }}>
                {stat.lbl}
              </div>
            </div>
          ))}
        </div>
      </div>

      <BrowserWindow
        src="shots/room-history.png"
        title="Encrypted Version History"
        accent={accent}
        maxWidth={shotMaxW}
        maxHeight={Math.min(shotMaxH, 460)}
        scale={interpolate(frame, [0, 90], [1.0, 1.05], clamp)}
      />
    </div>
  );
};

const CtaBeat: React.FC<{
  v: Variant;
  hookFontSize: number;
  isLandscape: boolean;
}> = ({ v, hookFontSize, isLandscape }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({
    frame,
    fps,
    config: { damping: 14, stiffness: 150, mass: 0.7 },
  });
  const btnPop = spring({
    frame: frame - 8,
    fps,
    config: { damping: 12, stiffness: 160 },
  });

  return (
    <div
      style={{
        width: "100%",
        maxWidth: isLandscape ? 1100 : 880,
        textAlign: "center",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        gap: 24,
        opacity: interpolate(frame, [0, 8], [0, 1], clamp),
        transform: `scale(${interpolate(pop, [0, 1], [0.92, 1])})`,
      }}
    >
      <BrandIcon size={82} accent={v.accent} />

      <h2
        style={{
          margin: 0,
          fontSize: hookFontSize - 4,
          fontWeight: 850,
          lineHeight: 1.08,
          letterSpacing: "-0.03em",
          color: "#FFFFFF",
        }}
      >
        {v.hook}
      </h2>

      <p
        style={{
          margin: 0,
          fontSize: 28,
          color: theme.muted,
          maxWidth: 720,
          lineHeight: 1.35,
        }}
      >
        {v.benefit}
      </p>

      <div
        style={{
          marginTop: 8,
          transform: `scale(${interpolate(btnPop, [0, 1], [0.85, 1])})`,
          opacity: interpolate(btnPop, [0, 1], [0, 1], clamp),
          backgroundColor: v.accent,
          color: "#0A0A0A",
          fontSize: 34,
          fontWeight: 800,
          padding: "24px 48px",
          borderRadius: theme.radius,
          boxShadow: `0 0 42px ${v.accent}66`,
          letterSpacing: "-0.01em",
        }}
      >
        {v.cta} →
      </div>

      <div
        style={{
          fontFamily: theme.monoFamily,
          fontSize: 20,
          color: theme.muted,
          opacity: 0.9,
        }}
      >
        code-collab-woad.vercel.app
      </div>
    </div>
  );
};
