"use client";

interface EditorToolbarProps {
  onAdd: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFit: () => void;
  canZoomIn: boolean;
  canZoomOut: boolean;
}

function ToolButton({
  onClick,
  label,
  disabled,
  primary,
  children,
}: {
  onClick: () => void;
  label: string;
  disabled?: boolean;
  primary?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className={`w-11 h-11 rounded-xl flex items-center justify-center transition-colors disabled:opacity-40 ${
        primary
          ? "bg-ink dark:bg-gold dark:text-ink text-white shadow-card hover:bg-ink-light"
          : "bg-field text-content-soft hover:bg-line-strong/60 hover:text-content"
      }`}
    >
      {children}
    </button>
  );
}

const svg = (children: React.ReactNode) => (
  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    {children}
  </svg>
);

/** Herramientas del plano, flotando en la esquina inferior */
export function EditorToolbar({ onAdd, onZoomIn, onZoomOut, onFit, canZoomIn, canZoomOut }: EditorToolbarProps) {
  return (
    <div className="absolute bottom-3 right-3 z-10 flex items-center gap-1.5 rounded-2xl border border-line-strong bg-card/95 p-1.5 shadow-lift backdrop-blur">
      <ToolButton onClick={onAdd} label="Agregar mesa" primary>
        {svg(<path d="M12 5v14M5 12h14" />)}
      </ToolButton>
      <ToolButton onClick={onZoomOut} label="Alejar" disabled={!canZoomOut}>
        {svg(<><circle cx="11" cy="11" r="7" /><path d="M8 11h6M21 21l-4.35-4.35" /></>)}
      </ToolButton>
      <ToolButton onClick={onZoomIn} label="Acercar" disabled={!canZoomIn}>
        {svg(<><circle cx="11" cy="11" r="7" /><path d="M11 8v6M8 11h6M21 21l-4.35-4.35" /></>)}
      </ToolButton>
      <ToolButton onClick={onFit} label="Ver todas las mesas">
        {svg(<path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" />)}
      </ToolButton>
    </div>
  );
}
