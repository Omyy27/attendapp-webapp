"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import Link from "next/link";
import { useSupabase } from "@/lib/use-supabase";
import { AnalyticsRing } from "@/components/analytics-ring";
import { GuestCard, type Guest } from "@/components/guest-card";
import { AddGuestModal } from "@/components/add-guest-modal";
import { EditGuestModal } from "@/components/edit-guest-modal";
import { DeleteConfirm } from "@/components/delete-confirm";
import { useDriverTour } from "@/lib/use-driver-tour";
import { UserAvatar } from "@/components/user-avatar";
import { canManageEvent } from "@/lib/roles";

const dashboardSteps = [
  { element: "#tour-header", popover: { title: "Bienvenido a Attendapp", description: "Aquí ves el nombre de tu evento y notificaciones." } },
  { element: "#tour-user-avatar", popover: { title: "Tu perfil", description: "Toca tu avatar para ver tu perfil y cerrar sesión." } },
  { element: "#tour-analytics", popover: { title: "Resumen del día", description: "Llegadas, pendientes y mesas activas en tiempo real." } },
  { element: "#tour-actions", popover: { title: "Acciones rápidas", description: "Descarga el Excel con los enlaces de invitación o agrega nuevos invitados." } },
  { element: "#tour-search", popover: { title: "Busca y filtra", description: "Filtra por nombre, mesa o estado de confirmación." } },
  { element: "#tour-guest-list", popover: { title: "Tu padrón", description: "Lista completa con el estado de cada invitado. Toca un nombre para ver detalles." } },
  { element: "#tour-nav", popover: { title: "Navegación", description: "Accede a Invitados, Escanear y Enviar pases desde aquí." } },
];

const filters = ["Todos", "Confirmados", "Abrieron", "Sin confirmar"];

export default function DashboardPage() {
  const [activeFilter, setActiveFilter] = useState("Todos");
  const [searchQuery, setSearchQuery] = useState("");
  const [guests, setGuests] = useState<Guest[]>([]);
  const [weddingId, setWeddingId] = useState("");
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);

  const [showEditModal, setShowEditModal] = useState(false);
  const [editingGuest, setEditingGuest] = useState<Guest | null>(null);

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [deletingGuest, setDeletingGuest] = useState<Guest | null>(null);
  const [deleteLoading, setDeleteLoading] = useState(false);

  const [coupleName, setCoupleName] = useState("Mi evento");
  const [currentTime, setCurrentTime] = useState("");
  const [activeTables, setActiveTables] = useState(0);
  const [tableFilter, setTableFilter] = useState("Todas");
  // Filtro por quién invitó: null = todos
  const [sideFilter, setSideFilter] = useState<"bride" | "groom" | null>(null);
  const [hasSides, setHasSides] = useState(false);
  const [childFilter, setChildFilter] = useState(false);
  const [page, setPage] = useState(1);
  const [role, setRole] = useState("organizer");

  const ITEMS_PER_PAGE = 20;

  const supabase = useSupabase();
  const { startTour } = useDriverTour("dashboard", dashboardSteps);

  useEffect(() => {
    const timer = setTimeout(() => startTour(), 800);
    return () => clearTimeout(timer);
  }, [startTour]);

  const fetchData = useCallback(async (opts?: { silent?: boolean }) => {
    const silent = opts?.silent ?? false;
    if (!silent) setLoading(true);

    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    let { data: organizer } = await supabase
      .from("organizers")
      .select("*")
      .eq("user_id", user.id)
      .single();

    if (!organizer) {
      const { data: newOrg } = await supabase
        .from("organizers")
        .insert({
          user_id: user.id,
          name: user.email?.split("@")[0] || "Organizador",
          email: user.email || "",
          role: "organizer",
        })
        .select()
        .single();
      organizer = newOrg;
    }

    if (!organizer) { setLoading(false); return; }

    if (!organizer.wedding_id) {
      const { data: wedding } = await supabase
        .from("weddings")
        .insert({
          title: "Nuestra boda",
          couple_name: "Novia y Novio",
          event_date: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
          venue_name: "Salón de fiestas",
        })
        .select()
        .single();

      if (wedding) {
        await supabase.from("organizers").update({ wedding_id: wedding.id }).eq("id", organizer.id);
        organizer.wedding_id = wedding.id;
      }
    }

    if (!organizer.wedding_id) { setLoading(false); return; }
    setWeddingId(organizer.wedding_id);
    setRole(organizer.role || "organizer");

    const [weddingResult, groupsWithSide] = await Promise.all([
      supabase.from("weddings").select("couple_name").eq("id", organizer.wedding_id).single(),
      supabase.from("guest_groups").select("id, name, table_number, pass_uuid, side").eq("wedding_id", organizer.wedding_id),
    ]);
    // Si falta la migración 011 (columna `side`), se carga sin ella
    const groupsResult = groupsWithSide.error
      ? await supabase.from("guest_groups").select("id, name, table_number, pass_uuid").eq("wedding_id", organizer.wedding_id)
      : groupsWithSide;
    setHasSides(!groupsWithSide.error);

    if (weddingResult.data) setCoupleName(weddingResult.data.couple_name);

    const groups = groupsResult.data;
    const groupMap = new Map();
    (groups || []).forEach((g) => groupMap.set(g.id, g));

    const groupIds = (groups || []).map((g) => g.id);

    let allGuests: Guest[] = [];
    if (groupIds.length > 0) {
      const { data: guestsData } = await supabase
        .from("guests")
        .select("*")
        .in("group_id", groupIds)
        .order("last_name");

      allGuests = (guestsData || []).map((g) => ({
        ...g,
        group: groupMap.get(g.group_id) || { name: "Grupo familiar", table_number: 0 },
      }));
    }

    setGuests(allGuests);

    const tableSet = new Set(
      (groups || []).filter((g) => g.table_number).map((g) => g.table_number)
    );
    setActiveTables(tableSet.size);

    setLoading(false);
  }, [supabase]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Contadores derivados de la lista (se actualizan con realtime)
  const { totalGuests, arrived, pendingCount, openedCount, confirmedCount, percentage, totalSlots } = useMemo(() => {
    const total = guests.length;
    const arr = guests.filter((g) => g.status === "checked_in").length;
    const opened = guests.filter((g) => g.status === "opened").length;
    // "Sin confirmar" incluye a quienes solo abrieron la carta
    const pend = guests.filter((g) => g.status === "pending").length + opened;
    const conf = guests.filter((g) => g.status === "confirmed").length;
    const slots = guests.reduce((sum, g) => sum + (g.slots ?? 1), 0);
    return {
      totalGuests: total,
      arrived: arr,
      pendingCount: pend,
      openedCount: opened,
      confirmedCount: conf,
      percentage: total > 0 ? Math.round((arr / total) * 100) : 0,
      totalSlots: slots,
    };
  }, [guests]);

  // Por invitación: cuántas personas tiene, cuántas faltan y cuántas ya confirmaron
  const groupStats = useMemo(() => {
    const map = new Map<string, { total: number; unconfirmed: number; confirmed: number }>();
    for (const g of guests) {
      const s = map.get(g.group_id) ?? { total: 0, unconfirmed: 0, confirmed: 0 };
      s.total += 1;
      if (g.status === "pending" || g.status === "opened") s.unconfirmed += 1;
      if (g.status === "confirmed") s.confirmed += 1;
      map.set(g.group_id, s);
    }
    return map;
  }, [guests]);

  const availableTables = useMemo(() => {
    const tables = new Set(guests.map((g) => g.group?.table_number).filter(Boolean));
    return Array.from(tables).sort((a, b) => a - b);
  }, [guests]);

  useEffect(() => {
    setCurrentTime(new Date().toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" }));
    const timer = setInterval(() => {
      setCurrentTime(new Date().toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" }));
    }, 60000);
    return () => clearInterval(timer);
  }, []);

  // Realtime: check-ins en vivo desde cualquier dispositivo
  useEffect(() => {
    const channel = supabase
      .channel("guests-rt")
      .on(
        "postgres_changes",
        { event: "UPDATE", schema: "public", table: "guests" },
        (payload: { new: Partial<Guest> & { id: string } }) => {
          const next = payload.new;
          setGuests((prev) =>
            prev.some((g) => g.id === next.id)
              ? prev.map((g) => (g.id === next.id ? { ...g, ...next, group: g.group } : g))
              : prev
          );
        }
      )
      .on(
        "postgres_changes",
        { event: "DELETE", schema: "public", table: "guests" },
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        (payload: any) => {
          // Eliminar en memoria, sin recargar la lista
          const id = payload?.old?.id as string | undefined;
          if (id) setGuests((prev) => prev.filter((g) => g.id !== id));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [supabase]);

  useEffect(() => { setPage(1); }, [searchQuery, activeFilter, tableFilter, sideFilter, childFilter]);

  // El filtro "Niños" solo aparece si hay niños marcados (migración 012)
  const hasChildren = useMemo(() => guests.some((g) => g.is_child), [guests]);

  const filteredGuests = useMemo(() => guests.filter((guest) => {
    const matchesSearch =
      searchQuery === "" ||
      `${guest.first_name} ${guest.last_name}`
        .toLowerCase()
        .includes(searchQuery.toLowerCase()) ||
      guest.group?.name.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesFilter =
      activeFilter === "Todos" ||
      (activeFilter === "Confirmados" && guest.status === "confirmed") ||
      (activeFilter === "Abrieron" && guest.status === "opened") ||
      (activeFilter === "Sin confirmar" && (guest.status === "pending" || guest.status === "opened"));

    const matchesTable =
      tableFilter === "Todas" || String(guest.group?.table_number) === tableFilter;

    const matchesSide =
      !sideFilter || (guest.group?.side === "groom" ? "groom" : "bride") === sideFilter;

    const matchesChild = !childFilter || !!guest.is_child;

    return matchesSearch && matchesFilter && matchesTable && matchesSide && matchesChild;
  }), [guests, searchQuery, activeFilter, tableFilter, sideFilter, childFilter]);

  const totalPages = Math.ceil(filteredGuests.length / ITEMS_PER_PAGE);
  const paginatedGuests = useMemo(() => filteredGuests.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE), [filteredGuests, page]);

  const handleEditClick = useCallback((guest: Guest) => {
    setEditingGuest(guest);
    setShowEditModal(true);
  }, []);

  const handleDeleteClick = useCallback((guest: Guest) => {
    setDeletingGuest(guest);
    setShowDeleteConfirm(true);
  }, []);

  const handleQRClick = useCallback((guest: Guest) => {
    if (guest.group?.pass_uuid) {
      window.open(`/pase/${guest.group.pass_uuid}`, "_blank");
    }
  }, []);

  // El organizador confirma la invitación completa (p. ej. cuando respondieron por
  // WhatsApp a quien la envió). No toca a quienes ya llegaron o ya estaban confirmados.
  async function handleConfirmGroup(guest: Guest) {
    const isPending = (g: Guest) => g.status === "pending" || g.status === "opened";
    setGuests((prev) =>
      prev.map((g) => (g.group_id === guest.group_id && isPending(g) ? { ...g, status: "confirmed" } : g))
    );
    const { error } = await supabase
      .from("guests")
      .update({ status: "confirmed" })
      .eq("group_id", guest.group_id)
      .in("status", ["pending", "opened"]);
    if (error) fetchData({ silent: true });
  }

  // Deshace la confirmación de la invitación: vuelve a "Abrió la carta" si la
  // abrieron, o a "Sin confirmar". Quienes ya llegaron no cambian.
  async function handleUnconfirmGroup(guest: Guest) {
    setGuests((prev) =>
      prev.map((g) =>
        g.group_id === guest.group_id && g.status === "confirmed"
          ? { ...g, status: g.opened_at ? "opened" : "pending" }
          : g
      )
    );
    const [opened, pending] = await Promise.all([
      supabase.from("guests").update({ status: "opened" })
        .eq("group_id", guest.group_id).eq("status", "confirmed").not("opened_at", "is", null),
      supabase.from("guests").update({ status: "pending" })
        .eq("group_id", guest.group_id).eq("status", "confirmed").is("opened_at", null),
    ]);
    if (opened.error || pending.error) fetchData({ silent: true });
  }

  async function handleDeleteConfirm() {
    if (!deletingGuest) return;

    const deletedId = deletingGuest.id;
    setDeleteLoading(true);

    try {
      const { error } = await supabase
        .from("guests")
        .delete()
        .eq("id", deletedId);

      setShowDeleteConfirm(false);
      setDeletingGuest(null);

      if (error) {
        // Respaldo: recarga silenciosa si el borrado falló
        fetchData({ silent: true });
      } else {
        // Optimista: quitar de la lista sin recargar
        setGuests((prev) => prev.filter((g) => g.id !== deletedId));
      }
    } catch {
      fetchData({ silent: true });
    } finally {
      setDeleteLoading(false);
    }
  }

  // Optimista: parchear el invitado editado sin recargar la lista
  function handleGuestUpdated(updated: {
    id: string;
    first_name: string;
    last_name: string;
    phone?: string | null;
    email?: string | null;
    group_id: string;
    slots: number;
    is_child?: boolean;
  }) {
    setShowEditModal(false);
    setEditingGuest(null);
    setGuests((prev) =>
      prev.map((g) =>
        g.id === updated.id
          ? {
              ...g,
              first_name: updated.first_name,
              last_name: updated.last_name,
              phone: updated.phone ?? undefined,
              email: updated.email ?? undefined,
              group_id: updated.group_id,
              slots: updated.slots,
              ...(updated.is_child !== undefined ? { is_child: updated.is_child } : {}),
            }
          : g
      )
    );
  }

  // Excel con los enlaces de invitación de todo el evento (lo genera el servidor)
  const [excelState, setExcelState] = useState<"idle" | "loading" | "error">("idle");
  async function handleDownloadExcel() {
    setExcelState("loading");
    try {
      const res = await fetch("/api/export/invitations");
      if (!res.ok) throw new Error(String(res.status));
      const blob = await res.blob();
      const name =
        /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "")?.[1] ||
        "invitaciones-enlaces.xlsx";
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setExcelState("idle");
    } catch {
      setExcelState("error");
    }
  }

  return (
    <div className="min-h-screen bg-surface pb-28 md:pb-10">
      <div className="max-w-md md:max-w-4xl mx-auto">
        {/* Header */}
        <header id="tour-header" className="sticky top-0 z-30 bg-surface/90 backdrop-blur-md px-5 md:px-8 pt-[calc(1.25rem+env(safe-area-inset-top,0px))] pb-3 flex items-center justify-between border-b border-line-strong/70">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-full bg-ink text-gold flex items-center justify-center">
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
              </svg>
            </span>
            <div>
              <p className="text-[11px] uppercase tracking-[0.2em] text-muted font-semibold">
                {coupleName}
              </p>
              <h1 className="font-serif text-xl leading-none text-content">Attendapp</h1>
            </div>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              onClick={() => startTour(true)}
              className="w-10 h-10 rounded-full bg-card border border-line-strong flex items-center justify-center text-muted shadow-card hover:bg-field transition-colors"
              title="Mostrar tutorial"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" />
                <path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
            </button>
            <Link
              href="/ajustes"
              className="w-10 h-10 rounded-full bg-card border border-line-strong flex items-center justify-center text-muted shadow-card hover:bg-field transition-colors"
              title="Ajustes del evento"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="3" />
                <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z" />
              </svg>
            </Link>
            <span id="tour-user-avatar"><UserAvatar name={coupleName} /></span>
          </div>
        </header>

        {/* Analytics */}
        <section id="tour-analytics" className="px-5 md:px-8 pt-5 pb-1">
          <div className="flex items-center justify-between mb-3">
            <h2 className="font-serif text-lg text-content">Resumen del dia</h2>
            <span className="text-xs text-muted font-medium" suppressHydrationWarning>
              {currentTime}
            </span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <div className="bg-card rounded-2xl p-4 border border-line shadow-card flex items-center gap-3">
              <AnalyticsRing percentage={percentage} />
              <div>
                <p className="text-2xl font-bold text-content leading-none">
                  {arrived}
                  <span className="text-base text-muted-soft font-medium">/{totalSlots}</span>
                </p>
                <p className="text-xs text-muted mt-1 font-medium" suppressHydrationWarning>Llegaron · {totalGuests} invitados</p>
              </div>
            </div>

            <div className="bg-card rounded-2xl p-4 border border-line shadow-card flex items-center gap-3">
              <span className="w-11 h-11 rounded-full bg-gold-faint text-gold-deep dark:bg-gold/15 dark:text-gold flex items-center justify-center shrink-0">
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <polyline points="16 11 18 13 22 9" />
                </svg>
              </span>
              <div>
                <p className="text-2xl font-bold text-content leading-none">{confirmedCount}</p>
                <p className="text-xs text-muted font-medium">Confirmados</p>
              </div>
            </div>

            <div className="bg-card rounded-2xl p-4 border border-line shadow-card flex items-center gap-3">
              <span className="w-11 h-11 rounded-full bg-amber-50 text-amber-500 dark:bg-amber-500/15 dark:text-amber-400 flex items-center justify-center shrink-0">
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
              </span>
              <div>
                <p className="text-2xl font-bold text-content leading-none">{pendingCount}</p>
                <p className="text-xs text-muted font-medium">
                  Sin confirmar{openedCount > 0 ? ` · ${openedCount} abrieron` : ""}
                </p>
              </div>
            </div>

            <div className="bg-ink rounded-2xl p-4 shadow-lift dark:ring-1 dark:ring-gold/30 flex items-center gap-3">
              <span className="w-11 h-11 rounded-full bg-white/10 text-gold flex items-center justify-center shrink-0">
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <rect x="3" y="3" width="7" height="7" />
                  <rect x="14" y="3" width="7" height="7" />
                  <rect x="3" y="14" width="7" height="7" />
                  <rect x="14" y="14" width="7" height="7" />
                </svg>
              </span>
              <div>
                <p className="text-2xl font-bold text-white leading-none">{activeTables}</p>
                <p className="text-xs text-muted-soft font-medium">Mesas activas</p>
              </div>
            </div>
          </div>
        </section>

        {/* Quick Actions */}
        {canManageEvent(role) && (
        <section id="tour-actions" className="px-5 md:px-8 pt-5 pb-1">
          <div className="flex gap-3">
            <button
              onClick={handleDownloadExcel}
              disabled={excelState === "loading"}
              className="flex-1 bg-ink dark:bg-gold dark:text-ink text-white rounded-xl py-3 px-4 flex items-center justify-center gap-2 text-sm font-semibold shadow-lift hover:bg-ink-light dark:hover:bg-gold-deep transition-colors disabled:opacity-50"
            >
              <svg className="w-4 h-4 text-gold" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
              {excelState === "loading" ? "Generando…" : "Descargar Excel"}
            </button>
            <button
              onClick={() => setShowAddModal(true)}
              className="bg-card border border-line-strong text-content-soft rounded-xl py-3 px-4 flex items-center justify-center gap-2 text-sm font-semibold shadow-card hover:bg-field transition-colors"
            >
              <svg className="w-4 h-4 text-sky" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              Agregar
            </button>
          </div>
          {excelState === "error" && (
            <p className="mt-2 text-xs text-rose-600" role="alert">
              No se pudo generar el Excel. Intenta de nuevo.
            </p>
          )}
        </section>
        )}

        {/* Search & Filters */}
        <section id="tour-search" className="px-5 md:px-8 pt-4 pb-1 space-y-2">
          <div className="relative">
            <svg className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-soft" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              type="text"
              placeholder="Buscar por nombre o grupo familiar..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-card border border-line-strong rounded-xl pl-11 pr-4 py-3 text-base text-content placeholder:text-muted-soft focus:outline-none focus:ring-2 focus:ring-ink/10 focus:border-ink/20 shadow-card"
            />
          </div>
          <div className="flex gap-1.5 overflow-x-auto no-scrollbar items-center">
            {filters.map((filter) => (
              <button
                key={filter}
                onClick={() => setActiveFilter(filter)}
                className={`whitespace-nowrap text-xs font-semibold px-3 py-1.5 rounded-full transition-colors ${
                  activeFilter === filter
                    ? "bg-ink text-white dark:bg-gold dark:text-ink"
                    : "bg-card border border-line-strong text-content-soft hover:bg-field"
                }`}
              >
                {filter}
              </button>
            ))}
            {hasSides && (
              <>
                <span className="w-px h-4 bg-line-strong mx-0.5 shrink-0" />
                {([["bride", "Novia"], ["groom", "Novio"]] as const).map(([side, label]) => (
                  <button
                    key={side}
                    onClick={() => setSideFilter((cur) => (cur === side ? null : side))}
                    aria-pressed={sideFilter === side}
                    className={`whitespace-nowrap text-xs font-semibold px-3 py-1.5 rounded-full transition-colors ${
                      sideFilter === side
                        ? "bg-ink text-white dark:bg-gold dark:text-ink"
                        : "bg-card border border-line-strong text-content-soft hover:bg-field"
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </>
            )}
            {hasChildren && (
              <button
                onClick={() => setChildFilter((cur) => !cur)}
                aria-pressed={childFilter}
                className={`whitespace-nowrap text-xs font-semibold px-3 py-1.5 rounded-full transition-colors ${
                  childFilter
                    ? "bg-ink text-white dark:bg-gold dark:text-ink"
                    : "bg-card border border-line-strong text-content-soft hover:bg-field"
                }`}
              >
                Niños
              </button>
            )}
            {availableTables.length > 0 && (
              <>
                <span className="w-px h-4 bg-line-strong mx-0.5 shrink-0" />
                <button
                  onClick={() => setTableFilter("Todas")}
                  className={`whitespace-nowrap text-xs font-semibold px-3 py-1.5 rounded-full transition-colors ${
                    tableFilter === "Todas"
                      ? "bg-ink text-white dark:bg-gold dark:text-ink"
                      : "bg-card border border-line-strong text-content-soft hover:bg-field"
                  }`}
                >
                  Todas
                </button>
                {availableTables.map((t) => (
                  <button
                    key={t}
                    onClick={() => setTableFilter(String(t))}
                    className={`whitespace-nowrap text-xs font-semibold px-3 py-1.5 rounded-full transition-colors ${
                      tableFilter === String(t)
                        ? "bg-ink text-white dark:bg-gold dark:text-ink"
                        : "bg-card border border-line-strong text-content-soft hover:bg-field"
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </>
            )}
          </div>
        </section>

        {/* Guest List */}
        <section id="tour-guest-list" className="px-5 md:px-8 pt-3 space-y-3">
          <div className="flex items-center justify-between px-1">
            <h2 className="font-serif text-lg text-content">Padron</h2>
            <span className="text-xs text-muted font-medium" suppressHydrationWarning>
              {filteredGuests.length === totalGuests
                ? `${totalGuests} invitados`
                : `${filteredGuests.length} de ${totalGuests}`}
            </span>
          </div>

          {loading ? (
            <div className="text-center py-10 text-muted-soft text-sm">Cargando invitados...</div>
          ) : filteredGuests.length === 0 ? (
            <div className="text-center py-10">
              <div className="w-16 h-16 rounded-full bg-field flex items-center justify-center mx-auto mb-4">
                <svg className="w-8 h-8 text-muted-soft" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                  <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" />
                  <circle cx="9" cy="7" r="4" />
                  <line x1="19" y1="8" x2="19" y2="14" />
                  <line x1="22" y1="11" x2="16" y2="11" />
                </svg>
              </div>
              <p className="text-sm font-medium text-content-soft">No hay invitados</p>
              <p className="text-xs text-muted-soft mt-1">
                Agrega tu primer invitado para empezar
              </p>
            </div>
          ) : (
            <div className="space-y-3 md:grid md:grid-cols-2 md:gap-3 md:space-y-0">
              {paginatedGuests.map((guest) => (
                <GuestCard
                  key={guest.id}
                  guest={guest}
                  showActions={canManageEvent(role)}
                  onQRClick={() => handleQRClick(guest)}
                  groupSize={groupStats.get(guest.group_id)?.total}
                  groupUnconfirmed={groupStats.get(guest.group_id)?.unconfirmed}
                  groupConfirmed={groupStats.get(guest.group_id)?.confirmed}
                  onConfirmGroup={() => handleConfirmGroup(guest)}
                  onUnconfirmGroup={() => handleUnconfirmGroup(guest)}
                  onEditClick={() => handleEditClick(guest)}
                  onDeleteClick={() => handleDeleteClick(guest)}
                />
              ))}
            </div>
          )}

          {/* Pagination */}
          {!loading && filteredGuests.length > ITEMS_PER_PAGE && (
            <div className="flex items-center justify-between pt-2 pb-4">
              <button
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
                className="flex items-center gap-1 px-3 py-2 text-xs font-semibold text-content-soft bg-card border border-line-strong rounded-lg shadow-card disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M15 18l-6-6 6-6" />
                </svg>
                Anterior
              </button>
              <span className="text-xs text-muted dark:text-muted-soft font-medium">
                {((page - 1) * ITEMS_PER_PAGE) + 1}–{Math.min(page * ITEMS_PER_PAGE, filteredGuests.length)} de {filteredGuests.length}
              </span>
              <button
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
                className="flex items-center gap-1 px-3 py-2 text-xs font-semibold text-content-soft bg-card border border-line-strong rounded-lg shadow-card disabled:opacity-40 disabled:cursor-not-allowed"
              >
                Siguiente
                <svg className="w-3.5 h-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M9 18l6-6-6-6" />
                </svg>
              </button>
            </div>
          )}
        </section>
      </div>

      {weddingId && (
        <AddGuestModal
          isOpen={showAddModal}
          onClose={() => setShowAddModal(false)}
          onGuestAdded={() => fetchData({ silent: true })}
          weddingId={weddingId}
        />
      )}

      <EditGuestModal
        isOpen={showEditModal}
        onClose={() => { setShowEditModal(false); setEditingGuest(null); }}
        onGuestUpdated={handleGuestUpdated}
        guest={editingGuest}
      />

      <DeleteConfirm
        isOpen={showDeleteConfirm}
        onClose={() => { setShowDeleteConfirm(false); setDeletingGuest(null); }}
        onConfirm={handleDeleteConfirm}
        guestName={deletingGuest ? `${deletingGuest.first_name} ${deletingGuest.last_name}` : ""}
        loading={deleteLoading}
      />
    </div>
  );
}
