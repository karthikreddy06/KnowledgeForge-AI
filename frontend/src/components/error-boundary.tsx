import { Component, type ReactNode } from 'react'
import { ErrorNotice } from './ui'

export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  render() {
    if (this.state.error) {
      return <ErrorNotice error={this.state.error} retry={() => this.setState({ error: null })} />
    }
    return this.props.children
  }
}
