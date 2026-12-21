"use client";

import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import Link from "next/link";
import { useSupabase } from "@/lib/use-supabase";
import { Avatar } from "@/components/ui/avatar";
import { fold, formatGuestNames, guestDisplayNames, orderInvitationGuests } from "@/lib/event-format";
import { formatEntryTime, postCheckin, type GuestStatus } from "@/lib/checkin";

interface SearchGuest {
  id: string;
  name: string;
  initials: string;
  status: GuestStatus;
  checked_in_at: string | null;
  pass_uuid: string;
  table_number: number | null;
  /** Nombres de la invitación: "Rafael Fernandez y Esposa" */
  invitation: string;
  /** Nombre propio e invitación sin tildes, para filtrar */
  haystack: string;
}

const MAX_RESULTS = 30;

export default function BackupSearchPage() {
  const [query, setQuery] = useState("");
  const [guests, setGuests] = useState<SearchGuest[] | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [lastCheckin, setLastCheckin] = useState<{ name: string; time: string } | null>(null);
  const reloadTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const supabase = useSupabase();

  // La lista completa se carga una vez y se filtra en el teléfono: resultados al instante
  const loadGuests = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return setLoadError(true);

    const { data: organizer } = await supabase
      .from("organizers")
      .select("wedding_id")
      .eq("user_id", user.id)
      .single();
    if (!organizer?.wedding_id) return setLoadError(true);

    const { data: groups, error } = await supabase
      .from("guest_groups")
      .select("name, pass_uuid, table_number, guests(id, first_name, last_name, status, checked_in_at, created_at)")
      .eq("wedding_id", organizer.wedding_id);
    if (error) return setLoadError(true);

    const list = groups.flatMap((group) => {
      const members = orderInvitationGuests(group.name, group.guests);
      const names = guestDisplayNames(members);
      const invitation = formatGuestNames(members);
      return members.map((g, i): SearchGuest => {
        const words = names[i].split(/\s+/);
        return {
          id: g.id,
          name: names[i],
          initials: `${words[0]?.charAt(0) || ""}${words[1]?.charAt(0) || ""}`,
          status: g.status || "pending",
          checked_in_at: g.checked_in_at,
          pass_uuid: group.pass_uuid,
          table_number: group.table_number,
          invitation,
          haystack: fold(`${g.first_name || ""} ${g.last_name || ""} ${invitation} ${group.name}`),
        };
      });
    });
    list.sort((a, b) => a.name.localeCompare(b.name, "es"));
    setGuests(list);
    setLoadError(false);
  }, [supabase]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial de datos
    loadGuests();
  }, [loadGuests]);

  // Realtime: entradas registradas desde otros teléfonos
  useEffect(() => {
    const reloadSoon = () => {
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
      reloadTimerRef.current = setTimeout(() => loadGuests(), 800);
    };
    const channel = supabase
      .channel("scanner-search-rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "guests" }, reloadSoon)
      .subscribe();
    return () => {
      if (reloadTimerRef.current) clearTimeout(reloadTimerRef.current);
      supabase.removeChannel(channel);
    };
  }, [supabase, loadGuests]);

  const hasQuery = query.trim().length >= 2;
  const matches = useMemo(() => {
    const words = fold(query).split(" ").filter(Boolean);
    if (!guests || !hasQuery) return [];
    return guests.filter((g) => words.every((w) => g.haystack.includes(w)));
  }, [guests, query, hasQuery]);
  const results = matches.slice(0, MAX_RESULTS);

  async function handleCheckin(guest: SearchGuest) {
    if (busyId) return;
    setBusyId(guest.id);
    setActionError(null);
    const outcome = await postCheckin({
      uuid: guest.pass_uuid,
      guest_ids: [guest.id],
      method: "manual",
    });
    setBusyId(null);

    if (outcome.result !== "valid" && outcome.result !== "already_used") {
      setActionError("message" in outcome ? outcome.message : "No se pudo registrar la entrada");
      return;
    }
    const time = outcome.group.guests.find((g) => g.id === guest.id)?.checked_in_at || null;
    setGuests((prev) =>
      prev?.map((g) => (g.id === guest.id ? { ...g, status: "checked_in", checked_in_at: time } : g)) ?? prev
    );
    if (outcome.result === "valid") {
      setLastCheckin({ name: guest.name, time: formatEntryTime(time) });
    } else {
      setActionError(`${guest.name}: ${outcome.message}`);
    }
  }

  return (
    <div className="min-h-screen bg-surface pb-28 md:pb-10">
      <div className="max-w-md md:max-w-2xl mx-auto min-h-screen">
        {/* Header */}
        <header className="sticky top-0 z-30 bg-card/90 backdrop-blur-md px-5 md:px-8 pt-5 pb-4 border-b border-line-strong/70">
          <div className="flex items-center gap-3 mb-4">
            <Link
              href="/scanner"
              className="w-9 h-9 rounded-full bg-card border border-line-strong flex items-center justify-center text-muted shadow-card shrink-0"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="m12 19-7-7 7-7" />
                <path d="M19 12H5" />
              </svg>
            </Link>
            <div>
              <p className="text-[10px] uppercase tracking-[0.2em] text-muted font-semibold">
                Alternativa
              </p>
              <h1 className="font-serif text-lg leading-none text-content">Buscar por nombre</h1>
            </div>
          </div>

          {/* Search Bar */}
          <div className="relative">
            <svg className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-soft" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <circle cx="11" cy="11" r="8" />
              <path d="m21 21-4.3-4.3" />
            </svg>
            <input
              type="text"
              autoFocus
              autoComplete="off"
              autoCorrect="off"
              enterKeyHint="search"
              aria-label="Buscar invitado por nombre"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Nombre y apellido..."
              className="w-full bg-field border border-line-strong rounded-xl pl-11 pr-10 py-3.5 text-base text-content placeholder:text-muted-soft focus:outline-none focus:ring-2 focus:ring-sky/40 focus:border-sky/40"
            />
            {query && (
              <button
                onClick={() => setQuery("")}
                aria-label="Borrar búsqueda"
                className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-soft hover:text-content-soft"
              >
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2C6.47 2 2 6.47 2 12s4.47 10 10 10 10-4.47 10-10S17.53 2 12 2zm5 13.59L15.59 17 12 13.41 8.41 17 7 15.59 10.59 12 7 8.41 8.41 7 12 10.59 15.59 7 17 8.41 13.41 12 17 15.59z" />
                </svg>
              </button>
            )}
          </div>
        </header>

        {/* Explainer */}
        <section className="px-5 md:px-8 pt-4">
          <div className="flex items-start gap-2.5 bg-sky/5 border border-sky/20 rounded-xl p-3.5">
            <svg className="w-5 h-5 text-sky shrink-0 mt-0.5" viewBox="0 0 24 24" fill="currentColor">
              <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm1 15h-2v-6h2v6zm0-8h-2V7h2v2z" />
            </svg>
            <p className="text-xs text-content-soft leading-relaxed">
              Usalo cuando un invitado no tenga acceso a su QR. Busca por nombre y marca su
              entrada manualmente — queda registrado igual que un escaneo.
            </p>
          </div>
        </section>

        {/* Results */}
        <section className="px-5 md:px-8 pt-4">
          {actionError && (
            <p role="alert" className="mb-3 rounded-xl bg-rose-600 text-white text-sm font-medium px-4 py-3">
              {actionError}
            </p>
          )}

          {hasQuery && guests && (
            <p className="text-xs font-semibold text-muted-soft uppercase tracking-wide mb-2.5">
              {`${matches.length} resultado${matches.length !== 1 ? "s" : ""}`}
              {matches.length > MAX_RESULTS && ` · se muestran ${MAX_RESULTS}`}
            </p>
          )}

          <div className="space-y-2.5">
            {results.map((result) => (
              <article
                key={result.id}
                className="bg-card border border-line rounded-xl p-3.5 shadow-card flex items-center gap-3"
              >
                <Avatar
                  initials={result.initials}
                  variant={result.status === "checked_in" ? "emerald" : "gold"}
                />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold text-content break-words">{result.name}</p>
                  <p className="text-xs text-muted mt-0.5 break-words">
                    {[
                      result.table_number && `Mesa ${result.table_number}`,
                      result.invitation !== result.name && result.invitation,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {(result.status === "pending" || result.status === "opened") && (
                    <span className="inline-block mt-1 text-[11px] font-semibold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full">
                      Sin confirmar
                    </span>
                  )}
                </div>
                {result.status !== "checked_in" ? (
                  <button
                    type="button"
                    disabled={!!busyId}
                    onClick={() => handleCheckin(result)}
                    className="min-h-12 bg-ink dark:bg-gold dark:text-ink text-white text-xs font-semibold px-3.5 rounded-lg whitespace-nowrap hover:bg-ink-light dark:hover:bg-gold-deep transition-colors shrink-0 disabled:opacity-60"
                  >
                    {busyId === result.id ? "Registrando…" : "Registrar llegada"}
                  </button>
                ) : (
                  <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1.5 rounded-full whitespace-nowrap shrink-0">
                    Ya entró{result.checked_in_at && ` · ${formatEntryTime(result.checked_in_at)}`}
                  </span>
                )}
              </article>
            ))}
          </div>

          {loadError && !guests ? (
            <div className="text-center py-10">
              <p className="text-sm text-muted">No se pudo cargar la lista de invitados</p>
              <button
                type="button"
                onClick={() => loadGuests()}
                className="mt-3 min-h-12 px-5 rounded-xl border border-line-strong text-sm font-semibold text-content"
              >
                Reintentar
              </button>
            </div>
          ) : !guests ? (
            <p className="text-center py-10 text-sm text-muted">Cargando la lista…</p>
          ) : !hasQuery ? (
            <p className="text-center py-10 text-sm text-muted">Escribe al menos 2 letras para buscar</p>
          ) : (
            results.length === 0 && (
              <div className="text-center py-10">
                <p className="text-sm text-muted">No se encontraron invitados</p>
                <p className="text-xs text-muted mt-1">Prueba solo con el nombre o el apellido</p>
              </div>
            )
          )}
        </section>

        {/* Last check-in */}
        {lastCheckin && (
          <section className="px-5 md:px-8 pt-6">
            <p className="text-xs font-semibold text-muted-soft uppercase tracking-wide mb-2.5">
              Ultimo registro manual
            </p>
            <div className="bg-emerald-500 rounded-2xl shadow-lift p-4 flex items-center gap-3.5">
              <span className="w-11 h-11 rounded-full bg-white/20 flex items-center justify-center shrink-0">
                <svg className="w-5 h-5 text-white" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
                </svg>
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-white font-bold text-sm leading-tight">Entrada confirmada</p>
                <p className="text-white/85 text-xs font-medium truncate">
                  {lastCheckin.name} · registrado manualmente · {lastCheckin.time}
                </p>
              </div>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
