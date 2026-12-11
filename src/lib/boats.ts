// Boat/Vessel API types and utilities
import { API_BASE_URL } from "./config";

export interface VesselPosition {
  lat: number;
  lon: number;
}

export interface VesselDimensions {
  length: number;
  width: number;
}

export interface VesselApiData {
  mmsi: number;
  name: string | null;
  type_name: string;
  type_category: string;
  position: VesselPosition;
  heading: number | null;
  course: number;
  speed_knots: number;
  destination: string | null;
  dimensions: VesselDimensions | null;
  last_seen: string;
  source: string;
  region: string;
}

export interface BoatsApiResponse {
  last_updated: string;
  vessel_count: number;
  status: {
    udp: Record<string, { active: boolean; last_message: string }>;
    aishub: {
      ok: boolean;
      last_poll: string;
      last_error: string | null;
      failure_count: number;
    };
  };
  vessels: VesselApiData[];
}

// Normalized vessel for component usage
export interface Vessel {
  mmsi: number;
  name: string;
  typeCategory: string;
  typeName: string;
  lat: number;
  lng: number;
  heading: number | null;
  course: number;
  speedKnots: number;
  destination: string | null;
  dimensions: VesselDimensions | null;
  lastSeen: string;
  region: string;
  source: string;
  emoji: string;
}

// Vessel type categories to emoji mapping
// Categories from API: "Cargo", "Tanker", "Passenger", "Pleasure Craft", "Sailing", "Tug", etc.
export function getVesselEmoji(typeCategory: string): string {
  const category = typeCategory.toLowerCase();

  // Sailing vessels
  if (category.includes("sail")) {
    return "⛵";
  }

  // Passenger vessels (ferry, cruise, etc.)
  if (category.includes("passenger") || category.includes("ferry") || category.includes("cruise")) {
    return "⛴️";
  }

  // Tankers
  if (category.includes("tanker")) {
    return "🛳️";
  }

  // Cargo vessels (cargo, bulk carrier, container, freighter)
  if (
    category.includes("cargo") ||
    category.includes("bulk") ||
    category.includes("container") ||
    category.includes("freighter")
  ) {
    return "🚢";
  }

  // Small motorized vessels (tugs, pleasure craft, workboats, fishing)
  // This is the default/fallback
  return "🛥️";
}

// AISHub terms (https://www.aishub.net/terms §3.5): wherever the public can see AISHub
// data, show "Data: AISHub contributors" linked to https://www.aishub.net, near the data.
// It's a licence credit, so the text stays verbatim (untranslated) in every locale.
// The backend tags these vessels with source "aishub" (our own receivers are "udp:<name>").
export const AISHUB_ATTRIBUTION = {
  text: "Data: AISHub contributors",
  url: "https://www.aishub.net",
} as const;

export function isAisHubSource(source: string): boolean {
  return source === "aishub" || source.startsWith("aishub:");
}

// Parse vessels from API response
export function parseVesselsFromApi(data: BoatsApiResponse): Vessel[] {
  return data.vessels.map((vessel) => ({
    mmsi: vessel.mmsi,
    name: vessel.name || `Vessel ${vessel.mmsi}`,
    typeCategory: vessel.type_category,
    typeName: vessel.type_name,
    lat: vessel.position.lat,
    lng: vessel.position.lon,
    heading: vessel.heading,
    course: vessel.course,
    speedKnots: vessel.speed_knots,
    destination: vessel.destination,
    dimensions: vessel.dimensions,
    lastSeen: vessel.last_seen,
    region: vessel.region,
    source: vessel.source.replace(/^udp:/, ""),
    emoji: getVesselEmoji(vessel.type_category),
  }));
}

// Fetch all vessels from the API
export async function fetchVessels(): Promise<Vessel[]> {
  const response = await fetch(`${API_BASE_URL}/boats`, {
    cache: "no-store", // Always fetch fresh data - client-side polling handles refresh
  });

  if (!response.ok) {
    throw new Error(`Failed to fetch vessels: ${response.status}`);
  }

  const data: BoatsApiResponse = await response.json();
  return parseVesselsFromApi(data);
}

// Format speed for display, in the page's language (t = the "bridges" namespace).
// "Stationary" below 0.1 kn, as in the app's speed text (0.5 kn is only the
// map marker's moving/stationary threshold).
export function formatSpeed(
  speedKnots: number,
  t: (key: string, params?: Record<string, string | number>) => string,
  locale: string
): string {
  if (speedKnots < 0.1) {
    return t("vesselStationary");
  }
  const speed = speedKnots.toLocaleString(locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return t("vesselKnots", { speed });
}

// Name of the source a vessel's position came from, as the iOS app shows it
// (VesselInfoGenerator.formatSource). Our own receivers arrive as "udp:udp1",
// "udp:udp2"… (parsed to "udp1"…) and read "Antenna 1", "Antenna 2"; any other
// udp receiver is just "Antenna". Other sources are shown as sent.
export function formatVesselSource(
  source: string,
  t: (key: string, params?: Record<string, string | number>) => string
): string {
  const numbered = /^udp(\d+)$/.exec(source);
  if (numbered) return t("vesselAntennaNumber", { number: Number(numbered[1]) });
  if (source.startsWith("udp")) return t("vesselAntenna");
  return source;
}

// Format vessel dimensions for display
export function formatDimensions(dimensions: VesselDimensions | null): string | null {
  if (!dimensions) return null;
  return `${dimensions.length}m × ${dimensions.width}m`;
}
