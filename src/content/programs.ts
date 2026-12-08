/**
 * Built-in program content: today's program-page copy, edited to the
 * glossary (spec §13.3) and plain language. Used until the v2 Sanity
 * dataset has program documents (slice 2.6 seeds their shells; editors
 * fill them). English only; Sanity carries translations.
 */

export const PROGRAM_KEYS = ["servingHope", "sharingHope", "educationHope", "wellnessHope", "outdoorHope", "internationalHope"] as const;
export type ProgramKey = (typeof PROGRAM_KEYS)[number];
/** The original site's order on the Programs index (serving and sharing share a photo, so they sit apart). */
export const PROGRAM_INDEX_ORDER: readonly ProgramKey[] = ["servingHope", "educationHope", "wellnessHope", "sharingHope", "outdoorHope", "internationalHope"];
export type NeedKey = "food" | "health" | "education" | "outdoors";

type Photo = { src: string; alt: string; width: number; height: number; /** CSS object-position when cropped. */ position?: string };

export type ProgramContent = {
  key: ProgramKey;
  name: string;
  summary: string;
  about: string[];
  audience: string | null;
  schedule: string | null;
  /** The program page's hero. */
  image: Photo;
  gallery: Photo[];
  /** The card photo on Home (the original resource tiles). */
  tile: Photo;
  /** The wide photo behind the program's card on the Programs index. */
  banner: Photo;
  /** One line under the name on the Programs index. */
  caption: string;
  /** Where it happens, when it has one place. */
  address: string | null;
  participantNeed: NeedKey | null;
};

/* The original site's photos for each program, at their real sizes. */
const photo = (src: string, width: number, height: number, alt = ""): Photo => ({ src: `/v2/${src}.webp`, alt, width, height });
const series = (name: string, prefix: string, sizes: [number, number][], from = 1) =>
  sizes.map(([w, h], i) => photo(`${prefix}${i + 1}`, w, h, `${name} photo ${i + from}`));
const same = (n: number, w: number, h: number) => Array.from({ length: n }, (): [number, number] => [w, h]);

const SH_BANNER = photo("serve/SH-Banner2", 6000, 4000, "Volunteers serving meals at a Serving Hope event");

export const FALLBACK_PROGRAMS: readonly ProgramContent[] = [
  {
    key: "servingHope",
    name: "Serving Hope",
    summary: "Hot, home-cooked meals served with dignity to neighbors in need across Dallas–Fort Worth.",
    about: [
      "Serving Hope is a volunteer-driven program that brings fresh, home-cooked meals to people who need them across the Dallas–Fort Worth area.",
      "Every fourth Friday and Saturday, volunteers gather to cook, package and serve hot meals to people experiencing homelessness, veterans, seniors, nursing home residents, students and families who need support.",
      "Events also offer free haircuts, showers and clothing. It's more than food: we serve dignity, compassion and connection.",
    ],
    audience: "Anyone who needs a meal. Food is given out at our events, and no sign-up is needed.",
    schedule: "Every fourth Friday and Saturday of the month, 2627 South Ervay, Dallas.",
    image: photo("serve/SH-Banner", 6000, 4000, "Volunteers serving hot meals"),
    gallery: series("Serving Hope", "servingHope/Carousel-", same(9, 6000, 4000)),
    tile: photo("servingHope/SH-ResourceTile", 6000, 4000),
    banner: SH_BANNER,
    caption: "Every meal served. Every smile shared. Together.",
    address: "2627 South Ervay, Dallas, TX",
    participantNeed: "food",
  },
  {
    key: "sharingHope",
    name: "Sharing Hope",
    summary: "Surplus food and supplies passed on to more than fifty partner nonprofits across North Texas.",
    about: [
      "Sharing Hope turns donated and surplus food into community impact. We distribute meals, hygiene kits and essential supplies to shelters, missions and other nonprofits across North Texas.",
      "Partnering with more than fifty organizations multiplies what every donation can do. It reduces food waste and makes sure each meal reaches the hands of the people who need it most.",
    ],
    audience: "Nonprofits, shelters and outreach centers serving families facing food insecurity.",
    schedule: null,
    image: photo("sharingHope/SH-ResourceTile", 6000, 4000, "Boxes of donated food ready to share"),
    gallery: [photo("serve/SH-Banner2", 6000, 4000, "Volunteers sorting donated food")],
    tile: photo("sharingHope/SH-ResourceTile", 6000, 4000),
    banner: SH_BANNER,
    caption: "Extending love beyond borders.",
    address: "2627 South Ervay, Dallas, TX",
    participantNeed: null,
  },
  {
    key: "educationHope",
    name: "Education for Hope",
    summary: "Free tutoring and mentorship that help students grow in reading, writing and test preparation.",
    about: [
      "Education for Hope offers free virtual tutoring and mentorship through the TSOH ILA Tutoring Program, with help in reading, writing, literacy and standardized test preparation.",
      "We also support cosmetology students and offer more than 15 work-study, internship and volunteer roles for students and professionals, including federal work-study positions with the University of Texas at Dallas.",
    ],
    audience: "Students who want extra help with reading and writing, and students looking for work experience.",
    schedule: null,
    image: photo("serve/EH-Banner", 3264, 2448, "A student working with a tutor"),
    gallery: series("Education for Hope", "educationHope/Carousel-", [
      [800, 588],
      [1284, 947],
      [1284, 1703],
      [1284, 783],
      [1125, 1102],
      [1284, 1703],
      [960, 720],
      [630, 630],
      [720, 720],
      [1080, 1080],
    ]),
    tile: photo("educationHope/EH-ResourceTile", 400, 400),
    banner: { ...photo("serve/EH-Banner", 3264, 2448, "Education for Hope students and mentors outside the Source Institute"), position: "50% 80%" },
    caption: "Empowering through mentorship.",
    address: null,
    participantNeed: "education",
  },
  {
    key: "wellnessHope",
    name: "Wellness of Hope",
    summary: "Holistic wellness treatments at free or reduced cost for people who couldn't otherwise afford them.",
    about: [
      "Wellness of Hope offers holistic treatments, such as fire cupping and lymphatic drainage, at free or reduced cost.",
      "It serves low-income individuals, seniors, teachers, first responders and families. We also offer free makeovers to people living with HIV/AIDS, to help restore confidence.",
    ],
    audience: "Low-income individuals, seniors, teachers, first responders and families.",
    schedule: null,
    image: photo("serve/WH-Banner", 1024, 712, "A wellness treatment room"),
    gallery: [
      ...series("Wellness of Hope", "wellnessHope/Wellness-", [
        [2048, 1365],
        [2048, 1365],
        [800, 800],
      ]),
      photo("wellnessHope/WH-ResourceTile", 768, 594, "Wellness of Hope photo 4"),
    ],
    tile: photo("wellnessHope/WH-ResourceTile", 768, 594),
    banner: photo("serve/WH-Banner", 1024, 712, "A wellness treatment"),
    caption: "Healing body and spirit.",
    address: "1108 W Parker Rd, Plano, TX",
    participantNeed: "health",
  },
  {
    key: "outdoorHope",
    name: "Hope for the Outdoors",
    summary: "Camping, fishing and outdoor skills for youth and families who may never have explored nature.",
    about: [
      "Hope for the Outdoors gives people, especially from urban backgrounds, a safe and welcoming way to experience nature.",
      "Led by Wesley Stone, a retired wildlife biologist, the program teaches camping, fishing, hunting, survival skills and care for the environment.",
    ],
    audience: "Youth and families, especially those new to the outdoors.",
    schedule: null,
    image: photo("outdoorHope/OH-Carousel-1", 960, 720, "Families at an outdoor program"),
    gallery: series("Hope for the Outdoors", "outdoorHope/OH-Carousel-", [
      [960, 720],
      [960, 720],
      [828, 1792],
      [540, 720],
      [720, 540],
    ]),
    tile: photo("outdoorHope/OH-ResourceTile", 750, 563),
    banner: photo("serve/OH-Banner", 650, 432, "An outdoor camping trip"),
    caption: "Connecting people to nature and purpose.",
    address: null,
    participantNeed: "outdoors",
  },
  {
    key: "internationalHope",
    name: "Hope Beyond Borders",
    summary: "Partnerships abroad that bring education, wellness and relief to communities in need.",
    about: [
      "Hope Beyond Borders carries our mission beyond the United States.",
      "With partners abroad, we support vocational students with scholarships and tools, offer beauty and wellness services, and help with community outreach such as food distribution.",
    ],
    audience: null,
    schedule: null,
    image: photo("serve/IH-Banner", 1024, 768, "A community event abroad"),
    gallery: [
      ...series("Hope Beyond Borders", "internationalHope/southeastasia/Carousel-", [
        [1408, 1392],
        [2048, 1536],
        [960, 720],
        [1707, 2560],
        [756, 1008],
        [720, 960],
        [1280, 720],
        [600, 600],
      ]),
      ...series("Hope Beyond Borders", "internationalHope/nicaragua/Carousel-", same(5, 1600, 1600), 9),
    ],
    tile: photo("internationalHope/IH-ResourceTile", 640, 960),
    banner: photo("serve/IH-Banner", 1024, 768, "A community event abroad"),
    caption: "Global compassion in action.",
    address: null,
    participantNeed: null,
  },
];
