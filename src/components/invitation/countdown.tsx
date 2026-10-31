"use client";

// Contador regresivo "Solo faltan" hasta el inicio de la ceremonia.
// Al llegar a cero muestra "¡Hoy es el gran día!" en el mismo marco.

import { useEffect, useState } from "react";

const SECOND = 1000;
const MINUTE = 60 * SECOND;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

function split(ms: number) {
  return {
    days: Math.floor(ms / DAY),
    hours: Math.floor((ms % DAY) / HOUR),
    minutes: Math.floor((ms % HOUR) / MINUTE),
    seconds: Math.floor((ms % MINUTE) / SECOND),
  };
}

const pad = (n: number) => String(n).padStart(2, "0");
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function Countdown({ target }: { target: string }) {
  const targetMs = Date.parse(target);
  const [now, setNow] = useState(() => Date.now());
  const remaining = Number.isNaN(targetMs) ? 0 : Math.max(0, targetMs - now);
  const done = remaining === 0;

  useEffect(() => {
    if (done) return;
    const timer = setInterval(() => setNow(Date.now()), SECOND);
    return () => clearInterval(timer);
  }, [done]);

  if (Number.isNaN(targetMs)) return null;

  const { days, hours, minutes, seconds } = split(remaining);
  const units = [
    { value: String(days), label: "Días" },
    { value: pad(hours), label: "Horas" },
    { value: pad(minutes), label: "Minutos" },
    { value: pad(seconds), label: "Segundos" },
  ];
  // Se anuncia por minuto, no por segundo, para no saturar a los lectores de pantalla
  const label = done
    ? "¡Hoy es el gran día!"
    : `Faltan ${plural(days, "día", "días")}, ${plural(hours, "hora", "horas")} y ${plural(minutes, "minuto", "minutos")} para la ceremonia`;

  return (
    <fieldset
      role="timer"
      aria-label={label}
      className="mx-auto max-w-xs rounded-2xl border-[1.5px] border-inv-rose-deep px-3 pb-4 pt-1 text-center"
    >
      <legend className="mx-auto px-3 font-script text-3xl leading-none text-inv-rose-deep">Solo faltan</legend>

      {done ? (
        <p className="py-3 font-script text-4xl text-inv-rose-deep">¡Hoy es el gran día!</p>
      ) : (
        <div className="mt-1 flex items-start justify-center" aria-hidden="true">
          {units.map((u, i) => (
            <div key={u.label} className="flex items-start">
              {i > 0 && <span className="px-1 font-serif text-3xl leading-[1.15] text-inv-rose-deep">:</span>}
              <div className="flex w-[3.4rem] flex-col items-center">
                <span className="font-serif text-4xl leading-tight tabular-nums text-inv-olive-deep">{u.value}</span>
                <span className="mt-1 text-[9px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                  {u.label}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </fieldset>
  );
}
