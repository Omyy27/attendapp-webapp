import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { canManageEvent } from "@/lib/roles";
import { buildInvitationsWorkbook, type ExportGroup } from "@/lib/invitations-excel";

/**
 * Descarga el Excel con los enlaces de invitación de todo el evento
 * (hojas "Por persona" y "Por invitación"), con botones de WhatsApp listos.
 * Solo para quien gestiona el evento.
 */
export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "No autenticado" }, { status: 401 });
    }

    const { data: organizer } = await supabase
      .from("organizers")
      .select("wedding_id, role")
      .eq("user_id", user.id)
      .single();
    if (!organizer?.wedding_id) {
      return NextResponse.json({ error: "Sin evento" }, { status: 404 });
    }
    if (!canManageEvent(organizer.role)) {
      return NextResponse.json({ error: "Sin permiso" }, { status: 403 });
    }

    const { data: wedding } = await supabase
      .from("weddings")
      .select("couple_name")
      .eq("id", organizer.wedding_id)
      .single();
    // La columna puede no existir si falta la migración 005: se ignora el error
    const { data: modeRow } = await supabase
      .from("weddings")
      .select("confirmation_mode")
      .eq("id", organizer.wedding_id)
      .single();

    // `*` para tolerar columnas de migraciones pendientes (side, is_child)
    const { data: groups, error } = await supabase
      .from("guest_groups")
      .select("*, guests(*)")
      .eq("wedding_id", organizer.wedding_id);
    if (error) {
      return NextResponse.json({ error: "No se pudo leer la lista" }, { status: 500 });
    }

    const buffer = await buildInvitationsWorkbook({
      groups: (groups || []) as ExportGroup[],
      coupleName: wedding?.couple_name || "Nuestra boda",
      baseUrl: request.nextUrl.origin,
      confirmViaSender: modeRow?.confirmation_mode === "organizer",
    });

    const day = new Date().toISOString().slice(0, 10);
    return new Response(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="invitaciones-enlaces-${day}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    console.error("Export invitations error:", error);
    return NextResponse.json({ error: "No se pudo generar el Excel" }, { status: 500 });
  }
}
