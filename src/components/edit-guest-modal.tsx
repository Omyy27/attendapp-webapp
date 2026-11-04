"use client";

import { useState, useEffect } from "react";
import { useSupabase } from "@/lib/use-supabase";
import { SideSelector, type GroupSide } from "@/components/side-selector";
import { ChildCheckbox } from "@/components/child-checkbox";

interface EditGuestModalProps {
  isOpen: boolean;
  onClose: () => void;
  onGuestUpdated: (updated: {
    id: string;
    first_name: string;
    last_name: string;
    phone?: string | null;
    email?: string | null;
    group_id: string;
    slots: number;
    is_child?: boolean;
  }) => void;
  guest: {
    id: string;
    first_name: string;
    last_name: string;
    phone?: string;
    email?: string;
    group_id: string;
    slots?: number;
    /** undefined = la columna is_child no existe aún (migración 012) */
    is_child?: boolean;
  } | null;
}

interface GuestGroupOption {
  id: string;
  name: string;
  table_number: number | null;
}

export function EditGuestModal({
  isOpen,
  onClose,
  onGuestUpdated,
  guest,
}: EditGuestModalProps) {
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [slots, setSlots] = useState(1);
  const [isChild, setIsChild] = useState(false);
  const childSupported = typeof guest?.is_child === "boolean";
  const [selectedGroupId, setSelectedGroupId] = useState("");
  const [groups, setGroups] = useState<GuestGroupOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // Lado de la invitación elegida; null = columna `side` no existe (migración 011)
  const [side, setSide] = useState<GroupSide | null>(null);
  const [initialSide, setInitialSide] = useState<GroupSide | null>(null);

  const supabase = useSupabase();

  // Al cambiar de invitación, cargar de quién es invitada
  useEffect(() => {
    if (!isOpen || !selectedGroupId) return;
    let cancelled = false;
    supabase
      .from("guest_groups")
      .select("side")
      .eq("id", selectedGroupId)
      .single()
      .then(({ data, error: sideError }) => {
        if (cancelled) return;
        const value: GroupSide | null = sideError
          ? null
          : (data as { side?: string | null } | null)?.side === "groom"
            ? "groom"
            : "bride";
        setSide(value);
        setInitialSide(value);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, selectedGroupId, supabase]);

  useEffect(() => {
    if (isOpen && guest) {
      setFirstName(guest.first_name);
      setLastName(guest.last_name);
      setPhone(guest.phone || "");
      setEmail(guest.email || "");
      setSlots(guest.slots ?? 1);
      setIsChild(!!guest.is_child);
      setSelectedGroupId(guest.group_id);
      fetchGroups();
    }
  }, [isOpen, guest]);

  async function fetchGroups() {
    const { data } = await supabase
      .from("guest_groups")
      .select("id, name, table_number")
      .order("name");

    setGroups(data || []);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!guest) return;

    setLoading(true);
    setError("");

    try {
      const { error: updateError } = await supabase
        .from("guests")
        .update({
          first_name: firstName.trim(),
          last_name: lastName.trim(),
          phone: phone.trim() || null,
          email: email.trim() || null,
          group_id: selectedGroupId,
          slots: slots,
          ...(childSupported ? { is_child: isChild } : {}),
        })
        .eq("id", guest.id);

      if (updateError) throw updateError;

      // Aplica a toda la invitación (grupo), no solo a este invitado
      if (side && side !== initialSide) {
        const { error: sideError } = await supabase
          .from("guest_groups")
          .update({ side })
          .eq("id", selectedGroupId);
        if (sideError) throw sideError;
      }

      onGuestUpdated({
        id: guest.id,
        first_name: firstName.trim(),
        last_name: lastName.trim(),
        phone: phone.trim() || null,
        email: email.trim() || null,
        group_id: selectedGroupId,
        slots: slots,
        ...(childSupported ? { is_child: isChild } : {}),
      });
      onClose();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Error al guardar";
      setError(message);
    } finally {
      setLoading(false);
    }
  }

  if (!isOpen || !guest) return null;

  return (
    <div className="fixed inset-0 z-[60] bg-ink/40 backdrop-blur-sm flex items-end md:items-center justify-center">
      <div className="absolute inset-0" onClick={onClose} />
      <div className="relative max-w-md w-full mx-auto bg-card rounded-t-3xl md:rounded-2xl shadow-[0_-10px_40px_-12px_rgba(10,37,64,.2)] p-6 pb-[calc(1.5rem+env(safe-area-inset-bottom,0px))] max-h-[85dvh] overflow-y-auto">
        <div className="w-10 h-1 bg-line-strong rounded-full mx-auto mb-4 hidden md:block" />
        <button
          onClick={onClose}
          className="absolute top-4 right-4 w-11 h-11 rounded-full bg-field flex items-center justify-center text-muted"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>

        <h3 className="font-serif text-lg text-content mb-1">Editar Invitado</h3>
        <p className="text-xs text-muted mb-4">
          Modifica los datos del invitado
        </p>

        {error && (
          <div className="bg-rose-50 text-rose-600 text-xs font-medium px-4 py-3 rounded-xl mb-4">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs font-semibold text-content-soft mb-1 block">
                Nombre *
              </label>
              <input
                type="text"
                value={firstName}
                onChange={(e) => setFirstName(e.target.value)}
                placeholder="Sofia"
                className="w-full bg-field border border-line-strong rounded-lg px-3 py-2.5 text-base text-content placeholder:text-muted-soft focus:outline-none focus:ring-2 focus:ring-ink/10"
                required
              />
            </div>
            <div>
              <label className="text-xs font-semibold text-content-soft mb-1 block">
                Apellido *
              </label>
              <input
                type="text"
                value={lastName}
                onChange={(e) => setLastName(e.target.value)}
                placeholder="Alatorre"
                className="w-full bg-field border border-line-strong rounded-lg px-3 py-2.5 text-base text-content placeholder:text-muted-soft focus:outline-none focus:ring-2 focus:ring-ink/10"
                required
              />
            </div>
          </div>

          <div>
            <label className="text-xs font-semibold text-content-soft mb-1 block">
              Telefono
            </label>
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+52 55 1234 5678"
              className="w-full bg-field border border-line-strong rounded-lg px-3 py-2.5 text-sm text-content placeholder:text-muted-soft focus:outline-none focus:ring-2 focus:ring-ink/10"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-content-soft mb-1 block">
              Correo electronico
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="correo@ejemplo.com"
              className="w-full bg-field border border-line-strong rounded-lg px-3 py-2.5 text-sm text-content placeholder:text-muted-soft focus:outline-none focus:ring-2 focus:ring-ink/10"
            />
          </div>

          <div>
            <label className="text-xs font-semibold text-content-soft mb-1 block">
              Cupos
            </label>
            <input
              type="number"
              value={slots}
              onChange={(e) => setSlots(Math.max(1, parseInt(e.target.value) || 1))}
              min="1"
              max="20"
              className="w-full bg-field border border-line-strong rounded-lg px-3 py-2.5 text-sm text-content placeholder:text-muted-soft focus:outline-none focus:ring-2 focus:ring-ink/10"
            />
            <p className="text-[10px] text-muted-soft mt-1">Lugares que ocupa esta invitación</p>
          </div>

          <div>
            <label className="text-xs font-semibold text-content-soft mb-1 block">
              Grupo familiar
            </label>
            <select
              value={selectedGroupId}
              onChange={(e) => setSelectedGroupId(e.target.value)}
              className="w-full bg-field border border-line-strong rounded-lg px-3 py-2.5 text-base text-content focus:outline-none focus:ring-2 focus:ring-ink/10"
            >
              {groups.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name} {g.table_number ? `(Mesa ${g.table_number})` : ""}
                </option>
              ))}
            </select>
          </div>

          {childSupported && <ChildCheckbox checked={isChild} onChange={setIsChild} />}

          {side && (
            <SideSelector
              value={side}
              onChange={setSide}
              hint="Aplica a toda la invitación. Los invitados del novio ven directo el lugar de la recepción."
            />
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full bg-ink text-white rounded-xl py-3 text-sm font-semibold shadow-lift hover:bg-ink-light transition-colors disabled:opacity-50 mt-4"
          >
            {loading ? "Guardando..." : "Guardar cambios"}
          </button>
        </form>
      </div>
    </div>
  );
}
