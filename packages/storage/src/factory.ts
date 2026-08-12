import { DexieStorage } from "./dexie.js";
import { MemoryStorage } from "./memory.js";
import type { StorageBackend, StorageFactoryOptions } from "./types.js";

/** Opens IndexedDB when possible and otherwise returns a fully usable memory repository set. */
export async function createStorage(options: StorageFactoryOptions = {}): Promise<StorageBackend> {
  if (options.forceMemory || typeof indexedDB === "undefined")
    return {
      kind: "memory",
      repositories: new MemoryStorage(options),
      unavailableReason: {
        kind: "unavailable",
        operation: "open",
        message: "IndexedDB is unavailable."
      }
    };
  const dexie = new DexieStorage(options);
  const opened = await dexie.open();
  if (opened.ok) return { kind: "dexie", repositories: dexie };
  dexie.close();
  return {
    kind: "memory",
    repositories: new MemoryStorage(options),
    unavailableReason: opened.error
  };
}
