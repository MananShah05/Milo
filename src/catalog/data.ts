// Fictional demo listings for Discover: movies, events, dining, stores and streaming.
// Plain data and helpers only (no React), shared by the pages, the price rules and the server checks.
import { EVENT } from "@/venue/model";

export type CityId = "mumbai" | "navi-mumbai" | "delhi-ncr" | "bengaluru" | "pune" | "hyderabad" | "chennai" | "kolkata";
export interface City {
  id: CityId;
  name: string;
  areas: [string, string, string, string];
  /** Arena, theatre and open ground used by this city's demo events. */
  halls: [[string, string], [string, string], [string, string]];
}
export const CITIES: City[] = [
  { id: "mumbai", name: "Mumbai", areas: ["Lower Parel", "Bandra West", "Andheri West", "Powai"], halls: [["Seaface Dome", "Worli"], ["Kala Mandap Theatre", "Bandra West"], ["Harbour Line Grounds", "Lower Parel"]] },
  { id: "navi-mumbai", name: "Navi Mumbai", areas: ["Vashi", "Belapur", "Kharghar", "Nerul"], halls: [["Sagarika Arena", "Nerul"], ["Palm Court Playhouse", "Vashi"], ["Kharghar Hills Ground", "Kharghar"]] },
  { id: "delhi-ncr", name: "Delhi NCR", areas: ["Connaught Place", "Saket", "Gurugram Sector 29", "Noida Sector 18"], halls: [["Aravalli Stadium", "Gurugram"], ["Rajdhani Rangshala", "Connaught Place"], ["Qila Lawns", "Saket"]] },
  { id: "bengaluru", name: "Bengaluru", areas: ["Indiranagar", "Koramangala", "Whitefield", "Jayanagar"], halls: [["Garden City Arena", "Whitefield"], ["Ranga Sabha", "Jayanagar"], ["Lakeside Greens", "Koramangala"]] },
  { id: "pune", name: "Pune", areas: ["Koregaon Park", "Baner", "Viman Nagar", "Kothrud"], halls: [["Sahyadri Bowl", "Baner"], ["Peshwa Kala Kendra", "Kothrud"], ["Riverside Maidan", "Koregaon Park"]] },
  { id: "hyderabad", name: "Hyderabad", areas: ["Banjara Hills", "HITEC City", "Gachibowli", "Secunderabad"], halls: [["Deccan Dome", "Gachibowli"], ["Nizam Rangmanch", "Banjara Hills"], ["Lakeview Grounds", "Secunderabad"]] },
  { id: "chennai", name: "Chennai", areas: ["T. Nagar", "Adyar", "Velachery", "Anna Nagar"], halls: [["Marina Pavilion", "Adyar"], ["Sangeetha Sabha Hall", "T. Nagar"], ["Coromandel Grounds", "Velachery"]] },
  { id: "kolkata", name: "Kolkata", areas: ["Park Street", "Salt Lake", "Ballygunge", "New Town"], halls: [["Hooghly Stadium", "Salt Lake"], ["Rabindra Mancha Studio", "Ballygunge"], ["Maidan East Lawns", "Park Street"]] },
];
export const CITY_BY_ID = Object.fromEntries(CITIES.map((c) => [c.id, c])) as Record<CityId, City>;
export const isCity = (v: unknown): v is CityId => typeof v === "string" && v in CITY_BY_ID;
const ALL: CityId[] = CITIES.map((c) => c.id);

export type Kind = "movie" | "event" | "dining" | "store" | "stream";
export type Category = "movies" | "concerts" | "comedy" | "plays" | "festivals" | "sports" | "activities" | "attractions" | "dining" | "stores" | "stream";
export const CATEGORIES: { id: Category; label: string }[] = [
  { id: "movies", label: "Movies" },
  { id: "concerts", label: "Concerts" },
  { id: "comedy", label: "Comedy" },
  { id: "plays", label: "Plays" },
  { id: "festivals", label: "Festivals" },
  { id: "sports", label: "Sports" },
  { id: "activities", label: "Activities" },
  { id: "attractions", label: "Attractions" },
  { id: "dining", label: "Dining" },
  { id: "stores", label: "Stores" },
  { id: "stream", label: "Stream" },
];
export const CATEGORY_LABEL = Object.fromEntries(CATEGORIES.map((c) => [c.id, c.label])) as Record<Category, string>;

interface Base {
  id: string;
  category: Category;
  title: string;
  tagline: string;
  about: string;
  cities: CityId[];
  languages: string[];
  rating: number;
  votes: number;
  /** Colour angle of the generated poster. */
  hue: number;
  people: string[];
  tags: string[];
  age: string;
}
export type Format = "2D" | "3D" | "IMAX 2D";
export interface Movie extends Base {
  kind: "movie";
  status: "now" | "upcoming";
  /** Days until release, for upcoming titles. */
  inDays?: number;
  runtime: number;
  formats: Format[];
}
export interface Tier {
  id: string;
  name: string;
  price: number;
  note?: string;
  soldOut?: boolean;
}
export interface EventListing extends Base {
  kind: "event";
  /** 0 arena, 1 theatre, 2 open ground of the chosen city; or the listing's own place name. */
  hall: 0 | 1 | 2 | string;
  /** Days from today on which it runs. */
  days: number[];
  time: string;
  /** Entry slots for activities and attractions; replaces the single start time. */
  slots?: string[];
  duration: number;
  tiers: Tier[];
  /** The original 3D concert, booked on its own page. */
  concert?: true;
}
export interface Offer {
  id: string;
  title: string;
  pct: number;
  cap: number;
  minBill: number;
}
export interface Dining extends Base {
  kind: "dining";
  costForTwo: number;
  pureVeg: boolean;
  menu: { section: string; items: [name: string, price: number, veg: boolean][] }[];
  slots: string[];
  offers: Offer[];
}
export interface Deal {
  id: string;
  title: string;
  pay: number;
  worth: number;
  terms: string;
  validDays: number;
  /** Vouchers released per city each month; leave out when the deal has no limit. */
  stock?: number;
}
export interface Store extends Base {
  kind: "store";
  deals: Deal[];
}
export interface Stream extends Base {
  kind: "stream";
  rent: number;
  buy: number;
  runtime: number;
  year: number;
}
export type Listing = Movie | EventListing | Dining | Store | Stream;

export const CONCERT_ID = "encore-concert";
const LUNCH = ["12:30", "13:15", "14:00"];
const DINNER = ["19:00", "19:45", "20:30", "21:15", "22:00"];

export const LISTINGS: Listing[] = [
  // ---------- Movies ----------
  { id: "mv-monsoon-signal", kind: "movie", category: "movies", status: "now", title: "Monsoon Signal", tagline: "One missed train. One night to fix it.", about: "A railway signal operator races through a flooded city to stop a collision only she knows is coming.", cities: ALL, languages: ["Hindi", "Marathi"], rating: 4.5, votes: 18400, hue: 215, people: ["Meher Kulkarni", "Dev Anand Rao", "Dir. Ishita Bose"], tags: ["Thriller", "Drama"], age: "UA 13+", runtime: 132, formats: ["2D", "IMAX 2D"] },
  { id: "mv-kaapi-chaos", kind: "movie", category: "movies", status: "now", title: "Kaapi & Chaos", tagline: "Three cousins. One filter coffee empire.", about: "A family café is left to three cousins who agree on nothing except the decoction.", cities: ALL, languages: ["Tamil", "Telugu", "Hindi"], rating: 4.2, votes: 9600, hue: 35, people: ["Arul Venkat", "Nithya Raman", "Dir. S. Karthikeyan"], tags: ["Comedy", "Family"], age: "U", runtime: 118, formats: ["2D"] },
  { id: "mv-orbit-chaiwala", kind: "movie", category: "movies", status: "now", title: "Orbit Chaiwala", tagline: "The first tea stall in low Earth orbit.", about: "A stowaway tea seller becomes the unlikely heart of a struggling space station crew.", cities: ALL, languages: ["Hindi", "Telugu", "English"], rating: 4.6, votes: 22100, hue: 275, people: ["Kabir Sandhu", "Lavanya Iyer", "Dir. Rohan Mathew"], tags: ["Sci-fi", "Comedy"], age: "UA 7+", runtime: 141, formats: ["2D", "3D", "IMAX 2D"] },
  { id: "mv-paper-boats", kind: "movie", category: "movies", status: "now", title: "Paper Boats of Kochi", tagline: "Some letters take thirty years to arrive.", about: "A retired ferry captain follows a bundle of undelivered letters across the backwaters.", cities: ["mumbai", "navi-mumbai", "bengaluru", "chennai", "hyderabad", "pune"], languages: ["Malayalam", "English"], rating: 4.7, votes: 5300, hue: 165, people: ["Thomas Kurian", "Anjali Menon Pillai", "Dir. Reema Joseph"], tags: ["Drama"], age: "U", runtime: 126, formats: ["2D"] },
  { id: "mv-dilli-drift", kind: "movie", category: "movies", status: "now", title: "Dilli Drift", tagline: "Old city. New engine.", about: "A cab driver with a racing past is pulled into one last run through the lanes of the old city.", cities: ALL, languages: ["Hindi", "Punjabi"], rating: 3.9, votes: 14800, hue: 5, people: ["Armaan Gill", "Zoya Qureshi", "Dir. Vikram Sethi"], tags: ["Action"], age: "UA 16+", runtime: 149, formats: ["2D", "3D"] },
  { id: "mv-last-local", kind: "movie", category: "movies", status: "now", title: "The Last Local", tagline: "12:40 AM. Everyone has somewhere to be.", about: "Six strangers share the final suburban train of the night, and one long delay.", cities: ["mumbai", "navi-mumbai", "pune", "delhi-ncr", "kolkata"], languages: ["Marathi", "Hindi", "Bengali"], rating: 4.4, votes: 7200, hue: 245, people: ["Sayali Deshpande", "Omkar Jadhav", "Dir. Nikhil Sawant"], tags: ["Drama", "Indie"], age: "UA 13+", runtime: 109, formats: ["2D"] },
  { id: "mv-sector-seven", kind: "movie", category: "movies", status: "upcoming", inDays: 9, title: "Saat Samundar, Sector 7", tagline: "A paper kite that wanted the sea.", about: "An animated adventure about a kite that escapes a rooftop and crosses a city to reach the ocean.", cities: ALL, languages: ["Hindi", "Tamil", "Bengali", "English"], rating: 0, votes: 0, hue: 190, people: ["Voices: Tara Sen, Bunty Arora", "Dir. Pallavi Nair"], tags: ["Animation", "Family"], age: "U", runtime: 98, formats: ["2D", "3D"] },
  { id: "mv-rangrez", kind: "movie", category: "movies", status: "upcoming", inDays: 23, title: "Rangrez Returns", tagline: "The dyer of Jaipur has one colour left.", about: "A period drama about a master dyer asked to recreate a colour that was lost for a century.", cities: ALL, languages: ["Hindi", "Kannada"], rating: 0, votes: 0, hue: 330, people: ["Yash Rathore", "Gauri Shekhawat", "Dir. Madhav Joshi"], tags: ["Period", "Drama"], age: "UA 13+", runtime: 155, formats: ["2D", "IMAX 2D"] },

  // ---------- Events ----------
  { id: CONCERT_ID, kind: "event", category: "concerts", concert: true, title: `${EVENT.artist} — ${EVENT.tour}`, tagline: "Arena night with a 3D venue map, live sales and travel planner.", about: "The original Milo arena show: check your view in 3D, book by section and plan the trip home.", cities: ["navi-mumbai", "mumbai", "pune"], languages: ["Hindi", "English"], rating: 4.8, votes: 12600, hue: 168, people: [EVENT.artist], tags: ["Pop", "Arena", "3D venue map"], age: "5+ (under 16 with an adult)", hall: EVENT.venue, days: [], time: "19:30", duration: 195, tiers: [{ id: "any", name: "By section", price: 1800 }] },
  { id: "ev-indie-tide", kind: "event", category: "concerts", title: "Indie Tide Sessions", tagline: "Four bands, one sunset stage.", about: "An evening of independent bands from across the coast, with a short acoustic set between acts.", cities: ["mumbai", "bengaluru", "pune", "hyderabad"], languages: ["Hindi", "English", "Kannada"], rating: 4.5, votes: 3100, hue: 195, people: ["The Salt Pans", "Laal Mitti Collective", "Neon Rickshaw"], tags: ["Indie", "Live band"], age: "16+", hall: 2, days: [4, 11, 18], time: "18:00", duration: 240, tiers: [{ id: "ga", name: "General", price: 899 }, { id: "front", name: "Front zone", price: 1799, note: "Standing, closest to stage" }, { id: "lounge", name: "Lounge deck", price: 3499, note: "Raised deck with seating", soldOut: true }] },
  { id: "ev-raag-rewind", kind: "event", category: "concerts", title: "Raag Rewind with Ustad Farhan Qadri", tagline: "Classical evening, sarod and tabla.", about: "A seated recital of evening raags followed by a short conversation with the artists.", cities: ["delhi-ncr", "kolkata", "chennai", "pune"], languages: ["Hindi", "Bengali"], rating: 4.9, votes: 1400, hue: 28, people: ["Ustad Farhan Qadri", "Pt. Subir Chatterjee"], tags: ["Classical", "Seated"], age: "8+", hall: 1, days: [6, 13], time: "19:00", duration: 150, tiers: [{ id: "balcony", name: "Balcony", price: 600 }, { id: "stalls", name: "Stalls", price: 1200 }, { id: "front", name: "Front rows", price: 2500 }] },
  { id: "ev-tanvi-rao", kind: "event", category: "comedy", title: "Tanvi Rao: Reply All", tagline: "A stand-up hour about office emails.", about: "Tanvi Rao's new hour on group chats, appraisals and the one colleague who replies to everyone.", cities: ["mumbai", "navi-mumbai", "bengaluru", "delhi-ncr", "hyderabad"], languages: ["English", "Hindi"], rating: 4.6, votes: 5200, hue: 300, people: ["Tanvi Rao"], tags: ["Stand-up"], age: "18+", hall: 1, days: [2, 3, 9, 10], time: "20:00", duration: 80, tiers: [{ id: "std", name: "Standard", price: 499 }, { id: "prem", name: "Premium rows", price: 999 }] },
  { id: "ev-open-mic", kind: "event", category: "comedy", title: "Kadak Open Mic Night", tagline: "Ten new comics, five minutes each.", about: "A friendly open mic with a headline closing set. Line-up changes every night.", cities: ["pune", "chennai", "kolkata", "bengaluru", "navi-mumbai"], languages: ["Hindi", "English", "Marathi", "Tamil", "Bengali"], rating: 4.1, votes: 890, hue: 50, people: ["Imran Kazi (host)"], tags: ["Open mic"], age: "16+", hall: 1, days: [1, 5, 8, 12], time: "20:30", duration: 100, tiers: [{ id: "std", name: "Entry", price: 249 }] },
  { id: "ev-typewriter", kind: "event", category: "plays", title: "The Typewriter of Lal Bazaar", tagline: "A newsroom mystery in two acts.", about: "In 1974 a night editor finds tomorrow's headlines already typed. A stage thriller with live foley.", cities: ["kolkata", "mumbai", "delhi-ncr", "pune"], languages: ["Bengali", "Hindi", "English"], rating: 4.7, votes: 760, hue: 20, people: ["Aparna Ghoshal", "Rudra Sinha", "Dir. Mohan Kapadia"], tags: ["Theatre", "Mystery"], age: "12+", hall: 1, days: [3, 4, 10, 11], time: "19:30", duration: 135, tiers: [{ id: "rear", name: "Rear stalls", price: 400 }, { id: "mid", name: "Centre stalls", price: 750 }, { id: "front", name: "Front stalls", price: 1100 }] },
  { id: "ev-ajji", kind: "event", category: "plays", title: "Ajji's Wi-Fi Password", tagline: "A family comedy for all ages.", about: "Grandmother changes the Wi-Fi password and nobody gets it back until dinner is eaten together.", cities: ["bengaluru", "chennai", "hyderabad", "navi-mumbai"], languages: ["Kannada", "Tamil", "Telugu", "Marathi"], rating: 4.4, votes: 540, hue: 140, people: ["Sharada Hegde", "The Verandah Players"], tags: ["Theatre", "Family"], age: "6+", hall: 1, days: [5, 6, 12], time: "18:30", duration: 110, tiers: [{ id: "std", name: "Standard", price: 350 }, { id: "front", name: "Front rows", price: 650 }] },
  { id: "ev-kite-kebab", kind: "event", category: "festivals", title: "Kite & Kebab Festival", tagline: "Rooftop kites, 40 food stalls, live folk.", about: "A weekend food and kite festival with regional stalls, a kids' kite workshop and evening folk music.", cities: ["delhi-ncr", "hyderabad", "pune", "mumbai"], languages: ["Hindi", "English"], rating: 4.3, votes: 2800, hue: 15, people: ["Folk stage: Manganiyar Mehfil"], tags: ["Food", "Family", "Weekend"], age: "All ages (under 5 free)", hall: 2, days: [3, 4, 10, 11], time: "12:00", duration: 600, tiers: [{ id: "day", name: "Day pass", price: 399 }, { id: "taste", name: "Day pass + tasting coupons", price: 899, note: "Includes ₹500 of stall coupons" }] },
  { id: "ev-lit-lanterns", kind: "event", category: "festivals", title: "Lanterns & Letters Lit Fest", tagline: "Authors, translators and late-night readings.", about: "Two days of talks, translation workshops and lantern-lit poetry readings. Entry to day talks is free.", cities: ["kolkata", "chennai", "bengaluru", "navi-mumbai"], languages: ["English", "Bengali", "Tamil", "Kannada"], rating: 4.6, votes: 930, hue: 55, people: ["40+ speakers"], tags: ["Books", "Free entry"], age: "All ages", hall: 2, days: [7, 8, 14], time: "10:00", duration: 600, tiers: [{ id: "free", name: "Day talks", price: 0, note: "Free, registration needed" }, { id: "eve", name: "Evening readings", price: 300 }] },
  { id: "ev-coastal-t20", kind: "event", category: "sports", title: "Coastal T20: Mariners vs Pioneers", tagline: "League night under lights.", about: "A league-stage T20 between the Harbour Mariners and the Sahyadri Pioneers. Fictional league, real noise.", cities: ["mumbai", "navi-mumbai", "pune", "chennai"], languages: ["English", "Hindi"], rating: 4.5, votes: 6400, hue: 150, people: ["Harbour Mariners", "Sahyadri Pioneers"], tags: ["Cricket", "T20"], age: "All ages (ticket needed from age 3)", hall: 0, days: [5, 12, 19], time: "19:30", duration: 210, tiers: [{ id: "east", name: "East stand", price: 750 }, { id: "pav", name: "Pavilion", price: 1800 }, { id: "box", name: "Corporate box seat", price: 5500, soldOut: true }] },
  { id: "ev-city-derby", kind: "event", category: "sports", title: "Garden City FC vs Capital United", tagline: "Football derby, family stand open.", about: "A top-of-table football fixture with a dedicated alcohol-free family stand.", cities: ["bengaluru", "delhi-ncr", "kolkata", "hyderabad"], languages: ["English"], rating: 4.2, votes: 2100, hue: 120, people: ["Garden City FC", "Capital United"], tags: ["Football"], age: "All ages", hall: 0, days: [6, 20], time: "17:00", duration: 120, tiers: [{ id: "family", name: "Family stand", price: 300 }, { id: "side", name: "Sideline", price: 700 }, { id: "club", name: "Club level", price: 1500 }] },
  { id: "ev-kayak", kind: "event", category: "activities", title: "Sunrise Kayak & Mangrove Trail", tagline: "Guided two-hour paddle for beginners.", about: "A guided sunrise paddle through quiet creeks with a naturalist. Life jackets and a short lesson included.", cities: ["navi-mumbai", "mumbai", "chennai", "kolkata"], languages: ["English", "Hindi"], rating: 4.8, votes: 640, hue: 180, people: ["Guide: Creekside Paddle Club"], tags: ["Outdoors", "Beginner friendly"], age: "12+ (swimmers only)", hall: "Creekside Jetty", days: [1, 2, 3, 6, 7, 8, 9], time: "06:30", slots: ["06:30", "08:45"], duration: 120, tiers: [{ id: "single", name: "Single kayak", price: 1200 }, { id: "double", name: "Seat in a double kayak", price: 900 }] },
  { id: "ev-pottery", kind: "event", category: "activities", title: "Wheel & Clay Pottery Workshop", tagline: "Throw your first bowl in two hours.", about: "A small-batch studio class on the wheel. Your piece is glazed, fired and ready to collect in ten days.", cities: ["bengaluru", "pune", "delhi-ncr", "hyderabad", "mumbai"], languages: ["English", "Hindi"], rating: 4.7, votes: 410, hue: 25, people: ["Studio Mitti"], tags: ["Workshop", "Indoors"], age: "10+", hall: "Studio Mitti", days: [1, 2, 4, 5, 8, 9, 11], time: "11:00", slots: ["11:00", "15:00", "18:00"], duration: 120, tiers: [{ id: "solo", name: "One wheel", price: 1500 }, { id: "pair", name: "Shared wheel (per person)", price: 1100 }] },
  { id: "ev-skydeck", kind: "event", category: "attractions", title: "SkyDeck 52 Observatory", tagline: "City views from the 52nd floor.", about: "An open-air viewing deck with a glass floor section and a short film on how the city grew.", cities: ["mumbai", "delhi-ncr", "bengaluru", "hyderabad", "kolkata"], languages: ["English", "Hindi"], rating: 4.4, votes: 8700, hue: 230, people: [], tags: ["Views", "Timed entry"], age: "All ages (under 3 free)", hall: "SkyDeck 52", days: [0, 1, 2, 3, 4, 5, 6, 7], time: "10:00", slots: ["10:00", "13:00", "16:00", "18:30"], duration: 60, tiers: [{ id: "child", name: "Child (3–12)", price: 350 }, { id: "adult", name: "Adult", price: 600 }, { id: "sunset", name: "Sunset fast-track", price: 1100, note: "Skip the entry queue at any slot" }] },
  { id: "ev-illusion", kind: "event", category: "attractions", title: "Museum of Light & Illusion", tagline: "40 rooms that fool your eyes.", about: "Interactive rooms of mirrors, light and perspective tricks. Allow about ninety minutes.", cities: ["pune", "chennai", "navi-mumbai", "bengaluru", "delhi-ncr"], languages: ["English", "Hindi"], rating: 4.3, votes: 3900, hue: 285, people: [], tags: ["Indoors", "Family"], age: "All ages", hall: "Museum of Light & Illusion", days: [0, 1, 2, 3, 4, 5, 6, 7], time: "11:00", slots: ["11:00", "14:00", "17:00"], duration: 90, tiers: [{ id: "child", name: "Child (3–12)", price: 300 }, { id: "adult", name: "Adult", price: 550 }] },

  // ---------- Dining ----------
  { id: "dn-saffron", kind: "dining", category: "dining", title: "Saffron Courtyard", tagline: "North Indian · Mughlai", about: "Slow-cooked curries, tandoor breads and a courtyard that stays open late.", cities: ["delhi-ncr", "mumbai", "pune", "hyderabad", "kolkata"], languages: [], rating: 4.5, votes: 3200, hue: 30, people: [], tags: ["North Indian", "Mughlai", "Courtyard seating"], age: "Family friendly", costForTwo: 1800, pureVeg: false, slots: [...LUNCH, ...DINNER], offers: [{ id: "flat15", title: "15% off the total bill", pct: 15, cap: 400, minBill: 1200 }], menu: [{ section: "Starters", items: [["Paneer tikka", 380, true], ["Galouti kebab", 520, false], ["Dahi ke sholay", 320, true]] }, { section: "Mains", items: [["Dal makhani", 360, true], ["Butter chicken", 540, false], ["Nalli nihari", 720, false]] }, { section: "Breads & desserts", items: [["Garlic naan", 90, true], ["Shahi tukda", 260, true]] }] },
  { id: "dn-kokum", kind: "dining", category: "dining", title: "Kokum & Kari", tagline: "Coastal · Seafood", about: "A Konkan and Malabar kitchen with a daily catch board and solkadhi on the house.", cities: ["mumbai", "navi-mumbai", "pune", "bengaluru", "chennai"], languages: [], rating: 4.6, votes: 2100, hue: 350, people: [], tags: ["Coastal", "Seafood", "Malvani"], age: "Family friendly", costForTwo: 1500, pureVeg: false, slots: [...LUNCH, ...DINNER], offers: [{ id: "lunch20", title: "20% off bills above ₹1,500", pct: 20, cap: 500, minBill: 1500 }], menu: [{ section: "Small plates", items: [["Bombil fry", 360, false], ["Kothimbir vadi", 220, true], ["Prawn koliwada", 440, false]] }, { section: "Mains", items: [["Surmai thali", 620, false], ["Kaju usal with bhakri", 380, true], ["Malabar fish curry", 560, false]] }, { section: "To finish", items: [["Solkadhi", 90, true], ["Tender coconut payasam", 210, true]] }] },
  { id: "dn-filter", kind: "dining", category: "dining", title: "Filter Kaapi Canteen", tagline: "South Indian · Pure veg", about: "Steel tumblers, ghee podi idli and dosas made to order from seven in the morning.", cities: ["bengaluru", "chennai", "hyderabad", "navi-mumbai", "mumbai", "pune"], languages: [], rating: 4.4, votes: 5400, hue: 45, people: [], tags: ["South Indian", "Pure veg", "Breakfast"], age: "Family friendly", costForTwo: 500, pureVeg: true, slots: ["08:00", "09:00", ...LUNCH, "19:00", "20:00"], offers: [{ id: "combo10", title: "10% off bills above ₹400", pct: 10, cap: 100, minBill: 400 }], menu: [{ section: "Tiffin", items: [["Ghee podi idli", 140, true], ["Benne masala dosa", 180, true], ["Medu vada (2)", 110, true]] }, { section: "Meals", items: [["Banana leaf meals", 260, true], ["Bisi bele bath", 190, true]] }, { section: "Drinks", items: [["Filter kaapi", 60, true], ["Rose milk", 90, true]] }] },
  { id: "dn-wok", kind: "dining", category: "dining", title: "Wok Junction", tagline: "Pan-Asian · Dim sum", about: "Open-kitchen woks, hand-pleated dim sum and a build-your-own noodle bowl.", cities: ["mumbai", "delhi-ncr", "bengaluru", "kolkata", "hyderabad"], languages: [], rating: 4.2, votes: 2700, hue: 0, people: [], tags: ["Pan-Asian", "Dim sum", "Noodles"], age: "Family friendly", costForTwo: 1400, pureVeg: false, slots: [...LUNCH, ...DINNER], offers: [{ id: "dimsum", title: "15% off bills above ₹1,000", pct: 15, cap: 300, minBill: 1000 }], menu: [{ section: "Dim sum", items: [["Crystal veg dumpling", 320, true], ["Chicken siu mai", 360, false], ["Chilli oil wontons", 340, false]] }, { section: "Wok", items: [["Burnt garlic noodles", 380, true], ["Kung pao tofu", 420, true], ["Black pepper prawns", 620, false]] }] },
  { id: "dn-olive", kind: "dining", category: "dining", title: "Olive Lantern", tagline: "Mediterranean · Wood-fired", about: "Mezze platters, wood-fired flatbreads and a terrace lit with brass lanterns.", cities: ["pune", "mumbai", "delhi-ncr", "bengaluru", "chennai"], languages: [], rating: 4.7, votes: 1800, hue: 100, people: [], tags: ["Mediterranean", "Terrace", "Date night"], age: "Under 12 welcome until 8 PM", costForTwo: 2600, pureVeg: false, slots: DINNER, offers: [{ id: "early", title: "25% off bills above ₹2,500", pct: 25, cap: 800, minBill: 2500 }], menu: [{ section: "Mezze", items: [["Hummus trio", 420, true], ["Charred halloumi", 520, true], ["Lamb kofta", 640, false]] }, { section: "From the oven", items: [["Za'atar flatbread", 380, true], ["Harissa chicken", 780, false], ["Baked sea bass", 1150, false]] }] },
  { id: "dn-biryani", kind: "dining", category: "dining", title: "Midnight Biryani Co.", tagline: "Biryani · Kebabs · Open late", about: "Dum biryani in sealed handis, charcoal kebabs and double-ka-meetha, served until 1 AM.", cities: ["hyderabad", "kolkata", "chennai", "navi-mumbai", "delhi-ncr"], languages: [], rating: 4.3, votes: 6100, hue: 60, people: [], tags: ["Biryani", "Hyderabadi", "Late night"], age: "Family friendly", costForTwo: 900, pureVeg: false, slots: [...DINNER, "23:00"], offers: [{ id: "handi", title: "10% off bills above ₹800", pct: 10, cap: 200, minBill: 800 }], menu: [{ section: "Biryani", items: [["Chicken dum biryani", 380, false], ["Mutton dum biryani", 520, false], ["Subz biryani", 300, true]] }, { section: "Kebabs & sweets", items: [["Pathar ka gosht", 460, false], ["Paneer shashlik", 340, true], ["Double ka meetha", 160, true]] }] },
  { id: "dn-thali", kind: "dining", category: "dining", title: "Ghar Jaisa Thali House", tagline: "Gujarati · Rajasthani · Pure veg", about: "Unlimited seasonal thali with rotating farsan, served the way home kitchens do.", cities: ["pune", "mumbai", "navi-mumbai", "kolkata", "bengaluru", "delhi-ncr"], languages: [], rating: 4.5, votes: 4300, hue: 75, people: [], tags: ["Thali", "Gujarati", "Pure veg"], age: "Family friendly", costForTwo: 800, pureVeg: true, slots: [...LUNCH, "19:30", "20:30"], offers: [{ id: "family", title: "10% off bills above ₹1,200", pct: 10, cap: 250, minBill: 1200 }], menu: [{ section: "Thali", items: [["Unlimited thali", 420, true], ["Mini thali", 280, true]] }, { section: "Extras", items: [["Aamras (seasonal)", 120, true], ["Masala chaas", 60, true]] }] },

  // ---------- Stores ----------
  { id: "st-threadbare", kind: "store", category: "stores", title: "Threadbare Studio", tagline: "Handloom apparel", about: "Cotton and linen everyday wear from small weaving clusters. Vouchers work in store only.", cities: ["mumbai", "delhi-ncr", "bengaluru", "pune", "kolkata"], languages: [], rating: 4.4, votes: 920, hue: 255, people: [], tags: ["Fashion", "Handloom"], age: "", deals: [{ id: "v1000", stock: 60, title: "₹1,000 voucher", pay: 799, worth: 1000, terms: "One voucher per bill. Not valid on sale items.", validDays: 60 }, { id: "v2500", title: "₹2,500 voucher", pay: 1899, worth: 2500, terms: "One voucher per bill. Not valid on sale items.", validDays: 60 }] },
  { id: "st-pixel", kind: "store", category: "stores", title: "Pixel Bazaar", tagline: "Gadgets and accessories", about: "Headphones, chargers and phone repairs with a same-day counter.", cities: ["hyderabad", "bengaluru", "chennai", "navi-mumbai", "delhi-ncr"], languages: [], rating: 4.1, votes: 1500, hue: 205, people: [], tags: ["Electronics", "Repairs"], age: "", deals: [{ id: "acc500", stock: 40, title: "₹500 off accessories", pay: 99, worth: 500, terms: "Minimum bill ₹2,000 on accessories.", validDays: 30 }, { id: "screen", title: "Screen guard + fitting", pay: 249, worth: 600, terms: "Tempered glass for listed phone models only.", validDays: 45 }] },
  { id: "st-glow", kind: "store", category: "stores", title: "Glow Theory Salon", tagline: "Hair and skin", about: "A neighbourhood salon for cuts, colour and express facials. Book your slot at the counter.", cities: ["mumbai", "navi-mumbai", "pune", "chennai", "kolkata", "hyderabad"], languages: [], rating: 4.6, votes: 2300, hue: 320, people: [], tags: ["Salon", "Wellness"], age: "", deals: [{ id: "cut", title: "Haircut + wash", pay: 399, worth: 700, terms: "Valid Monday to Thursday.", validDays: 30 }, { id: "facial", stock: 25, title: "Express facial", pay: 899, worth: 1500, terms: "Patch test advised. One per person.", validDays: 45 }] },
  { id: "st-bookmark", kind: "store", category: "stores", title: "Bookmark & Brew", tagline: "Bookshop café", about: "Independent bookshop with a reading room and a short coffee menu.", cities: ["kolkata", "bengaluru", "delhi-ncr", "pune", "chennai"], languages: [], rating: 4.8, votes: 780, hue: 40, people: [], tags: ["Books", "Café"], age: "", deals: [{ id: "book500", title: "₹500 book voucher", pay: 425, worth: 500, terms: "Valid on books and stationery.", validDays: 90 }, { id: "brew", stock: 50, title: "Two coffees + a slice", pay: 299, worth: 480, terms: "Dine-in only.", validDays: 30 }] },
  { id: "st-sole", kind: "store", category: "stores", title: "SoleSprint", tagline: "Running and sports gear", about: "Gait analysis, running shoes and weekend group runs from the store.", cities: ["bengaluru", "mumbai", "hyderabad", "delhi-ncr", "navi-mumbai"], languages: [], rating: 4.3, votes: 640, hue: 130, people: [], tags: ["Sports", "Footwear"], age: "", deals: [{ id: "shoe", stock: 30, title: "₹1,500 off running shoes", pay: 199, worth: 1500, terms: "Minimum bill ₹6,000 on footwear.", validDays: 30 }] },
  { id: "st-kirana", kind: "store", category: "stores", title: "FreshCart Kirana", tagline: "Groceries and daily needs", about: "A neighbourhood grocery with fresh produce delivered each morning.", cities: ALL, languages: [], rating: 4.0, votes: 3100, hue: 95, people: [], tags: ["Grocery", "Daily needs"], age: "", deals: [{ id: "g500", title: "₹500 grocery voucher", pay: 450, worth: 500, terms: "Not valid on oil, ghee and baby food.", validDays: 30 }] },

  // ---------- Stream (fictional titles, no playable content) ----------
  { id: "sm-signal-lost", kind: "stream", category: "stream", title: "Signal Lost", tagline: "A hill-station radio mystery", about: "A late-night radio host starts receiving calls from a town that flooded forty years ago.", cities: ALL, languages: ["Hindi", "English"], rating: 4.3, votes: 2100, hue: 260, people: ["Naina Bhatt", "Dir. Arvind Lobo"], tags: ["Mystery", "Thriller"], age: "UA 16+", rent: 99, buy: 349, runtime: 104, year: 2025 },
  { id: "sm-tiny-tigers", kind: "stream", category: "stream", title: "Tiny Tigers", tagline: "Under-12 kabaddi, big hearts", about: "A documentary following a village kabaddi team through its first state tournament.", cities: ALL, languages: ["Marathi", "Hindi"], rating: 4.8, votes: 1300, hue: 22, people: ["Dir. Kavita Shinde"], tags: ["Documentary", "Sports"], age: "U", rent: 79, buy: 249, runtime: 88, year: 2026 },
  { id: "sm-quiet-over", kind: "stream", category: "stream", title: "The Quiet Over", tagline: "One over. Six balls. A whole career.", about: "A veteran spinner's last match told in real time from the non-striker's end.", cities: ALL, languages: ["Tamil", "English"], rating: 4.5, votes: 3400, hue: 145, people: ["Karthik Subbu", "Dir. Anand Raghavan"], tags: ["Drama", "Sports"], age: "UA 7+", rent: 119, buy: 399, runtime: 112, year: 2025 },
  { id: "sm-kitchen-ghosts", kind: "stream", category: "stream", title: "Kitchen Ghosts", tagline: "The restaurant only opens after midnight", about: "A horror comedy about a cloud kitchen whose best chef has been dead since 1998.", cities: ALL, languages: ["Telugu", "Hindi", "Bengali"], rating: 3.8, votes: 2900, hue: 310, people: ["Ravi Teja Naidu", "Dir. Srilekha Rao"], tags: ["Horror", "Comedy"], age: "UA 16+", rent: 89, buy: 299, runtime: 121, year: 2026 },
  { id: "sm-raag-reboot", kind: "stream", category: "stream", title: "Raag Reboot: Live at the Stepwell", tagline: "A concert film", about: "Electronic producers and classical vocalists perform inside a lit stepwell.", cities: ALL, languages: ["Hindi", "Kannada"], rating: 4.6, votes: 870, hue: 185, people: ["Various artists"], tags: ["Concert film", "Music"], age: "U", rent: 149, buy: 449, runtime: 76, year: 2026 },
];

export const LISTING_BY_ID: Record<string, Listing | undefined> = Object.fromEntries(LISTINGS.map((l) => [l.id, l]));

// ---------- Small deterministic helpers ----------
export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}
export const inr = (n: number) => `₹${Math.round(n).toLocaleString("en-IN")}`;

const IST_MS = 5.5 * 3600_000;
const DAY = 86_400_000;
/** Calendar day in India, `offset` days from `now`, as YYYY-MM-DD. */
export const dayKey = (now: number, offset = 0) => new Date(now + IST_MS + offset * DAY).toISOString().slice(0, 10);
export const startOf = (date: string, time: string) => Date.parse(`${date}T${time}:00+05:30`);
const DAY_FMT = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", timeZone: "Asia/Kolkata" });
export const dayLabel = (date: string) => DAY_FMT.format(startOf(date, "12:00"));
export function clock(time: string): string {
  const [h = 0, m = 0] = time.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}
const WHEN_FMT = new Intl.DateTimeFormat("en-IN", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone: "Asia/Kolkata" });
export const whenLabel = (ms: number) => `${WHEN_FMT.format(ms).replace(/\s?(am|pm)/i, (m) => m.toUpperCase())} IST`;

// ---------- Where things are ----------
export function placeOf(l: Listing, city: CityId): { name: string; area: string } {
  const c = CITY_BY_ID[city];
  if (l.kind === "event") {
    if (l.concert) return { name: EVENT.venue, area: EVENT.city };
    if (typeof l.hall === "number") return { name: c.halls[l.hall][0], area: c.halls[l.hall][1] };
    return { name: l.hall, area: c.areas[hash(l.id + city) % 4] ?? c.areas[0] };
  }
  return { name: l.title, area: c.areas[hash(l.id + city) % 4] ?? c.areas[0] };
}

// ---------- Movies ----------
export interface Cinema {
  id: string;
  name: string;
  area: string;
}
const CINEMA_NAMES = ["Lumen Cinemas", "Chitrapat Talkies", "Starfield Screens"];
export const cinemasIn = (city: CityId): Cinema[] =>
  CINEMA_NAMES.map((name, i) => ({ id: `${city}-c${i + 1}`, name, area: CITY_BY_ID[city].areas[(i * 2 + hash(city)) % 4] ?? "" }));
export const MOVIE_DAYS = 6;
const SHOW_TIMES = ["10:15", "13:30", "16:45", "19:50", "22:40"];
export interface Show {
  time: string;
  format: Format;
  language: string;
}
export function showsFor(m: Movie, cinemaId: string, date: string): Show[] {
  return SHOW_TIMES.filter((t) => hash(`${m.id}|${cinemaId}|${date}|${t}`) % 10 < 7).map((time) => {
    const h = hash(`${m.id}|${cinemaId}|${time}`);
    return { time, format: m.formats[h % m.formats.length] ?? "2D", language: m.languages[(h >>> 4) % m.languages.length] ?? "Hindi" };
  });
}
export const showKeyOf = (listingId: string, cinemaId: string, date: string, time: string) => `${listingId}|${cinemaId}|${date}|${time}`;

export type SeatClass = "classic" | "prime" | "recliner";
export const SEAT_ROWS = ["A", "B", "C", "D", "E", "F", "G", "H"];
export const SEATS_PER_ROW = 12;
export const seatClass = (seat: string): SeatClass => ("ABC".includes(seat.charAt(0)) ? "classic" : "DEF".includes(seat.charAt(0)) ? "prime" : "recliner");
export const SEAT_CLASS_LABEL: Record<SeatClass, string> = { classic: "Classic", prime: "Prime", recliner: "Recliner" };
const SEAT_BASE: Record<SeatClass, number> = { classic: 190, prime: 270, recliner: 480 };
const FORMAT_EXTRA: Record<Format, number> = { "2D": 0, "3D": 60, "IMAX 2D": 160 };
export const seatPrice = (cls: SeatClass, format: Format) => SEAT_BASE[cls] + FORMAT_EXTRA[format];
export const isSeat = (s: string) => /^[A-H](?:[1-9]|1[0-2])$/.test(s);

export const FOOD = [
  { id: "popcorn", name: "Salted popcorn (large)", price: 280 },
  { id: "caramel", name: "Caramel popcorn (regular)", price: 260 },
  { id: "samosa", name: "Samosa (2) with chutney", price: 140 },
  { id: "nachos", name: "Nachos with salsa", price: 220 },
  { id: "cola", name: "Fountain drink (500 ml)", price: 160 },
  { id: "chai", name: "Masala chai", price: 90 },
] as const;

// ---------- Dates and prices for cards and filters ----------
export const DINING_DAYS = 14;
/** Days (YYYY-MM-DD) on which a listing can be booked; empty when it has no dates (stores, streaming). */
export function listingDays(l: Listing, now: number): string[] {
  if (l.kind === "movie") return l.status === "now" ? Array.from({ length: MOVIE_DAYS }, (_, i) => dayKey(now, i)) : [dayKey(now, l.inDays ?? 0)];
  if (l.kind === "event") return l.concert ? [EVENT.startUtc.slice(0, 10)] : l.days.map((d) => dayKey(now, d));
  if (l.kind === "dining") return Array.from({ length: DINING_DAYS }, (_, i) => dayKey(now, i));
  return [];
}
export function priceFrom(l: Listing): number {
  if (l.kind === "movie") return seatPrice("classic", l.formats[0] ?? "2D");
  if (l.kind === "event") return Math.min(...l.tiers.map((t) => t.price));
  if (l.kind === "dining") return Math.round(l.costForTwo / 2);
  if (l.kind === "store") return Math.min(...l.deals.map((d) => d.pay));
  return l.rent;
}
export function priceLabel(l: Listing): string {
  const p = priceFrom(l);
  if (l.kind === "dining") return `${inr(l.costForTwo)} for two`;
  if (l.kind === "stream") return `Rent ${inr(l.rent)}`;
  if (l.kind === "movie" && l.status === "upcoming") return "Coming soon";
  return p === 0 ? "Free entry" : `From ${inr(p)}`;
}

const REVIEW_POOL: [string, number, string][] = [
  ["Ritika", 5, "Booked in a minute and everything matched the listing."],
  ["Sameer", 4, "Good value. Reached early and that helped."],
  ["Anusha", 5, "Would go again with family."],
  ["Jatin", 3, "Decent, though it got crowded later in the evening."],
  ["Farah", 4, "Staff were helpful and the place was easy to find."],
  ["Pranav", 5, "Exactly what we wanted for a weekend plan."],
];
/** Sample reviews shown on every listing, clearly marked as demo content. */
export function demoReviews(id: string): { name: string; rating: number; text: string }[] {
  const h = hash(id);
  return [0, 1, 2].map((i) => {
    const r = REVIEW_POOL[(h + i * 5) % REVIEW_POOL.length] ?? REVIEW_POOL[0]!;
    return { name: r[0], rating: r[1], text: r[2] };
  });
}
