import { LANGUAGES, setLang } from '../i18n'
import { useLang } from '../i18n/useLang'
import { Segmented } from './kit'

export function LanguagePicker({ size }: { size?: 'md' | 'sm' }) {
  return <Segmented value={useLang()} onChange={setLang} options={LANGUAGES} size={size} />
}
