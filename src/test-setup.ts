import '@testing-library/jest-dom/vitest'

// jsdom has no canvas: say "no context" quietly instead of logging "Not implemented" on every WebGL probe.
HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext
