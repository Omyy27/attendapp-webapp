"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import Link from "next/link";
import { useSupabase } from "@/lib/use-supabase";
import { useDriverTour } from "@/lib/use-driver-tour";
import { UserAvatar } from "@/components/user-avatar";
import { QrCamera } from "@/components/scanner/qr-camera";
import { ScanResult, type ScanPhase } from "@/components/scanner/scan-result";
import { postCheckin, type CheckinRequest } from "@/lib/checkin";
import { isMuted, playFeedback, setMuted, unlockSound } from "@/lib/scan-feedback";

const scannerSteps = [
  { element: "#tour-scanner-camera", popover: { title: "Escanea códigos QR", description: "Apunta al código QR del pase. Si la invitación es de 2 o más personas, elige quién entra." } },
  { element: "#tour-scanner-stats", popover: { title: "Estadísticas en tiempo real", description: "Llegadas, rechazados y pendientes del día." } },
  { element: "#tour-scanner-search", popover: { title: "Buscador de respaldo", description: "Si el invitado no tiene código QR, búscalo por nombre." } },
  { element: "#tour-nav", popover: { title: "Navegación", description: "Cambia entre secciones desde la barra inferior." } },
];

/** Tiempo que se ve "Puede pasar" antes de seguir escaneando */
const AUTO_NEXT_MS = 1500;

const uuidFromCode = (text: string) => text.replace(/^ATTENDAPP-/i, "").trim();

export default function ScannerPage() {
  const [phase, setPhase] = useState<ScanPhase>({ kind: "scanning" });
  const [stats, setStats] = useState({ valid: 0, rejected: 0, remaining: 0 });
  const [organizerName, setOrganizerName] = useState("");
  const [muted, setMutedState] = useState(false);
  const mutedRef = useRef(false);
  const statsTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const supabase = useSupabase();
  const { startTour } = useDriverTour("scanner", scannerSteps);

  useEffect(() => {
    const timer = setTimeout(() => startTour(), 800);
    return () => clearTimeout(timer);
  }, [startTour]);

  // Preferencia guardada, y sonido listo desde el primer toque (lo exige el iPhone)
  useEffect(() => {
    const timer = setTimeout(() => {
      mutedRef.current = isMuted();
      setMutedState(mutedRef.current);
    }, 0);
    window.addEventListener("pointerup", unlockSound);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("pointerup", unlockSound);
    };
  }, []);

  const toggleMuted = () => {
    mutedRef.current = !muted;
    setMutedState(!muted);
    setMuted(!muted);
  };

  const fetchStats = useCallback(async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;

    const { data: organizer } = await supabase
      .from("organizers")
      .select("wedding_id, name")
      .eq("user_id", user.id)
      .single();

    if (organizer?.name) setOrganizerName(organizer.name);
    if (!organizer?.wedding_id) return;

    const [guestsResult, rejectedResult] = await Promise.all([
      supabase
        .from("guest_groups")
        .select("guests(status)")
        .eq("wedding_id", organizer.wedding_id),
      supabase
        .from("scan_logs")
        .select("id, guest_groups!inner(wedding_id)", { count: "exact", head: true })
        .eq("guest_groups.wedding_id", organizer.wedding_id)
        .eq("result", "already_used"),
    ]);
    if (guestsResult.error) return;

    const guests = guestsResult.data.flatMap((g) => g.guests);
    const arrived = guests.filter((g) => g.status === "checked_in").length;
    setStats({
      valid: arrived,
      rejected: rejectedResult.count || 0,
      remaining: guests.length - arrived,
    });
  }, [supabase]);

  const refreshStatsSoon = useCallback(() => {
    if (statsTimerRef.current) clearTimeout(statsTimerRef.current);
    statsTimerRef.current = setTimeout(() => fetchStats(), 800);
  }, [fetchStats]);

  const next = useCallback(() => setPhase({ kind: "scanning" }), []);

  const send = useCallback(
    async (body: CheckinRequest, isRetry = false) => {
      setPhase({ kind: "checking" });
      const outcome = await postCheckin(body, isRetry);
      const feedback = (tone: "success" | "error" | "attention") =>
        playFeedback(tone, mutedRef.current);

      switch (outcome.result) {
        case "valid":
          feedback("success");
          setPhase({
            kind: "valid",
            uuid: body.uuid,
            group: outcome.group,
            entered: outcome.entered,
            undo: outcome.undo,
          });
          break;
        case "select":
          feedback("attention");
          setPhase({ kind: "select", uuid: body.uuid, group: outcome.group });
          break;
        case "already_used":
          feedback("error");
          setPhase({
            kind: "rejected",
            title: "Ya entró",
            message: outcome.message,
            guestNames: outcome.group.name,
          });
          break;
        case "invalid":
          feedback("error");
          setPhase({ kind: "rejected", title: "No es válido", message: outcome.message });
          break;
        case "undone":
          setPhase({ kind: "undone" });
          break;
        case "error":
          feedback("error");
          setPhase({
            kind: "error",
            message: outcome.message,
            retry: outcome.retryable ? body : undefined,
          });
          break;
      }
      refreshStatsSoon();
    },
    [refreshStatsSoon]
  );

  const handleCode = useCallback((text: string) => send({ uuid: uuidFromCode(text) }), [send]);

  // Tras una entrada correcta la cámara sigue sola
  useEffect(() => {
    if (phase.kind !== "valid") return;
    const timer = setTimeout(next, AUTO_NEXT_MS);
    return () => clearTimeout(timer);
  }, [phase, next]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial de datos
    fetchStats();
  }, [fetchStats]);

  // Realtime: contadores en vivo desde cualquier dispositivo
  useEffect(() => {
    const channel = supabase
      .channel("scanner-rt")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "scan_logs" }, refreshStatsSoon)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "guests" }, refreshStatsSoon)
      .subscribe();

    return () => {
      if (statsTimerRef.current) clearTimeout(statsTimerRef.current);
      supabase.removeChannel(channel);
    };
  }, [supabase, refreshStatsSoon]);

  return (
    <div className="min-h-screen bg-surface pb-28 md:pb-10">
      <div className="max-w-md md:max-w-4xl mx-auto min-h-screen">
        {/* Header */}
        <header className="sticky top-0 z-30 bg-card/90 backdrop-blur-md px-5 md:px-8 pt-[calc(1.25rem+env(safe-area-inset-top,0px))] pb-3 flex items-center justify-between border-b border-line-strong/70">
          <div className="flex items-center gap-3">
            <span className="w-9 h-9 rounded-full bg-ink text-gold flex items-center justify-center">
              <svg className="w-4 h-4" viewBox="0 0 24 24" fill="currentColor">
                <path d="M12 4.5C7 4.5 2.73 7.61 1 12c1.73 4.39 6 7.5 11 7.5s9.27-3.11 11-7.5c-1.73-4.39-6-7.5-11-7.5zM12 17c-2.76 0-5-2.24-5-5s2.24-5 5-5 5 2.24 5 5-2.24 5-5 5zm0-8c-1.66 0-3 1.34-3 3s1.34 3 3 3 3-1.34 3-3-1.34-3-3-3z" />
              </svg>
            </span>
            <div>
              <p className="text-[10px] uppercase tracking-[0.2em] text-muted font-semibold">
                Validación
              </p>
              <h1 className="font-serif text-base leading-none text-content">Escanear entrada</h1>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold text-emerald-600 bg-emerald-50 px-2.5 py-1.5 rounded-full flex items-center gap-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
              {stats.valid}/{stats.valid + stats.remaining}
            </span>
            <button
              type="button"
              onClick={toggleMuted}
              aria-pressed={muted}
              aria-label={muted ? "Activar sonido" : "Silenciar"}
              className="w-10 h-10 rounded-full border border-line-strong text-muted flex items-center justify-center"
            >
              <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M11 5 6 9H2v6h4l5 4V5z" />
                {muted ? <path d="m16 9 6 6m0-6-6 6" /> : <path d="M15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14" />}
              </svg>
            </button>
            <UserAvatar name={organizerName} />
          </div>
        </header>

        {/* Camera + side panel (desktop) */}
        <div className="md:flex md:items-start md:gap-5 md:px-8 md:pt-4">
        <section id="tour-scanner-camera" className="relative h-[min(460px,56svh)] overflow-hidden bg-slate-900 md:w-[400px] md:h-[500px] md:shrink-0 md:rounded-2xl">
          <QrCamera active={phase.kind === "scanning"} onCode={handleCode} />
          <ScanResult
            phase={phase}
            onNext={next}
            // Conserva el QR leído y las personas elegidas
            onRetry={(body) => send(body, true)}
            onRegister={(uuid, guest_ids) => send({ uuid, guest_ids, method: "qr" })}
            onUndo={(uuid, undo) => send({ uuid, undo })}
          />
        </section>

        <div className="md:flex-1 md:min-w-0">
        {/* Stats Strip */}
        <section id="tour-scanner-stats" className="px-5 md:px-0 pt-5 md:pt-0">
          <div className="grid grid-cols-3 gap-3">
            <div className="bg-card border border-line rounded-2xl p-3 text-center shadow-card">
              <p className="text-lg font-bold text-emerald-600 leading-none">{stats.valid}</p>
              <p className="text-xs text-muted font-medium mt-1">Entradas</p>
            </div>
            <div className="bg-card border border-line rounded-2xl p-3 text-center shadow-card">
              <p className="text-lg font-bold text-rose-600 leading-none">{stats.rejected}</p>
              <p className="text-xs text-muted font-medium mt-1">Rechazados</p>
            </div>
            <div className="bg-card border border-line rounded-2xl p-3 text-center shadow-card">
              <p className="text-lg font-bold text-content leading-none">{stats.remaining}</p>
              <p className="text-xs text-muted font-medium mt-1">Por llegar</p>
            </div>
          </div>
        </section>

        {/* Backup Search */}
        <section id="tour-scanner-search" className="px-5 md:px-0 pt-5">
          <Link
            href="/scanner/search"
            className="flex items-center justify-between bg-card border border-line rounded-2xl p-4 shadow-card hover:bg-field transition-colors"
          >
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-gold-faint text-gold-deep flex items-center justify-center">
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>
              </span>
              <div>
                <p className="text-sm font-semibold text-content">Buscador de respaldo</p>
                <p className="text-[11px] text-muted">Si no tiene código QR</p>
              </div>
            </div>
            <svg className="w-4 h-4 text-muted-soft" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="m9 18 6-6-6-6" />
            </svg>
          </Link>
        </section>

        {/* Scan History */}
        <section className="px-5 md:px-0 pt-3 pb-2 md:pb-0">
          <Link
            href="/historial"
            className="flex items-center justify-between bg-card border border-line rounded-2xl p-4 shadow-card hover:bg-field transition-colors"
          >
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-sky/10 text-sky flex items-center justify-center">
                <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10" />
                  <polyline points="12 6 12 12 16 14" />
                </svg>
              </span>
              <div>
                <p className="text-sm font-semibold text-content">Historial de escaneos</p>
                <p className="text-[11px] text-muted">Últimos registros de validación</p>
              </div>
            </div>
            <svg className="w-4 h-4 text-muted-soft" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="m9 18 6-6-6-6" />
            </svg>
          </Link>
        </section>
        </div>
        </div>
      </div>
    </div>
  );
}
