"use client";

import { useEffect } from "react";

export function CanalRuntime({ stage }: { stage: boolean }) {
  useEffect(() => {
    if (stage) {
      void import("./engine/early.js");
      void import("./engine/home.js");
    }
    void import("./engine/site.js");
  }, [stage]);
  return null;
}
