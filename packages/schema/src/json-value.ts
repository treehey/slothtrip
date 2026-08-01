export function isJsonCompatible(value: unknown, active = new WeakSet<object>()): boolean {
  if (
    value === null ||
    typeof value === "string" ||
    typeof value === "boolean" ||
    (typeof value === "number" && Number.isFinite(value))
  ) {
    return true;
  }
  if (typeof value !== "object" || value === null || active.has(value)) {
    return false;
  }

  active.add(value);
  let compatible: boolean;
  if (Array.isArray(value)) {
    compatible = value.every((entry) => isJsonCompatible(entry, active));
  } else if (
    Object.getPrototypeOf(value) !== Object.prototype &&
    Object.getPrototypeOf(value) !== null
  ) {
    compatible = false;
  } else {
    compatible = Object.values(value).every((entry) => isJsonCompatible(entry, active));
  }
  active.delete(value);
  return compatible;
}
