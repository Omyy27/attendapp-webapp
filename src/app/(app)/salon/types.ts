import { formatGuestNames, orderInvitationGuests } from "@/lib/event-format";

export interface VenueTable {
  id: string;
  wedding_id: string;
  table_number: number;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  shape: "circle" | "rectangle";
  color: string;
}

export interface SeatGuest {
  id: string;
  first_name: string | null;
  last_name: string | null;
  created_at: string | null;
}

export interface SeatGroup {
  id: string;
  name: string;
  table_number: number | null;
  guests: SeatGuest[];
}

/** Invitación lista para mostrar: "Rafael Fernandez y Esposa" */
export interface Invitation extends SeatGroup {
  label: string;
}

export function toInvitation(group: SeatGroup): Invitation {
  const guests = orderInvitationGuests(group.name, group.guests);
  return { ...group, guests, label: formatGuestNames(guests) || group.name };
}

export const peopleIn = (groups: { guests: unknown[] }[]) =>
  groups.reduce((sum, g) => sum + g.guests.length, 0);

export const peopleLabel = (n: number) => (n === 0 ? "Vacía" : `${n} ${n === 1 ? "persona" : "personas"}`);
