export function probeSaveMessage(
  saved: boolean,
  backendKind: "dexie" | "memory"
): "saved M3 Refresh Probe" | "unsaved memory fallback" | "storage failed" {
  if (!saved) return "storage failed";
  return backendKind === "dexie" ? "saved M3 Refresh Probe" : "unsaved memory fallback";
}
