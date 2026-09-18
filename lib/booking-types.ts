import type { ServiceType } from "@/lib/database.types";

// Shared types for the public booking flow (moved out of app/page.tsx so the
// flow can be mounted per business at /b/[slug]).

export type Lang = "en" | "ne";

// A family member added alongside the primary booker — same session/slot,
// their own birth details, own client + booking record. Shares the primary's
// phone/location (a phone number is never treated as identifying one person).
export interface FamilyMember {
  name: string;
  birthDate: string;
  birthTime: string;
  birthPlace: string;
  gender: string;
}

export interface BookingData {
  service: ServiceType | null;
  date: Date | null;
  startTime: string | null;      // business-tz HH:mm — stored in DB
  dbDate: string | null;         // business-tz yyyy-MM-dd — stored in DB
  localStartTime: string | null; // User's local HH:mm — display only
  userTz: string;                // User's detected/selected timezone
  durationMinutes: number;
  amount: number;
  name: string;
  phone: string;
  birthDate: string;
  birthTime: string;
  birthPlace: string;
  gender: string;
  currentLocation: string;
  clientTimezone: string;        // client's own IANA zone (from their country / chosen zone)
  country: string;
  notes: string;
  familyMembers: FamilyMember[];
}

export const INITIAL_BOOKING: BookingData = {
  service: null,
  date: null,
  startTime: null,
  dbDate: null,
  localStartTime: null,
  userTz: "UTC",
  durationMinutes: 60,
  amount: 0,
  name: "",
  phone: "",
  birthDate: "",
  birthTime: "",
  birthPlace: "",
  gender: "",
  currentLocation: "",
  clientTimezone: "Asia/Kathmandu",
  country: "Nepal",
  notes: "",
  familyMembers: [],
};
