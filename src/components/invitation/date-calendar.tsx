// Tarjeta "El Gran Día": fecha destacada y calendario del mes con el día de la boda
// marcado con un corazón. Usa los colores de la invitación (oliva, rosa y hueso).

import type { ReactNode } from "react";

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
    <div
      className="relative mx-auto max-w-sm overflow-hidden rounded-md px-6 pb-9 pt-8 text-inv-olive-deep shadow-[0_20px_45px_-22px_rgba(184,74,114,0.28)]"
      style={{ background: "radial-gradient(120% 90% at 50% 0%, #fff4f8 0%, #fde6ee 55%, #f9d3e0 100%)" }}
      role="img"
      aria-label={`La boda es el ${label}`}
    >
      <span className="pointer-events-none absolute inset-2.5 rounded-sm border border-inv-rose-deep/30" aria-hidden="true" />
      <Flowers className="-left-3 -top-3" />
      <Flowers className="-bottom-3 -right-3 rotate-180" />

      <div aria-hidden="true">
        {/* Mes en arco */}
        <svg viewBox="0 0 240 46" className="mx-auto -mb-1 w-52">
          <defs>
            <path id="month-arc" d="M 20 44 Q 120 4 220 44" />
          </defs>
          <text
            className="fill-inv-rose-deep font-serif"
            style={{ fontSize: 19, letterSpacing: "0.12em" }}
            textAnchor="middle"
          >
            <textPath href="#month-arc" startOffset="50%">
              {monthName}
            </textPath>
          </text>
        </svg>

        {/* Día de la semana · número · año */}
        <div className="flex items-center justify-center gap-3">
          <FramedLabel>{WEEKDAYS[d.weekday].toUpperCase()}</FramedLabel>
          <span className="font-serif text-6xl leading-none text-inv-olive-deep">{d.day}</span>
          <FramedLabel>{d.year}</FramedLabel>
        </div>

        <p className="mt-6 text-center font-script text-5xl leading-tight text-inv-rose-deep">El Gran Día</p>
        <Flourish />

        <p className="mt-5 text-center font-serif text-lg tracking-[0.12em] text-inv-olive-deep">
          {monthName} {d.year}
        </p>

        {/* Calendario del mes (semana de domingo a sábado) */}
        <div className="mt-4 grid grid-cols-7 gap-y-2 text-center">
          {WEEKDAY_SHORT.map((w) => (
            <span key={w} className="pb-1 text-[10px] font-semibold tracking-[0.12em] text-inv-rose-deep">
              {w}
            </span>
          ))}
          {cells.map((n, i) =>
            n === null ? (
              <span key={`empty-${i}`} />
            ) : n === d.day ? (
              <span key={n} className="relative flex h-8 items-center justify-center">
                <svg viewBox="0 0 24 22" className="heart-beat absolute h-9 w-9 text-inv-rose-deep drop-shadow">
                  <path
                    fill="currentColor"
                    d="M12 21.4 10.6 20C5.4 15.4 2 12.3 2 8.5 2 5.4 4.4 3 7.5 3c1.7 0 3.4.8 4.5 2.1C13.1 3.8 14.8 3 16.5 3 19.6 3 22 5.4 22 8.5c0 3.8-3.4 6.9-8.6 11.5z"
                  />
                </svg>
                <span className="relative font-serif text-sm font-semibold text-inv-bone">{n}</span>
              </span>
            ) : (
              <span key={n} className="flex h-8 items-center justify-center font-serif text-sm text-inv-olive-deep/85">
                {n}
              </span>
            )
          )}
        </div>
      </div>
    </div>
  );
}

/** Texto entre dos líneas finas con remates, como en las invitaciones impresas */
function FramedLabel({ children }: { children: ReactNode }) {
  return (
    <span className="flex w-24 flex-col items-center gap-1.5">
      <Rule />
      <span className="font-serif text-sm tracking-[0.14em] text-inv-rose-deep">{children}</span>
      <Rule />
    </span>
  );
}

function Rule() {
  return (
    <svg viewBox="0 0 96 6" className="w-full text-inv-rose-deep/70" aria-hidden="true">
      <line x1="6" y1="3" x2="90" y2="3" stroke="currentColor" strokeWidth="1" />
      <circle cx="3" cy="3" r="2" fill="currentColor" />
      <circle cx="93" cy="3" r="2" fill="currentColor" />
    </svg>
  );
}

function Flourish() {
  return (
    <svg viewBox="0 0 200 12" className="mx-auto mt-2 w-48 text-inv-rose-deep/70" aria-hidden="true">
      <path d="M4 6h72" stroke="currentColor" strokeWidth="1" />
      <path d="M124 6h72" stroke="currentColor" strokeWidth="1" />
      <path d="M78 6c6-5 12-5 16 0-4 5-10 5-16 0z M122 6c-6-5-12-5-16 0 4 5 10 5 16 0z" fill="none" stroke="currentColor" strokeWidth="1" />
      <path d="M100 1.5 104.5 6 100 10.5 95.5 6z" fill="currentColor" />
    </svg>
  );
}

/** Ramito de flores para las esquinas */
function Flowers({ className = "" }: { className?: string }) {
  const petals = (cx: number, cy: number, r: number) =>
    [0, 72, 144, 216, 288].map((a) => {
      const rad = (a * Math.PI) / 180;
      return (
        <ellipse
          key={a}
          cx={cx + Math.cos(rad) * r}
          cy={cy + Math.sin(rad) * r}
          rx={r * 0.95}
          ry={r * 0.7}
          transform={`rotate(${a} ${cx + Math.cos(rad) * r} ${cy + Math.sin(rad) * r})`}
        />
      );
    });
  return (
    <svg
      viewBox="0 0 120 120"
      className={`pointer-events-none absolute h-28 w-28 ${className}`}
      aria-hidden="true"
    >
      {/* Hojas */}
      <g fill="#8a956a" opacity="0.9">
        <path d="M60 58c14-14 34-16 46-10-10 10-30 16-46 10z" />
        <path d="M56 62c-4 18 2 36 12 44 4-12-2-32-12-44z" />
        <path d="M50 52c-8-12-8-30-2-40 8 8 10 26 2 40z" />
      </g>
      {/* Flores */}
      <g fill="#f591b3">{petals(40, 40, 12)}</g>
      <circle cx="40" cy="40" r="6" fill="#b84a72" />
      <g fill="#fffdf7">{petals(72, 30, 8)}</g>
      <circle cx="72" cy="30" r="4" fill="#b84a72" />
      <g fill="#fffdf7">{petals(30, 76, 7)}</g>
      <circle cx="30" cy="76" r="3.5" fill="#b84a72" />
      {/* Botones */}
      <circle cx="92" cy="58" r="3" fill="#b84a72" opacity="0.85" />
      <circle cx="58" cy="92" r="3" fill="#b84a72" opacity="0.85" />
    </svg>
  );
}
