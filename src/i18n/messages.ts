import { notFound } from "next/navigation";
import type en from "../../messages/en.json";
import { locales, type Locale } from "./routing";

export const isLocale = (value: string): value is Locale => (locales as readonly string[]).includes(value);

export async function loadMessages(locale: string): Promise<typeof en> {
  if (!isLocale(locale)) notFound();
  return (await import(`../../messages/${locale}.json`)).default;
}
