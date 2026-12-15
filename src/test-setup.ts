import '@testing-library/jest-dom/vitest'

// jsdom has no canvas: say "no context" quietly instead of logging "Not implemented" on every WebGL probe.
HTMLCanvasElement.prototype.getContext = (() => null) as typeof HTMLCanvasElement.prototype.getContext

// jsdom may lack the dialog methods: showing and closing just set and remove `open`.
function showModal(this: HTMLDialogElement) {
  this.setAttribute('open', '')
}
function close(this: HTMLDialogElement) {
  this.removeAttribute('open')
}
if (typeof HTMLDialogElement.prototype.showModal !== 'function') HTMLDialogElement.prototype.showModal = showModal
if (typeof HTMLDialogElement.prototype.close !== 'function') HTMLDialogElement.prototype.close = close
