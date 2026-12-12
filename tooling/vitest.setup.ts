import "@testing-library/jest-dom/vitest";

// jsdom has no layout engine. Drag geometry runs in the real-browser suite.
if (typeof ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}
