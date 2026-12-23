// Offline ticket guide for the demo event. Shown in the Tickets tab and in the itinerary.
export interface GuideItem {
  id: string;
  title: string;
  lines: string[];
}

export const GUIDE: GuideItem[] = [
  {
    id: "box",
    title: "Box office location",
    lines: [
      "Outside Gate 1 (South), on the left as you face the arena — look for the mint awning.",
      "From Sagar Vihar Metro: follow the South Plaza path, about 5 minutes on foot.",
    ],
  },
  {
    id: "hours",
    title: "Opening hours",
    lines: [
      "Show day, Sat 16 Jan: 12:00 PM – 9:00 PM IST.",
      "Other days: 11:00 AM – 6:00 PM IST. Closed Mondays.",
    ],
  },
  {
    id: "id",
    title: "ID you need",
    lines: [
      "Original government photo ID of the lead booker: Aadhaar, PAN, passport, driving licence or voter ID.",
      "The name must match the booking. Under-16s must come with an adult.",
    ],
  },
  {
    id: "pay",
    title: "Payment methods",
    lines: [
      "UPI, debit and credit cards, RuPay. Cash for walk-up sales up to ₹10,000.",
      "This is a demo: no payment is ever taken in this app.",
    ],
  },
  {
    id: "pickup",
    title: "Pickup vs walk-up",
    lines: [
      "Pickup (already booked): windows 1–3. Bring your booking ID and photo ID. Closes 8:30 PM on show day.",
      "Walk-up (buying on the day): windows 4–6. Only what is left, same prices plus ₹40 facility fee per ticket.",
    ],
  },
  {
    id: "limits",
    title: "Ticket limits",
    lines: [
      "Up to 5 tickets per buyer for this event, across all orders. Passes you return still count.",
      "A pass can change owner once, only through the face-value return queue.",
      "Children aged 5 and above need a ticket.",
    ],
  },
  {
    id: "rules",
    title: "Event rules",
    lines: [
      "Doors 5:30 PM, show 7:30 PM. No re-entry after you leave.",
      "Bags up to A4 size. No outside food, glass or metal bottles, or professional cameras.",
      "Free water refills inside. Earplugs at the help desk.",
    ],
  },
];
