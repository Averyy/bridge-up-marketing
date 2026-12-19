"use client";

import { useEffect } from "react";

export function CanalRuntime({ stage, early = false }: { stage: boolean; early?: boolean }) {
  useEffect(() => {
    if (stage || early) void import("./engine/early.js");
    if (stage || (early && /[?&]stage(&|=|$)/.test(location.search))) void import("./engine/home.js");
    void import("./engine/site.js");
  }, [stage, early]);
  return null;
}
