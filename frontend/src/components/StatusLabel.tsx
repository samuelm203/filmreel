import type { Status } from '@/lib/api'

const labels: Record<Status, string> = {
  'want-to-watch': 'Want to Watch',
  'in-progress': 'In progress',
  finished: 'Finished',
  waiting: 'Waiting',
}

export function StatusLabel({ status }: { status: Status }) {
  return <p className="text-sm">{labels[status]}</p>
}
