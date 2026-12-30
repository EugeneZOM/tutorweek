import { DriveError } from './driveKey'

/** Deleting the account with everything in it (implemented in firebase.ts). Every step can be repeated. */
export interface AccountDeletion {
  /** true if a deletion on this device was interrupted */
  isStarted(): boolean
  /** asks Google who this is, and for Drive unless the key stays there; opens a window, so call it straight from a tap */
  confirm(withDrive: boolean): Promise<void>
  /** deletes everything, the account itself last; never opens a window */
  run(withDrive: boolean): Promise<void>
  /** forgets that a deletion was started; what is already deleted stays deleted */
  cancel(): void
}

/** Why the deletion stopped, which decides what to offer next. */
export type DeletionProblem =
  /** the user closed Google's window */
  | 'closed'
  /** the browser did not open Google's window */
  | 'window'
  | 'otherAccount'
  /** Google wants the user to sign in again */
  | 'signIn'
  /** no access to the key on Drive */
  | 'drive'
  /** Drive itself does not answer the app */
  | 'driveOff'
  | 'failed'

export function deletionProblem(e: unknown): DeletionProblem {
  if (e instanceof DriveError && e.status === 401) return 'signIn'
  if (e instanceof DriveError) return e.noAccess ? 'drive' : 'driveOff'
  switch ((e as { code?: string } | null)?.code) {
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return 'closed'
    case 'auth/popup-blocked':
    case 'auth/operation-not-supported-in-this-environment':
      return 'window'
    case 'auth/user-mismatch':
      return 'otherAccount'
    case 'auth/requires-recent-login':
      return 'signIn'
    default:
      return 'failed'
  }
}
