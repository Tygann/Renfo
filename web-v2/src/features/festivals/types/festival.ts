export interface FestivalApiRecord {
  id: string | number;
  slug?: string;
  x?: string;
  zip?: string;
  city?: string;
  name?: string;
  email?: string;
  phone?: string;
  state?: string;
  status?: string;
  address?: string;
  dateEnd?: string;
  placeId?: string;
  tickets?: string;
  timeEnd?: string;
  website?: string;
  youtube?: string;
  facebook?: string;
  latitude?: number | string | null;
  modified?: string;
  dateBegin?: string;
  instagram?: string;
  longitude?: number | string | null;
  timeBegin?: string;
  attendance?: string | number;
  description?: string;
  established?: string | number;
  abbreviation?: string;
  logoKey?: string;
  mapKey?: string;
  campKey?: string;
  discontinued?: boolean | string | number | null;
  lostAndFound?: string;
}

export type FestivalFeedState = "live" | "stale";
export type FestivalStatus =
  | "active"
  | "upcoming"
  | "inactive"
  | "discontinued"
  | "unknown";

export interface FestivalFeedMetadata {
  dataState: FestivalFeedState;
  dataSource: string;
  staleAsOf: string;
  lastModified: string;
  etag: string;
}

export interface Festival {
  id: string;
  numericId: number | null;
  slug: string | null;
  routeKey: string;
  name: string;
  city: string;
  stateCode: string;
  stateName: string;
  subtitle: string;
  status: FestivalStatus;
  statusLabel: string;
  address: string;
  zip: string;
  description: string;
  website: string;
  tickets: string;
  lostAndFound: string;
  email: string;
  phone: string;
  facebook: string;
  instagram: string;
  x: string;
  youtube: string;
  attendance: string | number | null;
  established: string | number | null;
  abbreviation: string;
  logoUrl: string | null;
  mapUrl: string | null;
  campUrl: string | null;
  placeId: string | null;
  lat: number | null;
  lng: number | null;
  hasCoordinates: boolean;
  dateBegin: string;
  dateEnd: string;
  timeBegin: string;
  timeEnd: string;
  daysUntilStart: number | null;
  startMonth: number | null;
  modified: string;
  searchableText: string;
  discontinued: boolean;
}

export interface FestivalFeedPayload {
  festivals: Festival[];
  metadata: FestivalFeedMetadata;
}
