import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export const CAMPUS_TIME_ZONE = "Asia/Kolkata";

export function formatDate(dateString: string | Date, options?: Intl.DateTimeFormatOptions) {
  const date = typeof dateString === "string" ? new Date(dateString) : dateString;
  if (isNaN(date.getTime())) return "Invalid date";
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone: CAMPUS_TIME_ZONE,
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    ...options,
  }).format(date);
  return options?.timeZoneName ? formatted : `${formatted} IST`;
}

export function formatShortDate(dateString: string | Date) {
  const date = typeof dateString === "string" ? new Date(dateString) : dateString;
  if (isNaN(date.getTime())) return "Invalid date";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: CAMPUS_TIME_ZONE,
    month: "short",
    day: "numeric",
  }).format(date);
}

export function formatTime(dateString: string | Date) {
  const date = typeof dateString === "string" ? new Date(dateString) : dateString;
  if (isNaN(date.getTime())) return "";
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone: CAMPUS_TIME_ZONE,
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
  return `${formatted} IST`;
}

/** Formats an ISO date string as YYYY-MM-DDTHH:mm in IST for <input type="datetime-local">. */
export function formatDateTimeForInput(isoString: string | null | undefined): string {
  if (!isoString) return "";
  const date = new Date(isoString);
  if (isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: CAMPUS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value || "00";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}`;
}

/**
 * Normalizes a datetime-local string (without timezone offset) as IST (+05:30)
 * so Vercel UTC servers do not misinterpret campus local times as UTC.
 */
export function normalizeISTDateTimeInput(value: string | null | undefined): string | null {
  if (!value || value.trim() === "") return null;
  const trimmed = value.trim();
  const hasOffset = /([zZ]|[+-]\d{2}:?\d{2})$/.test(trimmed);
  const candidate = hasOffset ? trimmed : `${trimmed}+05:30`;
  const parsed = new Date(candidate);
  if (isNaN(parsed.getTime())) return trimmed;
  return parsed.toISOString();
}

/** Strips embedded <!--cc_*:{...}--> metadata comments stored in DB text fields. */
export function stripHtmlCommentMeta(text: string | null | undefined): string {
  if (!text) return '';
  return text.replace(/<!--cc_[^:]*:[\s\S]*?-->/g, '').trim();
}

export function slugify(text: string): string {
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^\w\-]+/g, "")
    .replace(/\-\-+/g, "-")
    .replace(/^-+/, "")
    .replace(/-+$/, "");
}

/** Returns current UTC ISO timestamp (computed in server utilities cleanly). */
export function getServerNowIso(): string {
  return new Date().toISOString();
}
