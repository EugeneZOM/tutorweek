import { useEffect, useState } from 'react'
import type { CalendarAccess } from '../data/googleCalendar'
import { useData } from '../data/useData'
import { t } from '../i18n'
import { Button, Card } from '../ui/kit'

const KEY = 'tutorweek:calendar-offer'

function dismissed() {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/** Offers the calendar once, when there is something to put into it. Sync stays off until the user turns it on. */
export function CalendarOffer({ access, onOpen }: { access: CalendarAccess; onOpen: () => void }) {
  const { data } = useData()
  const [hidden, setHidden] = useState(dismissed)
  const [off, setOff] = useState(false)
  useEffect(() => access.watch((s) => setOff(!s.enabled && !s.calendarId)), [access])

  if (hidden || !off || !data.students.some((s) => !s.demo)) return null
  const hide = () => {
    setHidden(true)
    try {
      localStorage.setItem(KEY, '1')
    } catch {
      // private mode: the offer will show again
    }
  }
  return (
    <Card className="space-y-3">
      <p className="text-sm leading-relaxed">
        📅 <b>{t.calendar.offerTitle}</b> {t.calendar.offerText}
      </p>
      <div className="grid grid-cols-2 gap-2">
        <Button size="sm" onClick={hide}>
          {t.calendar.notNow}
        </Button>
        <Button
          variant="primary"
          size="sm"
          onClick={() => {
            hide()
            onOpen()
          }}
        >
          {t.calendar.setUp}
        </Button>
      </div>
    </Card>
  )
}
