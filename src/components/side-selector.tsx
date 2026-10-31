"use client";

export type GroupSide = "bride" | "groom";

/** "Invitado de: Novia | Novio" — define qué dirección ve la invitación */
export function SideSelector({
  value,
  onChange,
  hint,
}: {
  value: GroupSide;
  onChange: (side: GroupSide) => void;
  hint?: string;
}) {
  const options: { side: GroupSide; label: string }[] = [
    { side: "bride", label: "Novia" },
    { side: "groom", label: "Novio" },
  ];
  return (
    <div>
      <p className="text-xs font-semibold text-content-soft mb-1">Invitado de</p>
      <div className="flex gap-2" role="radiogroup" aria-label="Invitado de">
        {options.map((o) => (
          <button
            key={o.side}
            type="button"
            role="radio"
            aria-checked={value === o.side}
            onClick={() => onChange(o.side)}
            className={`flex-1 text-xs font-semibold py-2 rounded-lg transition-colors ${
              value === o.side
                ? "bg-ink text-white"
                : "bg-field text-content-soft hover:bg-line-strong/60"
            }`}
          >
            {o.label}
          </button>
        ))}
      </div>
      {hint && <p className="text-[10px] text-muted-soft mt-1">{hint}</p>}
    </div>
  );
}
