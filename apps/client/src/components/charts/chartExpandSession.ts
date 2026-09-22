import { type ReactNode } from 'react'

type ChartExpandSession = {
  title: string
  spatial: boolean
  renderChart: () => ReactNode
  renderStyle: () => ReactNode
}

let session: ChartExpandSession | null = null
let listeners: Array<() => void> = []

export function setChartExpandSession(next: ChartExpandSession) {
  session = next
  listeners.forEach(fn => fn())
}

export function getChartExpandSession() {
  return session
}

export function subscribeChartExpand(fn: () => void) {
  listeners.push(fn)
  return () => { listeners = listeners.filter(item => item !== fn) }
}
