// Shows `fallback` in place of children that cannot be shown, above all lazy code that fails to load (offline, or a
// deploy replaced the files). React keeps a failed import, so the way out of the fallback is a reload.

import { Component } from 'react'

export default class ErrorBoundary extends Component {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    return this.state.failed ? this.props.fallback : this.props.children
  }
}
