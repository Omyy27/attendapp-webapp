"use client";

import { Group, Circle, Rect, Text } from "react-konva";
import type { VenueTable } from "./types";
import { peopleLabel } from "./types";

interface TableShapeProps {
  table: VenueTable;
  people: number;
  isSelected: boolean;
  /** Resaltada desde el buscador */
  isHighlighted: boolean;
  /** Zoom del plano: al alejar, el texto crece para seguir legible */
  scale: number;
  onSelect: () => void;
  onDragEnd: (x: number, y: number) => void;
}

const FONT = "Plus Jakarta Sans, sans-serif";

export function TableShape({ table, people, isSelected, isHighlighted, scale, onSelect, onDragEnd }: TableShapeProps) {
  const radius = table.width / 2;
  const empty = people === 0;
  const fill = empty ? "#f1f5f9" : table.color || "#c8a054";
  const text = empty ? "#64748b" : "#ffffff";
  const ring = isSelected || isHighlighted;
  // Tamaño en pantalla casi constante; con poco zoom solo cabe el número
  const compact = scale < 0.8;
  const titleSize = Math.min(radius * 0.75, Math.max(17, 15 / scale));
  const countSize = Math.min(radius * 0.4, Math.max(12, 11 / scale));
  const countText = compact && people > 0 ? `${people} pers.` : peopleLabel(people);

  const shape = (props: Record<string, unknown>) =>
    table.shape === "circle" ? (
      <Circle radius={radius} {...props} />
    ) : (
      <Rect x={-radius} y={-radius} width={table.width} height={table.height} cornerRadius={10} {...props} />
    );

  return (
    <Group
      x={table.x + radius}
      y={table.y + radius}
      draggable
      rotation={table.rotation}
      onClick={onSelect}
      onTap={onSelect}
      onMouseEnter={(e) => {
        const stage = e.target.getStage();
        if (stage) stage.container().style.cursor = "grab";
      }}
      onMouseLeave={(e) => {
        const stage = e.target.getStage();
        if (stage) stage.container().style.cursor = "";
      }}
      onDragEnd={(e) => {
        e.cancelBubble = true;
        onDragEnd(e.target.x() - radius, e.target.y() - radius);
      }}
    >
      {ring && (
        <Circle
          radius={radius + 9}
          stroke={isHighlighted ? "#38bdf8" : "#0a2540"}
          strokeWidth={4}
          dash={isSelected ? undefined : [8, 4]}
          listening={false}
        />
      )}
      {shape({
        fill,
        stroke: empty ? "#94a3b8" : "#b8943f",
        strokeWidth: 2,
        dash: empty ? [6, 4] : undefined,
        shadowColor: "rgba(0,0,0,0.15)",
        shadowBlur: empty ? 0 : 8,
        shadowOffsetY: 2,
      })}
      <Text
        text={compact ? String(table.table_number) : `Mesa ${table.table_number}`}
        fontSize={titleSize}
        fontFamily={FONT}
        fontStyle="bold"
        fill={text}
        align="center"
        x={-radius}
        y={-titleSize + 2}
        width={table.width}
        listening={false}
      />
      <Text
        text={countText}
        fontSize={countSize}
        fontFamily={FONT}
        fill={text}
        opacity={0.9}
        align="center"
        x={-radius}
        y={6}
        width={table.width}
        listening={false}
      />
    </Group>
  );
}
