import { NextRequest, NextResponse, after } from "next/server";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { formatGuestNames, guestDisplayNames, orderInvitationGuests } from "@/lib/event-format";
import {
  formatEntryTime,
  type CheckinGroup,
  type CheckinResponse,
  type GuestStatus,
  type UndoEntry,
} from "@/lib/checkin";

const supabaseAdmin = createAdminClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Un reintento dentro de este margen se responde como la entrada original */
const RETRY_WINDOW_MS = 30_000;

const isUuid = (v: unknown): v is string => typeof v === "string" && UUID_RE.test(v);
const isPreviousStatus = (v: unknown): v is UndoEntry["status"] =>
  v === "pending" || v === "opened" || v === "confirmed";

interface GuestRow {
  id: string;
  first_name: string | null;
  last_name: string | null;
  status: GuestStatus | null;
  checked_in_at: string | null;
  created_at: string | null;
  is_child?: boolean | null;
}

const reply = (body: CheckinResponse) => NextResponse.json(body);
const fail = (error: string, status: number) => NextResponse.json({ error }, { status });

/**
 * Registro de llegada, por QR o por el buscador. Solo para el equipo de la boda.
 *
 * - `{ uuid }`: una sola persona confirmada entra de inmediato; en los demás casos
 *   responde `select` para que el portero elija quién entra.
 * - `{ uuid, guest_ids, method }`: registra a esas personas.
 * - `{ uuid, undo }`: devuelve a esas personas a su estado anterior.
 *
 * Manda el estado de cada persona: el UPDATE solo toca a quien no ha entrado, así
 * dos celulares no pueden registrar a la misma persona.
 */
export async function POST(request: NextRequest) {
  try {
    const body = await request.json().catch(() => null);
    const uuid = body?.uuid;
    const method = body?.method === "manual" ? "manual" : "qr";

    const supabase = await createClient();
    const [auth, groupResult] = await Promise.all([
      supabase.auth.getUser(),
      isUuid(uuid)
        ? supabaseAdmin
            .from("guest_groups")
            // `*` en guests para tolerar columnas de migraciones pendientes (is_child)
            .select("id, name, table_number, wedding_id, guests(*)")
            .eq("pass_uuid", uuid.toLowerCase())
            .maybeSingle()
        : null,
    ]);

    const user = auth.data.user;
    if (!user) return fail("Tu sesión se cerró. Vuelve a iniciar sesión.", 401);

    const { data: organizer, error: organizerError } = await supabaseAdmin
      .from("organizers")
      .select("id, wedding_id")
      .eq("user_id", user.id)
      .maybeSingle();
    if (organizerError) throw organizerError;
    if (!organizer?.wedding_id) return fail("No tienes un evento asignado", 403);

    if (groupResult?.error) throw groupResult.error;
    const row = groupResult?.data;
    if (!row || row.wedding_id !== organizer.wedding_id) {
      return reply({ result: "invalid", message: "Este QR no es de una invitación de esta boda" });
    }

    const guests = orderInvitationGuests(row.name, (row.guests || []) as GuestRow[]);
    if (guests.length === 0) {
      return reply({ result: "invalid", message: "Esta invitación ya no tiene invitados en la lista" });
    }

    const names = guestDisplayNames(guests);
    const nameOf = new Map(guests.map((g, i) => [g.id, names[i]]));
    const buildGroup = (overrides?: Map<string, string>): CheckinGroup => ({
      name: formatGuestNames(guests) || row.name,
      table_number: row.table_number,
      guests: guests.map((g) => ({
        id: g.id,
        name: nameOf.get(g.id) || "",
        status: overrides?.has(g.id) ? "checked_in" : g.status || "pending",
        is_child: !!g.is_child,
        checked_in_at: overrides?.get(g.id) ?? g.checked_in_at,
      })),
    });
    const log = (result: "valid" | "already_used") =>
      after(async () => {
        const { error } = await supabaseAdmin
          .from("scan_logs")
          .insert({ group_id: row.id, scanner_id: organizer.id, result });
        if (error) console.error("Scan log error:", error);
      });

    // ---------- Deshacer ----------
    if (Array.isArray(body.undo)) {
      const inGroup = new Set(guests.map((g) => g.id));
      const entries = (body.undo as UndoEntry[]).filter(
        (e) => inGroup.has(e?.id) && isPreviousStatus(e?.status)
      );
      if (!entries.length) return fail("No hay nada que deshacer", 400);
      for (const status of new Set(entries.map((e) => e.status))) {
        const { error } = await supabaseAdmin
          .from("guests")
          .update({ status, checked_in_at: null, checked_in_method: null })
          .in("id", entries.filter((e) => e.status === status).map((e) => e.id))
          .eq("status", "checked_in");
        if (error) throw error;
      }
      return reply({ result: "undone" });
    }

    // ---------- ¿Quién entra? ----------
    const hasSelection = Array.isArray(body.guest_ids);
    const requested = hasSelection
      ? guests.filter((g) => (body.guest_ids as unknown[]).includes(g.id))
      : guests;
    if (!requested.length) return fail("Elige al menos una persona", 400);

    const recently = (g: GuestRow) =>
      body.retry === true &&
      g.status === "checked_in" &&
      !!g.checked_in_at &&
      Date.now() - new Date(g.checked_in_at).getTime() < RETRY_WINDOW_MS;

    const alreadyUsed = (group: CheckinGroup, ids: string[]) => {
      log("already_used");
      const last = group.guests
        .filter((g) => ids.includes(g.id) && g.checked_in_at)
        .map((g) => g.checked_in_at as string)
        .sort()
        .pop();
      const time = formatEntryTime(last);
      return reply({
        result: "already_used",
        group,
        message: `Ya registró su entrada${time ? ` a las ${time}` : ""}`,
      });
    };

    const missing = requested.filter((g) => g.status !== "checked_in");
    if (!missing.length) {
      // El primer intento sí se guardó, pero la respuesta no llegó al celular
      if ((hasSelection || guests.length === 1) && requested.every(recently)) {
        return reply({
          result: "valid",
          group: buildGroup(),
          entered: requested.map((g) => nameOf.get(g.id) || ""),
          undo: requested.map((g) => ({ id: g.id, status: "confirmed" })),
        });
      }
      return alreadyUsed(buildGroup(), requested.map((g) => g.id));
    }

    if (!hasSelection && !(guests.length === 1 && guests[0].status === "confirmed")) {
      return reply({ result: "select", group: buildGroup() });
    }

    // ---------- Registrar ----------
    const now = new Date().toISOString();
    const { data: updated, error: updateError } = await supabaseAdmin
      .from("guests")
      .update({ status: "checked_in", checked_in_at: now, checked_in_method: method })
      .in("id", missing.map((g) => g.id))
      .neq("status", "checked_in")
      .select("id");
    if (updateError) throw updateError;

    const enteredIds = new Set((updated || []).map((g) => g.id as string));
    const group = buildGroup(new Map(missing.map((g) => [g.id, now])));
    // Otro celular los registró en este mismo instante
    if (!enteredIds.size) return alreadyUsed(group, missing.map((g) => g.id));

    const entered = missing.filter((g) => enteredIds.has(g.id));
    log("valid");
    after(async () => {
      const { sendPushToWeddingOrganizers } = await import("@/lib/push");
      await sendPushToWeddingOrganizers(row.wedding_id, {
        title: entered.length === 1 ? "¡Llegó un invitado!" : `¡Llegaron ${entered.length} invitados!`,
        body: `${formatGuestNames(entered)} ${entered.length === 1 ? "registró" : "registraron"} su entrada${row.table_number ? ` · Mesa ${row.table_number}` : ""}`,
        url: "/scanner",
        tag: "checkin",
      });
    });

    return reply({
      result: "valid",
      group,
      entered: entered.map((g) => nameOf.get(g.id) || ""),
      undo: entered.map((g) => ({
        id: g.id,
        status: isPreviousStatus(g.status) ? g.status : "pending",
      })),
    });
  } catch (error) {
    console.error("Checkin error:", error);
    return fail("No se pudo registrar la entrada", 500);
  }
}
