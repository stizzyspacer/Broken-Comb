// Static barber & service registry. Edit this file whenever staff, prices, or
// deposit amounts change — no other code needs to change.
//
// squareTeamMemberId  -> Square Dashboard > Team > (barber) > copy Team Member ID
//                        (also returned by GET /v2/team-members or the
//                        Bookings "team-member-booking-profiles" endpoint)
// squareServiceVariationId -> Square Dashboard > Items > (service) > the
//                        service's ITEM_VARIATION id from the Catalog API
//
// priceCents / depositCents are both in US cents. Set depositCents to 0 to
// make a service "pay in shop" (the widget skips the card step entirely).

export const LOCATION_TIMEZONE = "America/New_York";

export const BARBERS = [
  {
    id: "barber-1",
    name: "REPLACE_WITH_BARBER_NAME_1",
    squareTeamMemberId: "REPLACE_WITH_SQUARE_TEAM_MEMBER_ID_1",
    email: "REPLACE_WITH_BARBER_1_EMAIL@example.com",
  },
  {
    id: "barber-2",
    name: "REPLACE_WITH_BARBER_NAME_2",
    squareTeamMemberId: "REPLACE_WITH_SQUARE_TEAM_MEMBER_ID_2",
    email: "REPLACE_WITH_BARBER_2_EMAIL@example.com",
  },
  {
    id: "barber-3",
    name: "REPLACE_WITH_BARBER_NAME_3",
    squareTeamMemberId: "REPLACE_WITH_SQUARE_TEAM_MEMBER_ID_3",
    email: "REPLACE_WITH_BARBER_3_EMAIL@example.com",
  },
  {
    id: "barber-4",
    name: "REPLACE_WITH_BARBER_NAME_4",
    squareTeamMemberId: "REPLACE_WITH_SQUARE_TEAM_MEMBER_ID_4",
    email: "REPLACE_WITH_BARBER_4_EMAIL@example.com",
  },
];

export const SERVICES = [
  { id: "buzz-cut", name: "Buzz Cut", note: "One guard, all over", priceCents: 1800, depositCents: 500, durationMinutes: 20, squareServiceVariationId: "REPLACE_WITH_SQUARE_VARIATION_ID_BUZZ_CUT" },
  { id: "classic-haircut", name: "Classic Haircut", note: "Scissor or clipper, your call", priceCents: 2200, depositCents: 500, durationMinutes: 30, squareServiceVariationId: "REPLACE_WITH_SQUARE_VARIATION_ID_CLASSIC_HAIRCUT" },
  { id: "skin-fade", name: "Skin Fade", note: "Tight blend, sharp finish", priceCents: 2800, depositCents: 500, durationMinutes: 35, squareServiceVariationId: "REPLACE_WITH_SQUARE_VARIATION_ID_SKIN_FADE" },
  { id: "beard-trim", name: "Beard Trim & Line-Up", priceCents: 1500, depositCents: 0, durationMinutes: 15, squareServiceVariationId: "REPLACE_WITH_SQUARE_VARIATION_ID_BEARD_TRIM" },
  { id: "hot-towel-shave", name: "Hot Towel Shave", note: "Straight razor, old-school", priceCents: 3000, depositCents: 500, durationMinutes: 30, squareServiceVariationId: "REPLACE_WITH_SQUARE_VARIATION_ID_HOT_TOWEL_SHAVE" },
  { id: "head-shave", name: "Head Shave", priceCents: 2500, depositCents: 500, durationMinutes: 25, squareServiceVariationId: "REPLACE_WITH_SQUARE_VARIATION_ID_HEAD_SHAVE" },
  { id: "cut-shave-combo", name: "Cut & Shave Combo", priceCents: 4500, depositCents: 1000, durationMinutes: 55, squareServiceVariationId: "REPLACE_WITH_SQUARE_VARIATION_ID_CUT_SHAVE_COMBO" },
  { id: "kids-cut", name: "Kids Cut", note: "12 and under", priceCents: 1600, depositCents: 0, durationMinutes: 20, squareServiceVariationId: "REPLACE_WITH_SQUARE_VARIATION_ID_KIDS_CUT" },
  { id: "senior-cut", name: "Senior Cut", note: "65 and up", priceCents: 1800, depositCents: 0, durationMinutes: 25, squareServiceVariationId: "REPLACE_WITH_SQUARE_VARIATION_ID_SENIOR_CUT" },
];

export function findBarber(id) {
  return BARBERS.find((b) => b.id === id);
}

export function findService(id) {
  return SERVICES.find((s) => s.id === id);
}
