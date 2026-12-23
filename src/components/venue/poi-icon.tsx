import {
  Bike,
  Bus,
  CarTaxiFront,
  CircleParking,
  Cross,
  DoorOpen,
  Droplet,
  LifeBuoy,
  MapPin,
  Ticket,
  Toilet,
  TrainFront,
  Utensils,
  type LucideIcon,
} from "lucide-react";

import type { PoiKind } from "@/venue/model";

const ICONS: Record<PoiKind, LucideIcon> = {
  gate: DoorOpen,
  food: Utensils,
  washroom: Toilet,
  water: Droplet,
  firstaid: Cross,
  boxoffice: Ticket,
  help: LifeBuoy,
  pickup: CarTaxiFront,
  car: CircleParking,
  bike: Bike,
  metro: TrainFront,
  bus: Bus,
  meetup: MapPin,
};

export function PoiIcon({ kind, className }: { kind: PoiKind; className?: string }) {
  const Icon = ICONS[kind];
  return <Icon className={className ?? "size-4"} aria-hidden />;
}
