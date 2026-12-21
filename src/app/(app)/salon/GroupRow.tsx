"use client";

import type { Invitation, VenueTable } from "./types";

/** Invitación con su selector "Mover a…" (otras mesas o sin mesa) */
export function GroupRow({
  group,
  tables,
  onMove,
}: {
  group: Invitation;
  tables: VenueTable[];
  onMove: (groupId: string, tableNumber: number | null) => void;
}) {
  const count = group.guests.length;
  return (
    <li className="flex items-center gap-3 py-2.5">
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-content break-words leading-snug">{group.label}</p>
        <p className="text-xs text-muted">
          {count} {count === 1 ? "persona" : "personas"}
        </p>
      </div>
      <select
        aria-label={`Mover a ${group.label}`}
        value={group.table_number ?? ""}
        onChange={(e) => onMove(group.id, e.target.value === "" ? null : Number(e.target.value))}
        className="min-h-11 max-w-[8.5rem] shrink-0 rounded-lg border border-line-strong bg-field px-2 text-sm font-medium text-content focus:outline-none focus:ring-2 focus:ring-sky/40"
      >
        {group.table_number != null && (
          <option value={group.table_number}>Mesa {group.table_number}</option>
        )}
        <option value="" disabled={group.table_number == null}>
          {group.table_number == null ? "Elegir mesa…" : "Sin mesa"}
        </option>
        {tables
          .filter((t) => t.table_number !== group.table_number)
          .map((t) => (
            <option key={t.id} value={t.table_number}>
              {group.table_number == null ? `Mesa ${t.table_number}` : `Mover a mesa ${t.table_number}`}
            </option>
          ))}
      </select>
    </li>
  );
}
