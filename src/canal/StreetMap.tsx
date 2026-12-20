"use client";

import { Suspense } from "react";
import { Geist, Geist_Mono } from "next/font/google";
import { Providers } from "@/components/Providers";
import type { BridgeNames } from "@/lib/bridges";
import { BridgesMapContent } from "@/app/[locale]/bridges/BridgesContent";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export function StreetMap({ loading, names }: { loading: string; names?: BridgeNames }) {
  return (
    <Providers names={names}>
      <div className={`${geistSans.variable} ${geistMono.variable} ${geistSans.className} surface-dark absolute inset-0 bg-[var(--dark-bg)]`}>
        <Suspense
          fallback={
            <div className="w-full h-full bg-[#0a0a0a] flex items-center justify-center">
              <div className="text-white/60">{loading}</div>
            </div>
          }
        >
          <BridgesMapContent />
        </Suspense>
      </div>
    </Providers>
  );
}
