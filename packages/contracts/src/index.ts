export const TASK_KINDS = [
  'chart',
  'text-graph',
  'analysis',
  'citation',
  'document-check',
  'literature-search',
  'source-compare',
] as const

export type TaskKind = (typeof TASK_KINDS)[number]

export interface CreateTaskRequest {
  kind: TaskKind
  aiEnabled: boolean
  inputSummary?: string
}

export interface Task {
  id: string
  kind: TaskKind
  status: 'queued' | 'running' | 'succeeded' | 'failed' | 'cancelled'
  aiEnabled: boolean
  inputSummary?: string
  createdAt: string
  updatedAt: string
}

export interface ApiHealth {
  status: 'ok'
  service: 'api'
  time: string
}
