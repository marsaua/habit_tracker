export function polarToCartesian(
  cx: number, cy: number, r: number, angleDeg: number
): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

export function arcPath(
  cx: number, cy: number, r: number,
  startAngle: number, endAngle: number
): string {
  const delta = (endAngle - startAngle + 360) % 360;
  // Full circle: SVG can't render start===end arc, split into two 180° arcs
  if (delta < 1e-9 || Math.abs(endAngle - startAngle) >= 360) {
    const mid = polarToCartesian(cx, cy, r, startAngle + 180);
    const start = polarToCartesian(cx, cy, r, startAngle);
    return (
      `M ${start.x} ${start.y} A ${r} ${r} 0 1 1 ${mid.x} ${mid.y} ` +
      `A ${r} ${r} 0 1 1 ${start.x} ${start.y}`
    );
  }
  const start = polarToCartesian(cx, cy, r, startAngle);
  const end = polarToCartesian(cx, cy, r, endAngle);
  const largeArc = delta > 180 ? 1 : 0;
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 1 ${end.x} ${end.y}`;
}
