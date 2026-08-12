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
  /** Generation captured by the latest active repository write. */
  private lastAttemptedGeneration = 0;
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
    if (this.disposed) return ok(undefined);
    if (this.timer !== undefined) {
      clearTimeout(this.timer);
      this.timer = undefined;
    }
    if (this.draining !== undefined) return this.joinDrain(this.draining);
    if (!this.pending) return ok(undefined);
    return this.startDrain();
  }

  private startDrain(): Promise<StorageResult<WorkspaceRecord | undefined>> {
    const draining = this.drain();
    this.draining = draining;
    void draining.then(
      () => {
        if (this.draining === draining) this.draining = undefined;
      },
      () => {
        if (this.draining === draining) this.draining = undefined;
      }
    );
    return draining;
  }

  /**
   * A flush arriving during an active write must not be swallowed. It retries only when a
   * newer schedule happened after that write started, so a single failed write cannot spin.
   */
  private async joinDrain(
    draining: Promise<StorageResult<WorkspaceRecord | undefined>>
  ): Promise<StorageResult<WorkspaceRecord | undefined>> {
    const result = await draining;
    if (this.disposed) return ok(undefined);
    if (this.pending && this.generation > this.lastAttemptedGeneration) return this.flush();
    return result;
  }
  markUnavailable(): void {
    if (!this.disposed) this.options.onStatus?.("unsaved");
  }
  dispose(): void {
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    this.pending = false;
    this.disposed = true;
  }

  private async drain(): Promise<StorageResult<WorkspaceRecord | undefined>> {
    let lastSaved: WorkspaceRecord | undefined;
    while (this.pending && !this.disposed) {
      this.pending = false;
      const generation = this.generation;
      this.lastAttemptedGeneration = generation;
      const workspace = this.options.getWorkspace();
      if (workspace === undefined) continue;
      this.options.onStatus?.("saving");
      const saved = await this.options.repository.save(clone(workspace));
      if (this.disposed) return ok(undefined);
      if (!saved.ok) {
        this.pending = true;
        this.options.onStatus?.("failed", saved.error);
        return saved;
      }
      lastSaved = saved.value;
      if (generation === this.generation && !this.pending)
        this.options.onStatus?.(this.durability() === "durable" ? "saved" : "unsaved");
    }
    return ok(this.disposed ? undefined : lastSaved);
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
