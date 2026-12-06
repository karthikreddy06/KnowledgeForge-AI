import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { QueryActivity } from '../api/types'
import { utcDateLabel } from '../utils/format'

export default function QueryChart({ activity }: { activity: QueryActivity['daily_queries'] }) {
  const tick = { fill: 'var(--muted)', fontSize: 11 }
  return (
    <ResponsiveContainer width="100%" height="100%" minWidth={0}>
      <AreaChart data={activity} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
        <defs>
          <linearGradient id="queries-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="var(--chart-blue)" stopOpacity={0.16} />
            <stop offset="100%" stopColor="var(--chart-blue)" stopOpacity={0.01} />
          </linearGradient>
        </defs>
        <CartesianGrid stroke="var(--line)" vertical={false} strokeDasharray="4 4" />
        <XAxis dataKey="date" tickFormatter={utcDateLabel} tick={tick} tickLine={false} axisLine={false} minTickGap={22} />
        <YAxis allowDecimals={false} tick={tick} tickLine={false} axisLine={false} />
        <Tooltip cursor={{ stroke: 'var(--line-strong)' }} labelFormatter={(value) => utcDateLabel(String(value))}
          contentStyle={{ color: 'var(--text)', background: 'var(--surface)', border: '1px solid var(--line)', borderRadius: 10 }} />
        <Area type="linear" dataKey="count" name="Queries" stroke="var(--chart-blue)" strokeWidth={2.5}
          fill="url(#queries-fill)" isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  )
}
