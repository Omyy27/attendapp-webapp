// Contrato de /api/checkin y cliente para llamarlo desde la puerta.

export type GuestStatus = "pending" | "opened" | "confirmed" | "checked_in";

export interface CheckinGuest {
  id: string;
  name: string;
  status: GuestStatus;
  is_child: boolean;
  checked_in_at: string | null;
}

export interface CheckinGroup {
  /** "Rafael Fernandez y Esposa" */
  name: string;
  table_number: number | null;
  guests: CheckinGuest[];
}

/** Estado que tenía cada persona antes de entrar, para poder deshacer */
export type UndoEntry = { id: string; status: Exclude<GuestStatus, "checked_in"> };

export type CheckinResponse =
  /** Entrada registrada; `entered` son los nombres de quienes entraron ahora */
  | { result: "valid"; group: CheckinGroup; entered: string[]; undo: UndoEntry[] }
  /** Hay que elegir quién entra (2 o más personas, o alguien sin confirmar) */
  | { result: "select"; group: CheckinGroup }
  | { result: "already_used"; group: CheckinGroup; message: string }
  | { result: "invalid"; message: string }
  | { result: "undone" };

export interface CheckinRequest {
  uuid: string;
  guest_ids?: string[];
  method?: "qr" | "manual";
  undo?: UndoEntry[];
}

export type CheckinOutcome =
  | CheckinResponse
  /** `retryable`: falló la conexión o el servidor, se puede volver a intentar */
  | { result: "error"; message: string; retryable: boolean };

const TIMEOUT_MS = 8000;

/** Envía la solicitud con límite de tiempo y un reintento automático */
export async function postCheckin(body: CheckinRequest, isRetry = false): Promise<CheckinOutcome> {
  for (let attempt = 0; attempt < 2; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    try {
      const res = await fetch("/api/checkin", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...body, retry: isRetry || attempt > 0 }),
        signal: controller.signal,
      });
      if (res.ok) return (await res.json()) as CheckinResponse;
      if (res.status < 500) {
        const data = await res.json().catch(() => null);
        return {
          result: "error",
          message: data?.error || "No se pudo registrar la entrada",
          retryable: false,
        };
      }
    } catch {
      // Sin red o tiempo agotado: se reintenta
    } finally {
      clearTimeout(timer);
    }
  }
  return {
    result: "error",
    message: "Sin conexión. Revisa el internet y vuelve a intentar.",
    retryable: true,
  };
}

/** Hora de entrada en la zona del evento: "6:42 p.m." */
export function formatEntryTime(iso?: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString("es-CO", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "America/Bogota",
  });
}
