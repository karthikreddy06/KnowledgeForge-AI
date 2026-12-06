import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { CircleAlert, CircleCheck, Info, X } from 'lucide-react'

type NoticeTone = 'success' | 'error' | 'info'
type Toast = { id: number; message: string; tone: NoticeTone }
const ToastContext = createContext<((message: string, tone?: NoticeTone) => void) | null>(null)
const icons = { success: CircleCheck, error: CircleAlert, info: Info }

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([])
  const timers = useRef(new Map<number, number>())
  const nextId = useRef(0)

  const remove = useCallback((id: number) => {
    window.clearTimeout(timers.current.get(id))
    timers.current.delete(id)
    setToasts((values) => values.filter((toast) => toast.id !== id))
  }, [])

  const notify = useCallback((message: string, tone: NoticeTone = 'success') => {
    const id = ++nextId.current
    setToasts((values) => [...values, { id, message, tone }])
    timers.current.set(id, window.setTimeout(() => remove(id), tone === 'error' ? 8500 : 5000))
  }, [remove])

  useEffect(() => {
    const activeTimers = timers.current
    return () => activeTimers.forEach((timer) => window.clearTimeout(timer))
  }, [])

  return (
    <ToastContext.Provider value={notify}>
      {children}
      <div className="toast-stack" aria-label="Notifications">
        {toasts.map(({ id, message, tone }) => {
          const Icon = icons[tone]
          return (
            <div className={`toast tone-${tone}`} key={id} role={tone === 'error' ? 'alert' : 'status'}>
              <Icon size={18} aria-hidden="true" />
              <span>{message}</span>
              <button className="icon-button" aria-label="Dismiss notification" onClick={() => remove(id)}><X size={16} /></button>
            </div>
          )
        })}
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const context = useContext(ToastContext)
  if (!context) throw new Error('Toast provider is missing.')
  return context
}
