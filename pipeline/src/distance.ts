const radians = Math.PI / 180;
export function kilometers([ax, ay]: [number, number], [bx, by]: [number, number]) {
  const half =
    Math.sin(((by - ay) * radians) / 2) ** 2 +
    Math.cos(ay * radians) * Math.cos(by * radians) * Math.sin(((bx - ax) * radians) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(half)));
}
