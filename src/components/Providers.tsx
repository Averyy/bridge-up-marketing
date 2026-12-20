"use client";

import { ReactNode, useMemo } from "react";
import { BridgeNames, groupBridgesByRegion } from "@/lib/bridges";
import { DataContext, useDataInternal } from "@/lib/useData";

export function Providers({ names, children }: { names?: BridgeNames; children: ReactNode }): React.ReactElement {
  const data = useDataInternal();
  const bridges = useMemo(
    () => names ? data.bridges.map((b) => ({ ...b, name: names.bridges[b.id] ?? b.name, region: names.regions[b.regionId] ?? b.region })) : data.bridges,
    [data.bridges, names]
  );
  const regions = useMemo(() => (names ? groupBridgesByRegion(bridges) : data.regions), [bridges, data.regions, names]);

  return (
    <DataContext.Provider value={{ ...data, bridges, regions }}>
      {children}
    </DataContext.Provider>
  );
}
