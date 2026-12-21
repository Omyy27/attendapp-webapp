// Formato de horas y fechas del evento. Las horas se guardan como 'HH:MM' (24 h).

/** '17:00' → '5:00 p.m.' (vacío si no es una hora válida) */
export function formatTime(hhmm?: string | null): string {
  const m = /^(\d{1,2}):(\d{2})/.exec(hhmm || "");
  if (!m) return "";
  const hours = Number(m[1]);
  const minutes = Number(m[2]);
  if (hours > 23 || minutes > 59) return "";
  return new Date(Date.UTC(2000, 0, 1, hours, minutes)).toLocaleTimeString("es-MX", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "UTC",
  });
}

/**
 * Fecha como día de calendario, sin depender de la zona horaria de quien la mira.
 * Acepta '2026-10-17' o un ISO con hora ('2026-10-17T00:00:00.000Z'): solo usa
 * la parte de la fecha. Con `weekday`: 'sábado, 17 de octubre de 2026'.
 */
export function formatLongDate(isoDate?: string | null, weekday = true): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate || "");
  if (!m) return "";
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))).toLocaleDateString("es-MX", {
    ...(weekday ? { weekday: "long" as const } : {}),
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
}

/**
 * Fecha del evento ('weddings.event_date', TIMESTAMPTZ guardado a medianoche UTC).
 * Es un día de calendario, no un instante: se formatea siempre en UTC. Si se usara
 * la zona local, en América se mostraría un día antes (23/dic → 22 de diciembre).
 */
export function formatEventDate(eventDate?: string | null, weekday = false): string {
  return formatLongDate(eventDate, weekday);
}

/** Separa "Deirys Pérez & Mauricio López" en una entrada por persona. */
function coupleParts(coupleName?: string | null): string[] {
  return (coupleName || "")
    .split(/\s*[&+]\s*|\s+(?:y|e|and)\s+/i)
    .map((part) => part.trim())
    .filter(Boolean);
}

/**
 * Iniciales de la pareja para la portada: "Deirys & Mauricio" → "D & M".
 * Separa por "&", "+", " y ", " e " o " and " y toma la primera letra del primer
 * nombre de cada uno. Devuelve null si no se pueden obtener al menos dos (p. ej.
 * "Los Pérez"), para que se muestre el nombre completo en vez de algo incorrecto.
 */
export function coupleInitials(coupleName?: string | null): string | null {
  const parts = coupleParts(coupleName);
  if (parts.length < 2) return null;
  const initials = parts.map((part) => {
    const firstName = part.split(/\s+/)[0];
    return Array.from(firstName)[0]?.toLocaleUpperCase("es-MX") || "";
  });
  return initials.every(Boolean) ? initials.join(" & ") : null;
}

/**
 * Solo los nombres de pila: "Deirys Pérez & Mauricio López" → "Deirys & Mauricio".
 * Devuelve null si no hay dos personas, para mostrar el nombre tal cual.
 */
export function coupleFirstNames(coupleName?: string | null): string | null {
  const parts = coupleParts(coupleName);
  if (parts.length < 2) return null;
  return parts.map((part) => part.split(/\s+/)[0]).join(" & ");
}

/**
 * A quién va dirigida la invitación, con los nombres de sus invitados:
 * "Ana Pérez", "Ana Pérez y Luis Gómez", "Ana, Luis y Sofía Gómez".
 *
 * Acompañantes sin nombre propio que se registran con el nombre de su pareja y
 * la relación entre paréntesis se muestran solo con la relación:
 * "Ana Pérez (Esposo)" junto a "Ana Pérez" → "Ana Pérez y Esposo".
 * Si dentro del paréntesis va "Relación, Nombre", se usa el nombre:
 * "Ana Pérez (Amigo, Hekman)" → "Ana Pérez y Hekman".
 */
export function formatGuestNames(
  guests: { first_name: string | null; last_name: string | null }[]
): string {
  const names = guestDisplayNames(guests).filter(Boolean);
  if (names.length <= 1) return names[0] || "";
  return `${names.slice(0, -1).join(", ")} y ${names[names.length - 1]}`;
}

/** Nombre a mostrar de cada invitado, en el mismo orden (ver `formatGuestNames`) */
export function guestDisplayNames(
  guests: { first_name: string | null; last_name: string | null }[]
): string[] {
  const full = guests.map((g) =>
    [g.first_name, g.last_name].map((s) => s?.trim()).filter(Boolean).join(" ")
  );
  const key = (s: string) => s.replace(/\s+/g, " ").trim().toLocaleLowerCase("es");
  return full.map((name, i) => {
    const m = /^(.+?)\s*\(([^)]+)\)$/.exec(name);
    if (!m) return name;
    // Solo si lo de antes del paréntesis es otro invitado de la misma invitación
    const isCompanion = full.some((other, j) => j !== i && key(other) === key(m[1]));
    if (!isCompanion) return name;
    const parts = m[2].split(",").map((s) => s.trim()).filter(Boolean);
    return parts[parts.length - 1] || name;
  });
}

/** Palabras de parentesco usadas como nombre de un acompañante sin nombre propio */
const COMPANION_WORDS = new Set([
  "esposo", "esposa", "madre", "padre", "pareja", "primo", "prima",
  "hijo", "hija", "acompañante", "acompanante", "novio", "novia", "amigo", "amiga",
]);

/** Minúsculas, sin tildes ni espacios de más: para comparar nombres */
export const fold = (s: string) =>
  s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim().toLowerCase();

/**
 * Orden estable de los invitados de una invitación, para que el "Para …" no cambie
 * de un día a otro (los de un mismo grupo suelen tener el mismo `created_at`):
 * 1. Acompañantes al final ("Esposo", "Madre", "Ana Pérez (Esposo)"…).
 * 2. En el orden en que aparecen en el nombre de la invitación ("Heylemm & Victor").
 * 3. Desempate fijo por `created_at` e `id`.
 */
export function orderInvitationGuests<
  T extends { first_name: string | null; last_name: string | null; created_at?: string | null; id?: string | null },
>(groupName: string, guests: T[]): T[] {
  const name = fold(groupName || "");
  const fullOf = (g: T) => [g.first_name, g.last_name].map((s) => s?.trim()).filter(Boolean).join(" ");
  const fulls = guests.map((g) => fold(fullOf(g)));
  const isCompanion = (g: T, i: number) => {
    const first = fold(g.first_name || "");
    if (!fold(g.last_name || "") && COMPANION_WORDS.has(first)) return true;
    const m = /^(.+?)\s*\(([^)]+)\)$/.exec(fullOf(g));
    return !!m && fulls.some((other, j) => j !== i && other === fold(m[1]));
  };
  const position = (g: T) => {
    const first = fold(g.first_name || "");
    const at = first ? name.indexOf(first) : -1;
    return at === -1 ? Number.MAX_SAFE_INTEGER : at;
  };
  return guests
    .map((g, i) => ({ g, companion: isCompanion(g, i) ? 1 : 0, pos: position(g) }))
    .sort(
      (a, b) =>
        a.companion - b.companion ||
        a.pos - b.pos ||
        (a.g.created_at || "").localeCompare(b.g.created_at || "") ||
        (a.g.id || "").localeCompare(b.g.id || "")
    )
    .map((x) => x.g);
}

/**
 * Zona horaria del evento. Colombia no tiene horario de verano, así que el
 * desfase es fijo. Se usa para el contador regresivo de la invitación.
 */
export const EVENT_UTC_OFFSET = "-05:00";

/** '2026-12-23' + '18:00' → '2026-12-23T18:00:00-05:00' (null si no es válido) */
export function eventInstant(day?: string | null, hhmm?: string | null): string | null {
  const d = /^(\d{4}-\d{2}-\d{2})/.exec(day || "");
  if (!d) return null;
  const t = /^(\d{1,2}):(\d{2})/.exec(hhmm || "00:00");
  if (!t || Number(t[1]) > 23 || Number(t[2]) > 59) return null;
  return `${d[1]}T${t[1].padStart(2, "0")}:${t[2]}:00${EVENT_UTC_OFFSET}`;
}
