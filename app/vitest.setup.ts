import "@testing-library/jest-dom/vitest";

// jsdom has no ResizeObserver; the design system's Table and TruncatedText
// measure layout on mount and need one to render in tests.
if (typeof globalThis.ResizeObserver === "undefined") {
  class ResizeObserverStub implements ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  }
  globalThis.ResizeObserver =
    ResizeObserverStub as unknown as typeof ResizeObserver;
}
