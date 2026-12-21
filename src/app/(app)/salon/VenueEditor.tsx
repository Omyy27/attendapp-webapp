"use client";

import "konva/lib/shapes/Circle";
import "konva/lib/shapes/Rect";
import "konva/lib/shapes/Text";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import Link from "next/link";
import { Stage, Layer } from "react-konva";
import type Konva from "konva";
import { useSupabase } from "@/lib/use-supabase";
import { fold, guestDisplayNames } from "@/lib/event-format";
import { Toast } from "@/components/ui/toast";
import { TableShape } from "./TableShape";
import { TablePanel } from "./TablePanel";
import { TableList } from "./TableList";
import { EditorToolbar } from "./EditorToolbar";
import { peopleIn, peopleLabel, toInvitation, type Invitation, type SeatGroup, type VenueTable } from "./types";

const MIN_ZOOM = 0.3;
const MAX_ZOOM = 2.5;
const ZOOM_STEP = 1.25;
const FIT_PADDING = 32;
const VIEW_KEY = "attendapp_salon_view";

type View = { x: number; y: number; scale: number };
type Mode = "plano" | "lista";
type Notice = { message: string; tone: "success" | "error" } | null;

const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

export default function VenueEditor() {
  const supabase = useSupabase();
  const [tables, setTables] = useState<VenueTable[]>([]);
  const [groups, setGroups] = useState<SeatGroup[]>([]);
  const [weddingId, setWeddingId] = useState("");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [selectedNumber, setSelectedNumber] = useState<number | null>(null);
  const [highlightNumber, setHighlightNumber] = useState<number | null>(null);
  const [mode, setMode] = useState<Mode>(() =>
    typeof window !== "undefined" && localStorage.getItem(VIEW_KEY) === "lista" ? "lista" : "plano"
  );
  const [query, setQuery] = useState("");
  const [confirmDelete, setConfirmDelete] = useState<VenueTable | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [stageSize, setStageSize] = useState({ width: 0, height: 0 });
  const [view, setView] = useState<View>({ x: 0, y: 0, scale: 1 });
  const fittedRef = useRef(false);
  const noticeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const resizeObserverRef = useRef<ResizeObserver | null>(null);

  // ---------- Carga ----------
  const load = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return setLoadError(true);
    const { data: organizer } = await supabase
      .from("organizers")
      .select("wedding_id")
      .eq("user_id", user.id)
      .single();
    if (!organizer?.wedding_id) return setLoadError(true);
    setWeddingId(organizer.wedding_id);

    const [tablesResult, groupsResult] = await Promise.all([
      supabase.from("venue_tables").select("*").eq("wedding_id", organizer.wedding_id),
      supabase
        .from("guest_groups")
        .select("id, name, table_number, guests(id, first_name, last_name, created_at)")
        .eq("wedding_id", organizer.wedding_id),
    ]);
    if (tablesResult.error || groupsResult.error) {
      setLoadError(true);
      setLoading(false);
      return;
    }
    setTables((tablesResult.data as VenueTable[]).sort((a, b) => a.table_number - b.table_number));
    setGroups(groupsResult.data as SeatGroup[]);
    setLoadError(false);
    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial de datos
    load();
  }, [load]);

  const notify = useCallback((message: string, tone: "success" | "error" = "success") => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
    setNotice({ message, tone });
    noticeTimerRef.current = setTimeout(() => setNotice(null), tone === "error" ? 4500 : 2200);
  }, []);
  useEffect(() => () => {
    if (noticeTimerRef.current) clearTimeout(noticeTimerRef.current);
  }, []);

  const chooseMode = (next: Mode) => {
    setMode(next);
    localStorage.setItem(VIEW_KEY, next);
  };

  // ---------- Datos derivados ----------
  // Las invitaciones sin personas no cuentan (quedaron vacías al quitar invitados)
  const invitations = useMemo(
    () => groups.filter((g) => g.guests.length > 0).map(toInvitation),
    [groups]
  );
  const byTable = useMemo(() => {
    const map = new Map<number, Invitation[]>();
    for (const inv of invitations) {
      if (inv.table_number == null) continue;
      map.set(inv.table_number, [...(map.get(inv.table_number) || []), inv]);
    }
    return map;
  }, [invitations]);
  const tableNumbers = useMemo(() => new Set(tables.map((t) => t.table_number)), [tables]);
  // Sin mesa, o con un número de mesa que ya no existe en el plano
  const unseated = useMemo(
    () => invitations.filter((g) => g.table_number == null || !tableNumbers.has(g.table_number)),
    [invitations, tableNumbers]
  );
  const seatedPeople = peopleIn(invitations) - peopleIn(unseated);
  const selectedTable = tables.find((t) => t.table_number === selectedNumber) || null;

  // ---------- Buscador ----------
  const people = useMemo(
    () =>
      invitations.flatMap((inv) => {
        const names = guestDisplayNames(inv.guests);
        return inv.guests.map((g, i) => ({
          id: g.id,
          name: names[i] || inv.label,
          invitation: inv,
          haystack: fold(`${g.first_name || ""} ${g.last_name || ""} ${inv.label}`),
        }));
      }),
    [invitations]
  );
  const matches = useMemo(() => {
    const words = fold(query).split(" ").filter(Boolean);
    if (fold(query).length < 2) return [];
    return people.filter((p) => words.every((w) => p.haystack.includes(w))).slice(0, 8);
  }, [people, query]);

  // ---------- Plano: tamaño, encuadre, zoom ----------
  const containerRef = useCallback((el: HTMLDivElement | null) => {
    resizeObserverRef.current?.disconnect();
    resizeObserverRef.current = null;
    if (!el) return;
    const measure = () => setStageSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    resizeObserverRef.current = ro;
  }, []);
  useEffect(() => () => resizeObserverRef.current?.disconnect(), []);

  const fitAll = useCallback(() => {
    if (!stageSize.width || !stageSize.height) return;
    if (!tables.length) return setView({ x: 0, y: 0, scale: 1 });
    const minX = Math.min(...tables.map((t) => t.x));
    const minY = Math.min(...tables.map((t) => t.y));
    const maxX = Math.max(...tables.map((t) => t.x + t.width));
    const maxY = Math.max(...tables.map((t) => t.y + t.height));
    const scale = clampZoom(
      Math.min(
        (stageSize.width - FIT_PADDING * 2) / (maxX - minX),
        (stageSize.height - FIT_PADDING * 2) / (maxY - minY),
        1.4
      )
    );
    setView({
      scale,
      x: (stageSize.width - (maxX - minX) * scale) / 2 - minX * scale,
      y: (stageSize.height - (maxY - minY) * scale) / 2 - minY * scale,
    });
  }, [tables, stageSize]);

  // Al abrir el plano se muestran todas las mesas
  useEffect(() => {
    if (mode !== "plano" || loading || fittedRef.current || !stageSize.width) return;
    fittedRef.current = true;
    fitAll();
  }, [mode, loading, stageSize, fitAll]);

  const zoomAround = useCallback((factor: number, point?: { x: number; y: number }) => {
    setView((v) => {
      const scale = clampZoom(v.scale * factor);
      const p = point || { x: stageSize.width / 2, y: stageSize.height / 2 };
      const world = { x: (p.x - v.x) / v.scale, y: (p.y - v.y) / v.scale };
      return { scale, x: p.x - world.x * scale, y: p.y - world.y * scale };
    });
  }, [stageSize]);

  const handleWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const pointer = e.target.getStage()?.getPointerPosition();
    zoomAround(e.evt.deltaY < 0 ? 1.1 : 1 / 1.1, pointer || undefined);
  };

  const centerOn = useCallback((table: VenueTable) => {
    setView((v) => ({
      ...v,
      x: stageSize.width / 2 - (table.x + table.width / 2) * v.scale,
      y: stageSize.height / 2 - (table.y + table.height / 2) * v.scale,
    }));
  }, [stageSize]);

  // ---------- Cambios (optimistas, se revierten si falla) ----------
  const moveGroups = useCallback(
    async (groupIds: string[], tableNumber: number | null, successMessage?: string) => {
      const previous = groups;
      setGroups((prev) => prev.map((g) => (groupIds.includes(g.id) ? { ...g, table_number: tableNumber } : g)));
      const { error } = await supabase.from("guest_groups").update({ table_number: tableNumber }).in("id", groupIds);
      if (error) {
        setGroups(previous);
        notify("No se pudo guardar el cambio. Revisa la conexión e intenta de nuevo.", "error");
        return false;
      }
      if (successMessage) notify(successMessage);
      return true;
    },
    [groups, supabase, notify]
  );

  const handleMove = (groupId: string, tableNumber: number | null) =>
    moveGroups([groupId], tableNumber, tableNumber == null ? "Quitada de la mesa" : `Movida a la mesa ${tableNumber}`);

  const handleDragEnd = useCallback(
    async (tableId: string, x: number, y: number) => {
      const previous = tables;
      setTables((prev) => prev.map((t) => (t.id === tableId ? { ...t, x, y } : t)));
      const { error } = await supabase.from("venue_tables").update({ x, y }).eq("id", tableId);
      if (error) {
        setTables(previous);
        notify("No se pudo guardar la posición de la mesa.", "error");
      }
    },
    [tables, supabase, notify]
  );

  const handleAddTable = useCallback(async () => {
    if (!weddingId) return;
    const number = tables.reduce((max, t) => Math.max(max, t.table_number), 0) + 1;
    // En el centro de lo que se está viendo
    const center = {
      x: (stageSize.width / 2 - view.x) / view.scale - 60,
      y: (stageSize.height / 2 - view.y) / view.scale - 60,
    };
    const { data, error } = await supabase
      .from("venue_tables")
      .insert({ wedding_id: weddingId, table_number: number, ...(mode === "plano" ? center : {}), shape: "circle" })
      .select()
      .single();
    if (error || !data) return notify("No se pudo crear la mesa.", "error");
    setTables((prev) => [...prev, data as VenueTable].sort((a, b) => a.table_number - b.table_number));
    setSelectedNumber(number);
    notify(`Mesa ${number} creada`);
  }, [weddingId, tables, stageSize, view, mode, supabase, notify]);

  const handleDeleteTable = useCallback(async () => {
    const table = confirmDelete;
    if (!table) return;
    setConfirmDelete(null);
    const seatedIds = (byTable.get(table.table_number) || []).map((g) => g.id);
    if (seatedIds.length && !(await moveGroups(seatedIds, null))) return;
    const { error } = await supabase.from("venue_tables").delete().eq("id", table.id);
    if (error) return notify("No se pudo eliminar la mesa.", "error");
    setTables((prev) => prev.filter((t) => t.id !== table.id));
    setSelectedNumber(null);
    notify(`Mesa ${table.table_number} eliminada`);
  }, [confirmDelete, byTable, moveGroups, supabase, notify]);

  const openTable = (table: VenueTable) => {
    setSelectedNumber(table.table_number);
    setHighlightNumber(null);
  };

  const showUnseated = () => {
    chooseMode("lista");
    setSelectedNumber(null);
    setTimeout(() => document.getElementById("sin-mesa")?.scrollIntoView({ behavior: "smooth" }), 50);
  };

  const pickSearchResult = (inv: Invitation) => {
    setQuery("");
    const table = tables.find((t) => t.table_number === inv.table_number);
    if (!table) return showUnseated();
    setSelectedNumber(table.table_number);
    setHighlightNumber(table.table_number);
    if (mode === "plano") centerOn(table);
    else setTimeout(() => document.getElementById(`mesa-${table.table_number}`)?.scrollIntoView({ behavior: "smooth", block: "center" }), 50);
  };

  // ---------- Pantalla ----------
  if (loading) {
    return (
      <div className="min-h-screen bg-surface flex flex-col items-center justify-center gap-3">
        <p className="text-muted text-sm">{loadError ? "No se pudo cargar el salón" : "Cargando salón…"}</p>
        {loadError && (
          <button type="button" onClick={() => { setLoading(true); load(); }} className="min-h-11 px-5 rounded-xl border border-line-strong text-sm font-semibold text-content">
            Reintentar
          </button>
        )}
      </div>
    );
  }

  const unseatedPeople = peopleIn(unseated);

  return (
    <div className="h-[100svh] bg-surface flex flex-col pb-16 md:pb-0">
      <header className="relative z-20 shrink-0 bg-surface/90 backdrop-blur-md px-4 md:px-6 pt-[calc(1rem+env(safe-area-inset-top,0px))] pb-3 border-b border-line-strong/70 space-y-3">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            aria-label="Volver"
            className="w-11 h-11 rounded-xl bg-card border border-line flex items-center justify-center text-content-soft hover:text-content shrink-0"
          >
            <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="m15 18-6-6 6-6" />
            </svg>
          </Link>
          <div className="min-w-0 flex-1">
            <h1 className="font-serif text-xl text-content leading-tight">Salón</h1>
            <p className="text-xs text-muted">
              {tables.length} {tables.length === 1 ? "mesa" : "mesas"} · {peopleLabel(seatedPeople).replace("Vacía", "0 personas")} con mesa
              {unseatedPeople > 0 && (
                <button type="button" onClick={showUnseated} className="ml-1 font-semibold text-amber-700 dark:text-amber-400 underline-offset-2 hover:underline">
                  · {unseatedPeople} sin mesa
                </button>
              )}
            </p>
          </div>
          <div role="tablist" aria-label="Vista" className="flex rounded-xl bg-field p-1 shrink-0">
            {(["plano", "lista"] as const).map((m) => (
              <button
                key={m}
                type="button"
                role="tab"
                aria-selected={mode === m}
                onClick={() => chooseMode(m)}
                className={`min-h-9 px-3.5 rounded-lg text-sm font-semibold capitalize transition-colors ${
                  mode === m ? "bg-card text-content shadow-card" : "text-muted hover:text-content"
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        <div className="relative">
          <svg className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-soft" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <circle cx="11" cy="11" r="8" />
            <path d="m21 21-4.3-4.3" />
          </svg>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar invitado…"
            aria-label="Buscar invitado para ver su mesa"
            autoComplete="off"
            className="w-full min-h-11 rounded-xl border border-line-strong bg-field pl-10 pr-3 text-base md:text-sm text-content placeholder:text-muted-soft focus:outline-none focus:ring-2 focus:ring-sky/40"
          />
          {fold(query).length >= 2 && (
            <ul className="absolute z-50 mt-1 w-full max-h-80 overflow-y-auto rounded-xl border border-line bg-card shadow-lift divide-y divide-line">
              {matches.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    onClick={() => pickSearchResult(p.invitation)}
                    className="w-full min-h-12 px-4 py-2 flex items-center justify-between gap-3 text-left hover:bg-field"
                  >
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-content break-words">{p.name}</span>
                      {p.invitation.label !== p.name && (
                        <span className="block text-xs text-muted break-words">{p.invitation.label}</span>
                      )}
                    </span>
                    <span className={`shrink-0 text-sm font-semibold ${p.invitation.table_number != null && tableNumbers.has(p.invitation.table_number) ? "text-gold-deep" : "text-amber-700"}`}>
                      {p.invitation.table_number != null && tableNumbers.has(p.invitation.table_number)
                        ? `Mesa ${p.invitation.table_number}`
                        : "Sin mesa"}
                    </span>
                  </button>
                </li>
              ))}
              {!matches.length && <li className="px-4 py-3 text-sm text-muted">No se encontró a nadie con ese nombre</li>}
            </ul>
          )}
        </div>
      </header>

      <div className="flex-1 min-h-0 flex">
        {mode === "plano" ? (
          <div
            ref={containerRef}
            className="flex-1 relative overflow-hidden touch-none bg-[radial-gradient(circle,#cbd5e1_1px,transparent_1px)] [background-size:24px_24px]"
          >
            {stageSize.width > 0 && (
              <Stage
                width={stageSize.width}
                height={stageSize.height}
                x={view.x}
                y={view.y}
                scaleX={view.scale}
                scaleY={view.scale}
                draggable
                onWheel={handleWheel}
                onDragStart={(e) => {
                  if (e.target === e.target.getStage()) e.target.container().style.cursor = "grabbing";
                }}
                onDragEnd={(e) => {
                  if (e.target !== e.target.getStage()) return;
                  e.target.container().style.cursor = "";
                  setView((v) => ({ ...v, x: e.target.x(), y: e.target.y() }));
                }}
                onClick={(e) => {
                  if (e.target === e.target.getStage()) setSelectedNumber(null);
                }}
                onTap={(e) => {
                  if (e.target === e.target.getStage()) setSelectedNumber(null);
                }}
              >
                <Layer>
                  {tables.map((table) => (
                    <TableShape
                      key={table.id}
                      table={table}
                      people={peopleIn(byTable.get(table.table_number) || [])}
                      isSelected={table.table_number === selectedNumber}
                      isHighlighted={table.table_number === highlightNumber}
                      scale={view.scale}
                      onSelect={() => openTable(table)}
                      onDragEnd={(x, y) => handleDragEnd(table.id, x, y)}
                    />
                  ))}
                </Layer>
              </Stage>
            )}

            {tables.length === 0 && (
              <div className="absolute inset-0 flex items-center justify-center p-6 pointer-events-none">
                <div className="bg-card/95 border border-line rounded-2xl px-8 py-6 text-center shadow-card pointer-events-auto max-w-xs">
                  <p className="text-sm font-semibold text-content mb-1">Salón vacío</p>
                  <p className="text-xs text-muted mb-4">Agrega mesas para empezar a ubicar a los invitados</p>
                  <button type="button" onClick={handleAddTable} className="min-h-11 bg-ink dark:bg-gold dark:text-ink text-white text-sm font-semibold px-5 rounded-xl">
                    Agregar primera mesa
                  </button>
                </div>
              </div>
            )}

            <p className="absolute top-2 left-3 text-[11px] text-muted pointer-events-none hidden md:block">
              Arrastra el fondo para moverte · rueda para acercar · arrastra una mesa para ubicarla
            </p>

            {!(selectedTable && stageSize.width < 768) && (
              <EditorToolbar
                onAdd={handleAddTable}
                onZoomIn={() => zoomAround(ZOOM_STEP)}
                onZoomOut={() => zoomAround(1 / ZOOM_STEP)}
                onFit={fitAll}
                canZoomIn={view.scale < MAX_ZOOM}
                canZoomOut={view.scale > MIN_ZOOM}
              />
            )}
          </div>
        ) : (
          <div className="flex-1 min-w-0 flex flex-col">
            <div className="px-4 md:px-6 pt-4 flex justify-end">
              <button type="button" onClick={handleAddTable} className="min-h-11 px-4 rounded-xl bg-ink dark:bg-gold dark:text-ink text-white text-sm font-semibold">
                + Agregar mesa
              </button>
            </div>
            <TableList
              tables={tables}
              byTable={byTable}
              unseated={unseated}
              selectedNumber={selectedNumber}
              onSelect={openTable}
              onMove={handleMove}
            />
          </div>
        )}

        {selectedTable && (
          <TablePanel
            key={selectedTable.id}
            table={selectedTable}
            tables={tables}
            seated={byTable.get(selectedTable.table_number) || []}
            unseated={unseated}
            onMove={handleMove}
            onDelete={() => setConfirmDelete(selectedTable)}
            onClose={() => {
              setSelectedNumber(null);
              setHighlightNumber(null);
            }}
          />
        )}
      </div>

      {confirmDelete && (
        <DeleteTableDialog
          table={confirmDelete}
          people={peopleIn(byTable.get(confirmDelete.table_number) || [])}
          onCancel={() => setConfirmDelete(null)}
          onConfirm={handleDeleteTable}
        />
      )}

      <Toast message={notice?.message || null} tone={notice?.tone} />
    </div>
  );
}

function DeleteTableDialog({
  table,
  people,
  onCancel,
  onConfirm,
}: {
  table: VenueTable;
  people: number;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  return (
    <div className="fixed inset-0 z-[60] bg-ink/40 backdrop-blur-sm flex items-center justify-center p-5">
      <div className="absolute inset-0" onClick={onCancel} />
      <div role="alertdialog" aria-modal="true" aria-labelledby="delete-table-title" className="relative bg-card rounded-2xl shadow-lift p-6 max-w-sm w-full">
        <h2 id="delete-table-title" className="font-serif text-lg text-content text-center">
          ¿Eliminar la mesa {table.table_number}?
        </h2>
        <p className="text-sm text-muted text-center mt-2 mb-6">
          {people > 0
            ? `${people} ${people === 1 ? "persona quedará" : "personas quedarán"} sin mesa y tendrás que ubicarlas de nuevo.`
            : "La mesa está vacía."}
        </p>
        <div className="flex gap-3">
          <button type="button" autoFocus onClick={onCancel} className="flex-1 min-h-11 bg-field text-content-soft rounded-xl text-sm font-semibold">
            Cancelar
          </button>
          <button type="button" onClick={onConfirm} className="flex-1 min-h-11 bg-rose-600 text-white rounded-xl text-sm font-semibold">
            Eliminar
          </button>
        </div>
      </div>
    </div>
  );
}
