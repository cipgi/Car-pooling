export function roundCurrency(value) {
  const normalized = Number(value || 0);
  return Math.max(0, Number(normalized.toFixed(2)));
}
