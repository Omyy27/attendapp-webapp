"use client";

import { GroupRow } from "./GroupRow";
import type { Invitation, VenueTable } from "./types";
import { peopleIn, peopleLabel } from "./types";

interface TableListProps {
  tables: VenueTable[];
  byTable: Map<number, Invitation[]>;
  unseated: Invitation[];
  selectedNumber: number | null;
  onSelect: (table: VenueTable) => void;
  onMove: (groupId: string, tableNumber: number | null) => void;
}

/** Vista Lista: una tarjeta por mesa con sus invitados, y al final quienes no tienen mesa */
export function TableList({ tables, byTable, unseated, selectedNumber, onSelect, onMove }: TableListProps) {
  return (
    <div className="flex-1 overflow-y-auto px-4 md:px-6 py-4 pb-24 md:pb-6">
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {tables.map((table) => {
          const seated = byTable.get(table.table_number) || [];
          const people = peopleIn(seated);
          return (
            <li key={table.id} id={`mesa-${table.table_number}`}>
              <button
                type="button"
                onClick={() => onSelect(table)}
                aria-pressed={selectedNumber === table.table_number}
                className={`w-full h-full text-left rounded-2xl border bg-card p-4 shadow-card transition-colors hover:border-line-strong ${
                  selectedNumber === table.table_number ? "border-ink ring-2 ring-ink/20" : "border-line"
                }`}
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span className="font-serif text-lg text-content">Mesa {table.table_number}</span>
                  <span className={`text-xs font-semibold ${people ? "text-gold-deep" : "text-muted"}`}>
                    {peopleLabel(people)}
                  </span>
                </span>
                {seated.length > 0 && (
                  <span className="mt-1.5 block text-sm text-content-soft leading-relaxed">
                    {seated.map((g) => g.label).join(" · ")}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>

      {unseated.length > 0 && (
        <section id="sin-mesa" className="mt-6 rounded-2xl border border-line bg-card p-4 shadow-card">
          <h2 className="font-serif text-lg text-content">Sin mesa</h2>
          <p className="text-xs text-muted">{peopleLabel(peopleIn(unseated))}</p>
          <ul className="mt-1 divide-y divide-line">
            {unseated.map((g) => (
              <GroupRow key={g.id} group={g} tables={tables} onMove={onMove} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
