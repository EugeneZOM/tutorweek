import { Component, type ReactNode } from 'react'
import type { AppData } from '../domain/types'
import { t } from '../i18n'
import { Failure } from './Failure'

/** Catches a crash below it, typically a record the app cannot read. */
export class CrashGuard extends Component<{ data: AppData; onSignOut?: () => void; children: ReactNode }, { crashed: boolean }> {
  state = { crashed: false }

  static getDerivedStateFromError() {
    return { crashed: true }
  }

  render() {
    return this.state.crashed ? <Failure text={t.failure.crashText} data={this.props.data} onSignOut={this.props.onSignOut} /> : this.props.children
  }
}
