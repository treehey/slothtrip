import { clone, ok } from "./base.js";
import {
  AUTOSAVE_DEBOUNCE_MS,
  type AutosaveControllerOptions,
  type LifecycleEventTarget,
  type StorageResult,
  type VisibilityDocument,
  type WorkspaceRecord
} from "./types.js";

/** Debounced persistence adapter. It never mutates domain data, revisions, or Undo history. */
export class AutosaveController {
  private timer: ReturnType<typeof setTimeout> | undefined;
  private pending = false;
  private disposed = false;
  private generation = 0;
  private draining: Promise<StorageResult<WorkspaceRecord | undefined>> | undefined;
  private readonly delayMs: number;
  constructor(private readonly options: AutosaveControllerOptions) {
    this.delayMs = options.delayMs ?? AUTOSAVE_DEBOUNCE_MS;
  }
  schedule(): void {
    if (this.disposed) return;
    this.pending = true;
    this.generation += 1;
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = undefined;
      void this.flush();
    }, this.delayMs);
  }
  async flush(): Promise<StorageResult<WorkspaceRecord | undefined>> {
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
    if (this.draining !== undefined) return this.draining;
    if (!this.pending) return ok(undefined);
    this.draining = this.drain();
    try {
      return await this.draining;
    } finally {
      this.draining = undefined;
    }
  }
  markUnavailable(): void {
    this.options.onStatus?.("unsaved");
  }
  dispose(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    this.disposed = true;
  }

  private async drain(): Promise<StorageResult<WorkspaceRecord | undefined>> {
    let lastSaved: WorkspaceRecord | undefined;
    while (this.pending) {
      this.pending = false;
      const generation = this.generation;
      const workspace = this.options.getWorkspace();
      if (workspace === undefined) continue;
      this.options.onStatus?.("saving");
      const saved = await this.options.repository.save(clone(workspace));
      if (!saved.ok) {
        this.pending = true;
        this.options.onStatus?.("failed", saved.error);
        return saved;
      }
      lastSaved = saved.value;
      if (generation === this.generation && !this.pending)
        this.options.onStatus?.(this.durability() === "durable" ? "saved" : "unsaved");
    }
    return ok(lastSaved);
  }

  private durability(): "durable" | "memory" {
    return typeof this.options.durability === "function"
      ? this.options.durability()
      : (this.options.durability ?? "memory");
  }
}

/** Thin DOM lifecycle bridge, intentionally independent from any UI state library. */
export class AutosaveLifecycleAdapter {
  private readonly onPageHide = () => {
    void this.controller.flush();
  };
  private readonly onVisibilityChange = () => {
    if (this.document.visibilityState === "hidden") void this.controller.flush();
  };
  constructor(
    private readonly controller: AutosaveController,
    private readonly page: LifecycleEventTarget,
    private readonly document: VisibilityDocument
  ) {}
  start(): void {
    this.page.addEventListener("pagehide", this.onPageHide);
    this.document.addEventListener("visibilitychange", this.onVisibilityChange);
  }
  dispose(): void {
    this.page.removeEventListener("pagehide", this.onPageHide);
    this.document.removeEventListener("visibilitychange", this.onVisibilityChange);
    this.controller.dispose();
  }
}
