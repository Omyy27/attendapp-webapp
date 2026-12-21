"use client";

import { useState } from "react";
import { formatEntryTime, type CheckinGroup, type CheckinRequest, type UndoEntry } from "@/lib/checkin";

/** Lo que se muestra sobre la cámara */
export type ScanPhase =
  | { kind: "scanning" }
  | { kind: "checking" }
  | { kind: "select"; uuid: string; group: CheckinGroup }
  | { kind: "valid"; uuid: string; group: CheckinGroup; entered: string[]; undo: UndoEntry[] }
  | { kind: "undone" }
  | { kind: "rejected"; title: string; message: string; guestNames?: string }
  | { kind: "error"; message: string; retry?: CheckinRequest };

interface ScanResultProps {
  phase: ScanPhase;
  onNext: () => void;
  onRetry: (body: CheckinRequest) => void;
  onRegister: (uuid: string, guestIds: string[]) => void;
  onUndo: (uuid: string, undo: UndoEntry[]) => void;
}

const PRIMARY =
  "w-full min-h-13 rounded-xl bg-white text-base font-bold px-4 disabled:opacity-50";
const SECONDARY = "w-full min-h-12 rounded-xl text-sm font-semibold text-white/90 px-4";

const isUnconfirmed = (status: string) => status === "pending" || status === "opened";

function Panel({
  tone,
  children,
  actions,
}: {
  tone: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className={`absolute inset-0 z-20 flex flex-col text-white ${tone}`}>
      <div className="flex-1 min-h-0 overflow-y-auto flex flex-col px-5 pt-5 pb-2">
        <div className="my-auto w-full">{children}</div>
      </div>
      {actions && <div className="shrink-0 px-5 pb-4 pt-2 space-y-1">{actions}</div>}
    </div>
  );
}

const tableText = (group: CheckinGroup) =>
  group.table_number ? `Mesa ${group.table_number}` : "";

export function ScanResult({ phase, onNext, onRetry, onRegister, onUndo }: ScanResultProps) {
  return (
    <div aria-live="assertive">
      {phase.kind === "checking" && (
        <Panel tone="bg-slate-900/85">
          <div className="text-center">
            <span className="inline-block w-10 h-10 rounded-full border-4 border-white/25 border-t-white animate-spin" />
            <p className="mt-3 text-base font-semibold">Verificando…</p>
          </div>
        </Panel>
      )}

      {phase.kind === "select" && (
        <SelectGuests
          group={phase.group}
          onCancel={onNext}
          onRegister={(ids) => onRegister(phase.uuid, ids)}
        />
      )}

      {phase.kind === "valid" && (
        <Panel
          tone="bg-emerald-700"
          actions={
            <>
              <button type="button" onClick={onNext} className={`${PRIMARY} text-emerald-800`}>
                Escanear siguiente
              </button>
              <button
                type="button"
                onClick={() => onUndo(phase.uuid, phase.undo)}
                className={SECONDARY}
              >
                Deshacer
              </button>
            </>
          }
        >
          <div className="text-center">
            <svg className="w-16 h-16 mx-auto" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <path d="m7.5 12.5 3 3 6-6.5" />
            </svg>
            <p className="mt-2 text-2xl font-bold">
              {phase.entered.length === 1 ? "Puede pasar" : "Pueden pasar"}
            </p>
            <p className="mt-1 text-lg font-semibold leading-snug break-words">
              {phase.entered.join(", ")}
            </p>
            <p className="mt-1 text-sm text-white/90">
              {[
                `${phase.entered.length} ${phase.entered.length === 1 ? "persona" : "personas"}`,
                tableText(phase.group),
              ]
                .filter(Boolean)
                .join(" · ")}
            </p>
          </div>
        </Panel>
      )}

      {phase.kind === "undone" && (
        <Panel
          tone="bg-slate-800"
          actions={
            <button type="button" onClick={onNext} className={`${PRIMARY} text-ink`}>
              Escanear siguiente
            </button>
          }
        >
          <p className="text-center text-xl font-bold">Entrada deshecha</p>
        </Panel>
      )}

      {phase.kind === "rejected" && (
        <Panel
          tone="bg-rose-700"
          actions={
            <button type="button" onClick={onNext} className={`${PRIMARY} text-rose-800`}>
              Escanear siguiente
            </button>
          }
        >
          <div className="text-center">
            <svg className="w-16 h-16 mx-auto" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
              <circle cx="12" cy="12" r="10" />
              <path d="m8.5 8.5 7 7m0-7-7 7" />
            </svg>
            <p className="mt-2 text-2xl font-bold">{phase.title}</p>
            {phase.guestNames && (
              <p className="mt-1 text-lg font-semibold leading-snug break-words">{phase.guestNames}</p>
            )}
            <p className="mt-1 text-sm text-white/90">{phase.message}</p>
          </div>
        </Panel>
      )}

      {phase.kind === "error" && (
        <Panel
          tone="bg-slate-800"
          actions={
            <>
              {phase.retry && (
                <button
                  type="button"
                  onClick={() => phase.retry && onRetry(phase.retry)}
                  className={`${PRIMARY} text-ink`}
                >
                  Reintentar
                </button>
              )}
              <button
                type="button"
                onClick={onNext}
                className={phase.retry ? SECONDARY : `${PRIMARY} text-ink`}
              >
                Volver a escanear
              </button>
            </>
          }
        >
          <div className="text-center">
            <p className="text-xl font-bold">No se pudo verificar</p>
            <p className="mt-1.5 text-sm text-white/90">{phase.message}</p>
          </div>
        </Panel>
      )}
    </div>
  );
}

function SelectGuests({
  group,
  onCancel,
  onRegister,
}: {
  group: CheckinGroup;
  onCancel: () => void;
  onRegister: (ids: string[]) => void;
}) {
  const [selected, setSelected] = useState<string[]>(() =>
    group.guests.filter((g) => g.status === "confirmed").map((g) => g.id)
  );
  const hasUnconfirmed = group.guests.some((g) => isUnconfirmed(g.status));

  const toggle = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <Panel
      tone={hasUnconfirmed ? "bg-amber-800" : "bg-ink"}
      actions={
        <>
          <button
            type="button"
            disabled={!selected.length}
            onClick={() => onRegister(selected)}
            className={`${PRIMARY} text-ink`}
          >
            {selected.length ? `Registrar entrada (${selected.length})` : "Elige quién entra"}
          </button>
          <button type="button" onClick={onCancel} className={SECONDARY}>
            Cancelar
          </button>
        </>
      }
    >
      <p className="text-lg font-bold leading-snug">
        {hasUnconfirmed ? "Hay invitados sin confirmar" : "¿Quién entra?"}
      </p>
      {tableText(group) && <p className="text-sm text-white/85">{tableText(group)}</p>}
      <ul className="mt-3 space-y-2">
        {group.guests.map((guest) => {
          const entered = guest.status === "checked_in";
          const note = entered
            ? `Ya entró${guest.checked_in_at ? ` · ${formatEntryTime(guest.checked_in_at)}` : ""}`
            : [isUnconfirmed(guest.status) && "Sin confirmar", guest.is_child && "Niño/a"]
                .filter(Boolean)
                .join(" · ");
          const text = (
            <span className="min-w-0">
              <span className="block text-base font-semibold leading-tight break-words">{guest.name}</span>
              {note && <span className="block text-xs text-white/85 mt-0.5">{note}</span>}
            </span>
          );
          return (
            <li key={guest.id}>
              {entered ? (
                <div className="min-h-13 rounded-xl border border-white/20 px-4 py-2 flex items-center opacity-75">
                  {text}
                </div>
              ) : (
                <label className="min-h-13 rounded-xl bg-white/15 px-4 py-2 flex items-center gap-3 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={selected.includes(guest.id)}
                    onChange={() => toggle(guest.id)}
                    className="w-6 h-6 shrink-0 accent-emerald-500"
                  />
                  {text}
                </label>
              )}
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
