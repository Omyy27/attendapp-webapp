"use client";

/** Casilla "Es niño/a": va con sus padres y no se le envía invitación */
export function ChildCheckbox({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex items-start gap-2.5 cursor-pointer select-none">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 h-4 w-4 rounded border-line-strong accent-ink"
      />
      <span>
        <span className="text-xs font-semibold text-content-soft block">Es niño/a</span>
        <span className="text-[10px] text-muted-soft">Va con sus padres; no se le envía invitación</span>
      </span>
    </label>
  );
}
