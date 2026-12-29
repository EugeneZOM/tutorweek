import { Component, type ReactNode } from 'react'
import type { AppData } from '../domain/types'
import { findBroken, type BrokenRecord } from '../domain/validate'
import { t } from '../i18n'
import { Failure } from './Failure'

interface Props {
  data: AppData
  onRemove: (records: BrokenRecord[]) => void
  onSignOut?: () => void
  children: ReactNode
}

interface State {
  crashed: boolean
  data?: AppData
}

/** Catches a crash below it, typically a record the app cannot read. */
export class CrashGuard extends Component<Props, State> {
  state: State = { crashed: false }

  static getDerivedStateFromError() {
    return { crashed: true }
  }

  static getDerivedStateFromProps({ data }: Props, state: State) {
    // changed data (a record removed here or fixed on another device) deserves another try
    return data === state.data ? null : { data, crashed: false }
  }

  render() {
    const { data, onRemove, onSignOut, children } = this.props
    if (!this.state.crashed) return children
    const broken = findBroken(data).filter((r) => r.id !== undefined)
    return <Failure text={t.failure.crashText} data={data} broken={broken} onRemove={() => onRemove(broken)} onSignOut={onSignOut} />
  }
}
