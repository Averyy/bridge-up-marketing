"use client";

import { useEffect } from "react";

export function CanalRuntime({ stage }: { stage: boolean }) {
  useEffect(() => {
    let live = true;
    (async () => {
      if (stage) await import("./engine/early.js");
      if (!live) return;
      const site = import("./engine/site.js");
      if (stage) await import("./engine/home.js");
      await site;
    })();
    return () => {
      live = false;
    };
  }, [stage]);
  return null;
}
