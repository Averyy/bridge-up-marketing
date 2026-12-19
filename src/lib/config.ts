// API configuration - centralized URLs for all API calls
export const API_BASE_URL = process.env.NEXT_PUBLIC_API_BASE_URL || "https://api.bridgeup.app";
export const WS_URL = process.env.NEXT_PUBLIC_WS_URL || "wss://api.bridgeup.app/ws";

// Canonical site origin. www is the permanent primary domain (apex bridgeup.app
// redirects to it) — see CLAUDE.md. Single source of truth for metadataBase,
// sitemap, robots, and absolute URLs in JSON-LD.
export const SITE_URL = "https://www.bridgeup.app";

// App Store listing for the iOS app.
export const APP_STORE_ID = "6557082394";
export const APP_STORE_URL = `https://apps.apple.com/ca/app/bridge-up/id${APP_STORE_ID}`;

export const ANDROID_BETA_URL = "https://groups.google.com/g/bridgeup-android-beta/about";

// The St. Lawrence Seaway Management Corporation's contact page (its feedback form has a
// "Bridges" subject covering both Niagara/Welland and the Montréal South Shore). Bridge Up
// doesn't operate any bridge, so bridge/infrastructure reports are pointed here instead of
// at our support inbox. The French page lives on the Seaway's French domain — the "/fr/"
// path on the English domain redirects back to English. There is no Spanish version.
const SEAWAY_CONTACT_URL_EN = "https://greatlakes-seaway.com/en/contact-us/";
const SEAWAY_CONTACT_URL_FR = "https://grandslacs-voiemaritime.com/fr/nous-joindre/";

export function seawayContactUrl(locale: string): string {
  return locale === "fr" ? SEAWAY_CONTACT_URL_FR : SEAWAY_CONTACT_URL_EN;
}
