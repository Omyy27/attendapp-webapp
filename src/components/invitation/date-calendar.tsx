// Tarjeta "El Gran Día": fecha destacada y calendario del mes con el día de la boda
// marcado con un corazón. Fondo crema, marco rosa doble y ramitos de rosas en dos
// esquinas, según el diseño elegido por la novia.

import { useId, type ReactNode } from "react";

const MONTHS = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre",
];
const WEEKDAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const WEEKDAY_SHORT = ["DOM", "LUN", "MAR", "MIÉ", "JUE", "VIE", "SÁB"];

/** '2026-12-23' (o ISO con hora) → partes de la fecha como día de calendario */
function parseDay(isoDate: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(isoDate);
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]) - 1;
  const day = Number(m[3]);
  // Se calcula en UTC: es un día de calendario, no depende de la zona horaria
  const weekday = new Date(Date.UTC(year, month, day)).getUTCDay();
  const firstWeekday = new Date(Date.UTC(year, month, 1)).getUTCDay();
  const daysInMonth = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return { year, month, day, weekday, firstWeekday, daysInMonth };
}

export function DateCalendar({ isoDate }: { isoDate: string }) {
  const d = parseDay(isoDate);
  if (!d) return null;

  const monthName = MONTHS[d.month].toUpperCase();
  const cells: (number | null)[] = [
    ...Array.from({ length: d.firstWeekday }, () => null),
    ...Array.from({ length: d.daysInMonth }, (_, i) => i + 1),
  ];
  const label = `${WEEKDAYS[d.weekday]}, ${d.day} de ${MONTHS[d.month]} de ${d.year}`;

  return (
    // Margen lateral para que las flores que sobresalen no se salgan de la carta
    <div className="relative mx-5 mb-14 mt-20" role="img" aria-label={`La boda es el ${label}`}>
      <div className="relative mx-auto max-w-sm rounded-2xl border-[5px] border-[#f5a9c4] bg-[#fffbf2] px-5 pb-8 pt-9 text-inv-olive-deep shadow-[0_18px_40px_-24px_rgba(184,74,114,0.35)]">
        {/* Línea fina interior del marco doble */}
        <span
          className="pointer-events-none absolute inset-[5px] rounded-xl border border-[#e57fa5]/70"
          aria-hidden="true"
        />

        <div aria-hidden="true">
          {/* Mes en arco */}
          <MonthArc text={monthName} />

          {/* Día de la semana · número · año */}
          <div className="flex items-center justify-center gap-2">
            <FramedLabel>{WEEKDAYS[d.weekday].toUpperCase()}</FramedLabel>
            <span className="px-1 font-serif text-7xl font-bold leading-none text-inv-olive-deep">{d.day}</span>
            <FramedLabel>{d.year}</FramedLabel>
          </div>

          <p className="mt-6 text-center font-script text-[3.4rem] leading-tight text-inv-rose-deep">El Gran Día</p>
          <Flourish />

          <p className="mt-6 text-center font-serif text-xl font-semibold tracking-[0.15em] text-inv-olive-deep">
            {monthName} {d.year}
          </p>

          {/* Calendario del mes (semana de domingo a sábado) */}
          <div className="mt-5 grid grid-cols-7 gap-y-1.5 text-center">
            {WEEKDAY_SHORT.map((w) => (
              <span key={w} className="pb-2 font-sans text-xs font-semibold tracking-[0.06em] text-inv-rose-deep">
                {w}
              </span>
            ))}
            {cells.map((n, i) =>
              n === null ? (
                <span key={`empty-${i}`} />
              ) : n === d.day ? (
                <span key={n} className="relative flex h-10 items-center justify-center">
                  <svg viewBox="0 0 24 22" className="heart-beat absolute h-11 w-11 text-inv-rose-deep drop-shadow">
                    <path
                      fill="currentColor"
                      d="M12 21.4 10.6 20C5.4 15.4 2 12.3 2 8.5 2 5.4 4.4 3 7.5 3c1.7 0 3.4.8 4.5 2.1C13.1 3.8 14.8 3 16.5 3 19.6 3 22 5.4 22 8.5c0 3.8-3.4 6.9-8.6 11.5z"
                    />
                  </svg>
                  <span className="relative -mt-0.5 font-serif text-base font-bold text-white">{n}</span>
                </span>
              ) : (
                <span key={n} className="flex h-10 items-center justify-center font-serif text-base font-semibold text-inv-olive-deep">
                  {n}
                </span>
              )
            )}
          </div>
        </div>
      </div>

      {/* Ramitos de rosas que sobresalen del marco */}
      <CornerFlowers className="-left-8 -top-14" />
      {/* Abajo a la derecha, en espejo para que las flores queden derechas */}
      <CornerFlowers className="-bottom-12 -right-8 -scale-x-100" />
    </div>
  );
}

function MonthArc({ text }: { text: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 240 52" className="mx-auto -mb-1 w-56">
      <defs>
        <path id={id} d="M 22 48 Q 120 6 218 48" />
      </defs>
      <text
        className="fill-inv-rose-deep font-serif"
        style={{ fontSize: 22, fontWeight: 600, letterSpacing: "0.08em" }}
        textAnchor="middle"
      >
        <textPath href={`#${id}`} startOffset="50%">
          {text}
        </textPath>
      </text>
    </svg>
  );
}

/** Texto entre dos líneas finas con remates, como en las invitaciones impresas */
function FramedLabel({ children }: { children: ReactNode }) {
  return (
    <span className="flex w-28 flex-col items-center gap-2">
      <Rule />
      <span className="font-serif text-sm font-semibold tracking-[0.1em] text-inv-rose-deep">{children}</span>
      <Rule />
    </span>
  );
}

function Rule() {
  return (
    <svg viewBox="0 0 112 6" className="w-full text-inv-rose-deep" aria-hidden="true">
      <line x1="6" y1="3" x2="106" y2="3" stroke="currentColor" strokeWidth="1.2" />
      <circle cx="3" cy="3" r="2.4" fill="currentColor" />
      <circle cx="109" cy="3" r="2.4" fill="currentColor" />
    </svg>
  );
}

function Flourish() {
  return (
    <svg viewBox="0 0 220 14" className="mx-auto mt-3 w-56 text-inv-rose-deep" aria-hidden="true">
      <path d="M4 7h82" stroke="currentColor" strokeWidth="1.2" />
      <path d="M134 7h82" stroke="currentColor" strokeWidth="1.2" />
      <path
        d="M88 7c6-6 13-6 18 0-5 6-12 6-18 0z M132 7c-6-6-13-6-18 0 5 6 12 6 18 0z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
      />
      <path d="M110 2 115 7 110 12 105 7z" fill="currentColor" />
    </svg>
  );
}

// ---------- Flores ----------

/** Ramito de flores (imagen elegida por la novia) para las esquinas del marco */
function CornerFlowers({ className = "" }: { className?: string }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- decorativa, tamaño fijo
    <img
      src="/flores-calendario.webp"
      alt=""
      aria-hidden="true"
      draggable={false}
      width={600}
      height={415}
      className={`pointer-events-none absolute z-10 w-36 select-none drop-shadow-sm ${className}`}
    />
  );
}
