import React from "react";
import { Composition } from "remotion";
import { AdTemplate } from "./AdTemplate";
import { ASPECTS } from "./aspects";
import { AdProps, AdPropsSchema } from "./schema";
import { theme } from "./theme";

const defaultVariant = {
  id: "hook_01",
  hook: "Still screen-sharing code on calls?",
  benefit: "Edit together with live cursors, chat & instant run.",
  proof: "60+ Languages · Yjs CRDT · Post-Quantum Encrypted",
  cta: "Code together live — free",
  accent: "#FACC15",
  bg: "#0A0A0A",
};

export const RemotionRoot: React.FC = () => {
  const defaultAspect = "9x16" as const;
  const { w, h } = ASPECTS[defaultAspect];

  return (
    <Composition
      id="AdTemplate"
      component={AdTemplate}
      durationInFrames={theme.durationInSeconds * theme.fps}
      fps={theme.fps}
      width={w}
      height={h}
      schema={AdPropsSchema}
      defaultProps={{
        v: defaultVariant,
        aspect: defaultAspect,
      }}
      calculateMetadata={({ props }: { props: AdProps }) => {
        const a = ASPECTS[props.aspect ?? "9x16"];
        return {
          width: a.w,
          height: a.h,
        };
      }}
    />
  );
};
