import { renameKeys } from './renameKeys'

try {
  renameKeys(localStorage)
} catch {
  // storage is unavailable (private mode) — nothing to move
}
