/** @param {unknown} value @returns {value is number} */
export function isPort(value) {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= 65535;
}

/** @param {string} value @returns {number | undefined} */
export function parsePort(value) {
  const port = Number(value);
  return /^\d+$/.test(value) && isPort(port) ? port : undefined;
}

/** @param {unknown} value @returns {string | undefined} */
export function normalizeDomain(value) {
  if (typeof value !== "string") return;
  const domain = value.trim().toLowerCase();
  const labels = domain.split(".");
  if (
    domain.length > 253 ||
    labels.length < 2 ||
    !/[a-z]/.test(labels[labels.length - 1]) ||
    labels.some((label) => !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))
  ) return;
  return domain;
}
