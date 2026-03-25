import { apiFetch } from "@/lib/api/client";
import {
  mapFestivalRecord,
  readFestivalFeedMetadata,
} from "@/features/festivals/lib/festivalMappers";
import type {
  FestivalApiRecord,
  FestivalFeedPayload,
} from "@/features/festivals/types/festival";

export async function getFestivals(): Promise<FestivalFeedPayload> {
  const response = await apiFetch("/festivals");
  const payload = (await response.json()) as unknown;

  if (!Array.isArray(payload)) {
    throw new Error("Festival feed payload must be an array.");
  }

  const now = new Date();

  return {
    festivals: payload.map((entry) => mapFestivalRecord(entry as FestivalApiRecord, now)),
    metadata: readFestivalFeedMetadata(response),
  };
}
