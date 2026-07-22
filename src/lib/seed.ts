import type { DealInput } from "./types";

export type SeedVenue = {
  name: string;
  address: string;
  lat: number;
  lng: number;
  tags: string[];
  priceLevel: number;
  rating: number | null;
  deals: DealInput[];
};

const deal = (
  description: string,
  days: number[],
  start: string | null,
  end: string | null,
  opts: { allDay?: boolean; untilClose?: boolean } = {}
): DealInput => ({
  description,
  days,
  start,
  end,
  allDay: opts.allDay ?? false,
  untilClose: opts.untilClose ?? false,
});

/** Sample venues around Toronto so the app isn't empty on first run. */
export const SEED_VENUES: SeedVenue[] = [
  {
    name: "Lula Lounge",
    address: "1585 Dundas St W, Toronto",
    lat: 43.6497,
    lng: -79.4266,
    tags: ["Live Music", "Dance", "Dinner"],
    priceLevel: 3,
    rating: 4.1,
    deals: [deal("$79 dinner prix fixe", [5], null, null, { allDay: true })],
  },
  {
    name: "Molkagtez Mexican Cuisine",
    address: "1500 Queen St W, Toronto",
    lat: 43.6389,
    lng: -79.4425,
    tags: ["Tacos", "Cocktails", "Casual"],
    priceLevel: 2,
    rating: 4.8,
    deals: [
      deal(
        "$3 off Appetizers, $12 Selected Cocktails, $5 Tequila Jose Cuervo shots",
        [5],
        "22:00",
        null,
        { untilClose: true }
      ),
    ],
  },
  {
    name: "Snakes & Lattes Annex",
    address: "600 Bloor St W, Toronto",
    lat: 43.6645,
    lng: -79.4144,
    tags: ["Arcade", "Casual", "Beer"],
    priceLevel: 2,
    rating: 4.4,
    deals: [
      deal(
        "$8 (1 oz) or $10 (2 oz) for your choice of Beefeater Gin, Olmeca Tequila, Absolut Vodka",
        [5, 6, 0],
        null,
        null,
        { allDay: true }
      ),
    ],
  },
  {
    name: "Hapa Toronto",
    address: "602 King St W, Toronto",
    lat: 43.6447,
    lng: -79.4,
    tags: ["Sushi", "Oysters", "Beer"],
    priceLevel: 2,
    rating: 4.4,
    deals: [
      deal(
        "$2 East Coast oysters & tapas, $6 Hapa House Lager, $6.50 Sapporo, $6.50 Wine",
        [3, 4, 5],
        "17:00",
        "19:00"
      ),
      deal("Late night: $2 oysters & $6 lagers", [5, 6], "22:00", null, { untilClose: true }),
    ],
  },
  {
    name: "Madison Avenue Pub",
    address: "14 Madison Ave, Toronto",
    lat: 43.6673,
    lng: -79.4032,
    tags: ["Bar", "Sports", "Wings"],
    priceLevel: 2,
    rating: 3.9,
    deals: [deal("Half-price wings & $5 domestic pints", [1, 2, 3, 4], "16:00", "19:00")],
  },
  {
    name: "Bar Raval",
    address: "505 College St, Toronto",
    lat: 43.6551,
    lng: -79.411,
    tags: ["Cocktails", "Upscale", "Intimate"],
    priceLevel: 3,
    rating: 4.6,
    deals: [deal("$9 vermouth cocktails & $2.50 pintxos", [0, 1, 2, 3, 4, 5, 6], "15:00", "18:00")],
  },
  {
    name: "Sneaky Dee's",
    address: "431 College St, Toronto",
    lat: 43.6565,
    lng: -79.4067,
    tags: ["Dive Bar", "Tacos", "Old School"],
    priceLevel: 1,
    rating: 4.2,
    deals: [
      deal("$5.50 King cans & half-price nachos", [0, 1, 2, 3, 4], "21:00", null, {
        untilClose: true,
      }),
    ],
  },
  {
    name: "The Rex Hotel Jazz Bar",
    address: "194 Queen St W, Toronto",
    lat: 43.6503,
    lng: -79.3889,
    tags: ["Live Music", "Old School", "Beer"],
    priceLevel: 2,
    rating: 4.5,
    deals: [deal("$6 pints during afternoon sets", [6, 0], "15:00", "18:00")],
  },
  {
    name: "El Rey Mezcal Bar",
    address: "2A Kensington Ave, Toronto",
    lat: 43.6534,
    lng: -79.4008,
    tags: ["Cocktails", "Tacos", "Intimate"],
    priceLevel: 2,
    rating: 4.4,
    deals: [deal("$8 mezcal margaritas & $3 tostadas", [0, 1, 2, 3, 4], "17:00", "20:00")],
  },
  {
    name: "Duke of York",
    address: "39 Prince Arthur Ave, Toronto",
    lat: 43.6685,
    lng: -79.3957,
    tags: ["Bar", "Casual", "Beer"],
    priceLevel: 2,
    rating: 4.3,
    deals: [
      deal("$6 select pints & half-price appetizers", [0, 1, 2, 3, 4, 5, 6], "14:00", null, {
        untilClose: true,
      }),
    ],
  },
  {
    name: "Free Times Cafe",
    address: "320 College St, Toronto",
    lat: 43.6575,
    lng: -79.4029,
    tags: ["Brunch", "Breakfast", "Live Music"],
    priceLevel: 2,
    rating: 4.2,
    deals: [deal("Weekend brunch buffet $22.95, kids half price", [6, 0], "10:00", "14:00")],
  },
  {
    name: "Kasa Moto",
    address: "115 Yorkville Ave, Toronto",
    lat: 43.6709,
    lng: -79.3933,
    tags: ["Sushi", "Upscale", "Cocktails"],
    priceLevel: 3,
    rating: 4.3,
    deals: [deal("$4 sake bombs & half-price maki", [2, 3, 4, 5], "17:00", "19:00")],
  },
];
