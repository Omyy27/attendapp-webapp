"use client";

import { useMemo, useState } from "react";
import { fold } from "@/lib/event-format";
import { GroupRow } from "./GroupRow";
import type { Invitation, VenueTable } from "./types";
import { peopleIn, peopleLabel } from "./types";

interface TablePanelProps {
  table: VenueTable;
  tables: VenueTable[];
  seated: Invitation[];
  unseated: Invitation[];
  onMove: (groupId: string, tableNumber: number | null) => void;
  onDelete: () => void;
  onClose: () => void;
}

/** Detalle de una mesa: panel a la derecha en computador, hoja desde abajo en celular */
export function TablePanel({ table, tables, seated, unseated, onMove, onDelete, onClose }: TablePanelProps) {
  const [adding, setAdding] = useState(false);
  const [query, setQuery] = useState("");
  const people = peopleIn(seated);

  const candidates = useMemo(() => {
    const words = fold(query).split(" ").filter(Boolean);
    return unseated.filter((g) => {
      const text = fold(`${g.label} ${g.name}`);
      return words.every((w) => text.includes(w));
    });
  }, [unseated, query]);

  return (
    <aside
      aria-label={`Mesa ${table.table_number}`}
      className="fixed inset-x-0 bottom-16 z-40 max-h-[65svh] rounded-t-2xl border-t border-line bg-card shadow-[0_-8px_30px_-8px_rgba(10,37,64,.25)] flex flex-col md:static md:z-auto md:max-h-none md:w-80 lg:w-96 md:rounded-none md:border-t-0 md:border-l md:shadow-none"
    >
      <div className="md:hidden mx-auto mt-2 h-1 w-10 rounded-full bg-line-strong" />
      <header className="flex items-center justify-between gap-3 px-4 py-3 border-b border-line shrink-0">
        <div>
          <h2 className="font-serif text-lg text-content leading-tight">Mesa {table.table_number}</h2>
          <p className="text-xs text-muted">{peopleLabel(people)}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="w-11 h-11 rounded-full bg-field flex items-center justify-center text-muted hover:text-content"
        >
          <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </header>

      <div className="flex-1 overflow-y-auto px-4">
        {seated.length > 0 ? (
          <ul className="divide-y divide-line">
            {seated.map((g) => (
              <GroupRow key={g.id} group={g} tables={tables} onMove={onMove} />
            ))}
          </ul>
        ) : (
          <p className="py-6 text-center text-sm text-muted">Esta mesa está vacía</p>
        )}

        <div className="py-3 border-t border-line">
          {!adding ? (
            <button
              type="button"
              onClick={() => setAdding(true)}
              disabled={!unseated.length}
              className="w-full min-h-11 rounded-xl border border-dashed border-line-strong text-sm font-semibold text-content-soft hover:bg-field disabled:opacity-50"
            >
              {unseated.length ? `Agregar invitación (${unseated.length} sin mesa)` : "Todas las invitaciones tienen mesa"}
            </button>
          ) : (
            <div>
              <div className="flex items-center gap-2">
                <input
                  type="search"
                  autoFocus
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar sin mesa…"
                  aria-label="Buscar invitación sin mesa"
                  className="min-h-11 flex-1 rounded-xl border border-line-strong bg-field px-3 text-sm text-content focus:outline-none focus:ring-2 focus:ring-sky/40"
                />
                <button
                  type="button"
                  onClick={() => {
                    setAdding(false);
                    setQuery("");
                  }}
                  className="min-h-11 px-3 text-sm font-semibold text-muted"
                >
                  Listo
                </button>
              </div>
              <ul className="mt-2 divide-y divide-line">
                {candidates.map((g) => (
                  <li key={g.id}>
                    <button
                      type="button"
                      onClick={() => onMove(g.id, table.table_number)}
                      className="w-full min-h-12 flex items-center justify-between gap-3 py-2 text-left"
                    >
                      <span className="min-w-0">
                        <span className="block text-sm font-medium text-content break-words">{g.label}</span>
                        <span className="block text-xs text-muted">{peopleLabel(g.guests.length)}</span>
                      </span>
                      <span className="shrink-0 text-sm font-semibold text-sky">Agregar</span>
                    </button>
                  </li>
                ))}
                {!candidates.length && <li className="py-3 text-sm text-muted">Sin resultados</li>}
              </ul>
            </div>
          )}
        </div>
      </div>

      <footer className="shrink-0 border-t border-line px-4 py-2">
        <button
          type="button"
          onClick={onDelete}
          className="w-full min-h-11 rounded-xl text-sm font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"
        >
          Eliminar mesa {table.table_number}
        </button>
      </footer>
    </aside>
  );
}
