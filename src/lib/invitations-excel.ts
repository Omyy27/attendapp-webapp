// Excel con los enlaces de invitación para que los organizadores compartan por
// WhatsApp. Lo genera /api/export/invitations y se descarga desde el panel.
// Sin imports con "@/": así también se puede ejecutar en scripts de prueba.

import ExcelJS from "exceljs";
import { formatGuestNames, orderInvitationGuests } from "./event-format";

export interface ExportGuest {
  id: string;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  status: string;
  is_child?: boolean | null;
  opened_at?: string | null;
  created_at?: string | null;
}

export interface ExportGroup {
  id: string;
  name: string;
  pass_uuid: string;
  side?: string | null;
  created_at?: string | null;
  guests: ExportGuest[];
}

interface BuildOptions {
  groups: ExportGroup[];
  coupleName: string;
  /** Origen público de la app, p. ej. https://attendapp.omyy27.dev */
  baseUrl: string;
  /** Modo "organizer": se confirma respondiendo a quien envió la invitación */
  confirmViaSender: boolean;
}

const KIDS_NOTE = "Niños: no enviar (van con sus padres)";
const HEADER_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0A2540" } };
const BAND_FILL: ExcelJS.Fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF3EEE4" } };
const LINK_FONT: Partial<ExcelJS.Font> = { color: { argb: "FF0563C1" }, underline: true };

const fullName = (p: ExportGuest) =>
  [p.first_name, p.last_name].map((s) => s?.trim()).filter(Boolean).join(" ");

/** Solo dígitos, con indicativo: 10 dígitos que empiezan por 3 → Colombia (57) */
function waNumber(phone: string | null): string {
  const d = (phone || "").replace(/\D/g, "");
  return d.length === 10 && d.startsWith("3") ? `57${d}` : d;
}

/** Número colombiano que no parece celular (no empieza por 3) */
function phoneNeedsReview(phone: string): boolean {
  const d = waNumber(phone);
  return d.startsWith("57") && !d.slice(2).startsWith("3");
}

const STATUS_LABEL: Record<string, string> = {
  pending: "Pendiente",
  opened: "Abrió invitación",
  confirmed: "Confirmado",
  checked_in: "Llegó",
};
const STATUS_COLOR: Record<string, string> = {
  pending: "FF9CA3AF",
  opened: "FFD97706",
  confirmed: "FF15803D",
  checked_in: "FF1D4ED8",
};

const isConfirmed = (p: ExportGuest) => p.status === "confirmed" || p.status === "checked_in";

/** Estado de una persona; "pending" con opened_at cuenta como abierta */
function personStatus(p: ExportGuest): string {
  if (p.status === "pending" && p.opened_at) return "opened";
  return STATUS_LABEL[p.status] ? p.status : "pending";
}

/** Estado de la invitación completa a partir de sus personas */
function groupStatus(g: ExportGroup): { key: string; label: string } {
  const n = g.guests.length;
  const arrived = g.guests.filter((p) => p.status === "checked_in").length;
  const conf = g.guests.filter(isConfirmed).length;
  if (arrived === n) return { key: "checked_in", label: "Llegó" };
  if (conf === n) return { key: "confirmed", label: "Confirmado" };
  if (conf > 0) return { key: "confirmed", label: `Confirmado parcial (${conf}/${n})` };
  if (g.guests.some((p) => personStatus(p) === "opened")) return { key: "opened", label: "Abrió invitación" };
  return { key: "pending", label: "Pendiente" };
}

export async function buildInvitationsWorkbook({
  groups,
  coupleName,
  baseUrl,
  confirmViaSender,
}: BuildOptions): Promise<Buffer> {
  // Orden de creación (como la lista original); se omiten invitaciones vacías
  const active = groups
    .filter((g) => g.guests.length > 0)
    .sort(
      (a, b) =>
        (a.created_at || "").localeCompare(b.created_at || "") || a.id.localeCompare(b.id)
    )
    .map((g) => ({ ...g, guests: orderInvitationGuests(g.name, g.guests) }));

  const rows = active.map((g) => {
    const url = `${baseUrl.replace(/\/$/, "")}/pase/${g.pass_uuid}`;
    const para = formatGuestNames(g.guests) || g.name;
    const message = confirmViaSender
      ? `¡Hola, ${para}! ${coupleName} 💍\nVe tu invitación aquí:\n${url}\n\nPara confirmar tu asistencia, responde a este mensaje.`
      : `¡Hola, ${para}! ${coupleName} 💍\nConfirma tu asistencia y ve tu invitación aquí:\n${url}`;
    const kidsOnly = g.guests.every((p) => p.is_child);
    const side = g.side === "groom" ? "Novio" : "Novia";
    return { g, url, para, message, kidsOnly, side };
  });

  const wb = new ExcelJS.Workbook();
  wb.creator = "AttendApp";
  wb.created = new Date();

  // ---------- Hoja 1: una fila por persona ----------
  const ws = wb.addWorksheet("Por persona", { views: [{ state: "frozen", xSplit: 2, ySplit: 1 }] });
  ws.columns = [
    { header: "Inv. #", width: 7 },
    { header: "Nombre", width: 18 },
    { header: "Apellido", width: 24 },
    { header: "Estado", width: 18 },
    { header: "Niño", width: 7 },
    { header: "Teléfono", width: 16 },
    { header: "Familia (invitación)", width: 46 },
    { header: "Invitados de", width: 12 },
    { header: "Cupos", width: 7 },
    { header: "Para (texto de la invitación)", width: 48 },
    { header: "Enlace invitación", width: 60 },
    { header: "Enviar por WhatsApp", width: 18 },
    { header: "Enviado", width: 9 },
    { header: "Notas", width: 50 },
  ];
  rows.forEach(({ g, url, para, message, kidsOnly, side }, i) => {
    const holder = g.guests.find((p) => p.phone);
    for (const p of g.guests) {
      const notes: string[] = [];
      if (kidsOnly) notes.push(KIDS_NOTE);
      else {
        if (p.phone && phoneNeedsReview(p.phone)) notes.push("Revisar teléfono");
        if (!p.phone) {
          notes.push(
            holder
              ? `Se comparte con ${fullName(holder)} (misma invitación)`
              : "Sin teléfono: WhatsApp abre para elegir el contacto"
          );
        }
      }
      const st = personStatus(p);
      const send = !!p.phone && !kidsOnly;
      const row = ws.addRow([
        i + 1,
        p.first_name || "",
        p.last_name || "",
        STATUS_LABEL[st],
        p.is_child ? "Sí" : "No",
        p.phone || null,
        g.name,
        side,
        g.guests.length,
        para,
        { text: url, hyperlink: url },
        send
          ? { text: "Abrir WhatsApp", hyperlink: `https://wa.me/${waNumber(p.phone)}?text=${encodeURIComponent(message)}` }
          : null,
        null,
        notes.join("; ") || null,
      ]);
      row.getCell(4).font = { bold: true, color: { argb: STATUS_COLOR[st] } };
      row.getCell(11).font = LINK_FONT;
      if (send) row.getCell(12).font = LINK_FONT;
      if (i % 2 === 1) row.eachCell({ includeEmpty: true }, (c) => (c.fill = BAND_FILL));
    }
  });
  styleSheet(ws);

  // ---------- Hoja 2: una fila por invitación ----------
  const ws2 = wb.addWorksheet("Por invitación", { views: [{ state: "frozen", xSplit: 2, ySplit: 1 }] });
  ws2.columns = [
    { header: "Inv. #", width: 7 },
    { header: "Familia (invitación)", width: 46 },
    { header: "Para (texto de la invitación)", width: 48 },
    { header: "Invitados de", width: 12 },
    { header: "Cupos", width: 7 },
    { header: "Estado", width: 26 },
    { header: "Teléfonos", width: 30 },
    { header: "Enlace invitación", width: 60 },
    { header: "Enviar por WhatsApp", width: 18 },
    { header: "Mensaje", width: 60 },
    { header: "Enviado", width: 9 },
    { header: "Notas", width: 50 },
  ];
  rows.forEach(({ g, url, para, message, kidsOnly, side }, i) => {
    const phones = g.guests.map((p) => p.phone).filter((p): p is string => !!p);
    const notes: string[] = [];
    if (kidsOnly) notes.push(KIDS_NOTE);
    else {
      if (phones.some(phoneNeedsReview)) notes.push("Revisar teléfono");
      if (!phones.length) notes.push("Sin teléfono: WhatsApp abre para elegir el contacto");
    }
    const st = groupStatus(g);
    const row = ws2.addRow([
      i + 1,
      g.name,
      para,
      side,
      g.guests.length,
      st.label,
      phones.join(", ") || null,
      { text: url, hyperlink: url },
      kidsOnly
        ? null
        : { text: "Abrir WhatsApp", hyperlink: `https://wa.me/${waNumber(phones[0] || null)}?text=${encodeURIComponent(message)}` },
      kidsOnly ? null : message,
      null,
      notes.join("; ") || null,
    ]);
    row.getCell(6).font = { bold: true, color: { argb: STATUS_COLOR[st.key] } };
    row.getCell(8).font = LINK_FONT;
    if (!kidsOnly) row.getCell(9).font = LINK_FONT;
  });
  const lastDataRow = ws2.rowCount;
  ws2.addRow([]);
  const total = ws2.addRow([null, "TOTAL", null, null, {
    formula: `SUM(E2:E${lastDataRow})`,
    result: rows.reduce((s, r) => s + r.g.guests.length, 0),
  }]);
  total.font = { bold: true };
  styleSheet(ws2, lastDataRow);

  return Buffer.from(await wb.xlsx.writeBuffer());
}

/** Encabezado oscuro, filtro automático y textos largos sin desbordar */
function styleSheet(ws: ExcelJS.Worksheet, lastRow = ws.rowCount) {
  const header = ws.getRow(1);
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.alignment = { vertical: "middle", wrapText: true };
  header.eachCell((c) => (c.fill = HEADER_FILL));
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: lastRow, column: ws.columnCount } };
}
