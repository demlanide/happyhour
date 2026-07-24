export type DealInput = {
  description: string;
  /** Days of week the deal runs, 0 = Sunday … 6 = Saturday */
  days: number[];
  allDay: boolean;
  /** "HH:MM" 24h, null when allDay */
  start: string | null;
  /** "HH:MM" 24h, null when allDay or untilClose */
  end: string | null;
  untilClose: boolean;
};

export type Deal = DealInput & { id: string; venueId: string };

export type VenueInput = {
  name: string;
  address: string;
  lat: number;
  lng: number;
  tags: string[];
  priceLevel: number; // 1..3
  photoUrl: string | null;
  deals: DealInput[];
  nickname: string;
  deviceId: string;
};

export type Venue = {
  id: string;
  name: string;
  address: string;
  /** City display name derived from the address (drives the /[city] SEO pages). */
  city: string | null;
  lat: number;
  lng: number;
  tags: string[];
  priceLevel: number;
  photoUrl: string | null;
  rating: number | null;
  /** Direct link to the venue's (happy hour) menu, when known. */
  menuUrl: string | null;
  websiteUrl: string | null;
  addedBy: string;
  addedByImage: string | null;
  createdAt: string;
  deals: Deal[];
  likeCount: number;
  reportCount: number;
  likedByMe: boolean;
  reportedByMe: boolean;
  /** true when this venue was added from the requesting device */
  mine: boolean;
};
