// @ts-check
// Shows `fallback` in place of children that cannot be shown, above all lazy code that fails to load (offline, or a
// deploy replaced the files). React keeps a failed import, so the way out of the fallback is a reload.

import { Component } from 'react'

/** @import { ReactNode } from 'react' */
/** @typedef {{ fallback: ReactNode, children: ReactNode }} Props */

// Typed on the base class: an `extends` JSDoc tag with type arguments is reported as a mismatch (TS8023).
export default class ErrorBoundary extends /** @type {typeof Component<Props, { failed: boolean }>} */ (Component) {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}
