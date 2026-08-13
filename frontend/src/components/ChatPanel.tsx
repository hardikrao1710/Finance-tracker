import { useState, useRef, useEffect } from 'react'
import { X, Send, Minus, MessageCircle } from 'lucide-react'
import { useChat } from '../api'

interface Message {
  role: 'user' | 'assistant'
  text: string
  sql?: string
}

const DEFAULT_W = 380
const DEFAULT_H = 500
const MIN_W = 280
const MIN_H = 200

function initPos() {
  return {
    x: Math.max(0, window.innerWidth - DEFAULT_W - 24),
    y: Math.max(0, window.innerHeight - DEFAULT_H - 24),
  }
}

export default function ChatPanel() {
  const [open, setOpen] = useState(false)
  const [minimised, setMinimised] = useState(false)
  const [pos, setPos] = useState(initPos)
  const [size, setSize] = useState({ w: DEFAULT_W, h: DEFAULT_H })
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)
  const chat = useChat()
  const dragRef = useRef<{ startX: number; startY: number; startPX: number; startPY: number } | null>(null)
  const resizeRef = useRef<{ startX: number; startY: number; startW: number; startH: number } | null>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  useEffect(() => {
    function onMouseMove(e: MouseEvent) {
      if (dragRef.current) {
        const { startX, startY, startPX, startPY } = dragRef.current
        setPos({
          x: Math.max(0, Math.min(window.innerWidth - size.w, startPX + (e.clientX - startX))),
          y: Math.max(0, Math.min(window.innerHeight - 48, startPY + (e.clientY - startY))),
        })
      }
      if (resizeRef.current) {
        const { startX, startY, startW, startH } = resizeRef.current
        setSize({
          w: Math.max(MIN_W, startW + (e.clientX - startX)),
          h: Math.max(MIN_H, startH + (e.clientY - startY)),
        })
      }
    }
    function onMouseUp() {
      dragRef.current = null
      resizeRef.current = null
    }
    window.addEventListener('mousemove', onMouseMove)
    window.addEventListener('mouseup', onMouseUp)
    return () => {
      window.removeEventListener('mousemove', onMouseMove)
      window.removeEventListener('mouseup', onMouseUp)
    }
  }, [size.w])

  function startDrag(e: React.MouseEvent) {
    if ((e.target as HTMLElement).closest('button')) return
    e.preventDefault()
    dragRef.current = { startX: e.clientX, startY: e.clientY, startPX: pos.x, startPY: pos.y }
  }

  function startResize(e: React.MouseEvent) {
    e.preventDefault()
    e.stopPropagation()
    resizeRef.current = { startX: e.clientX, startY: e.clientY, startW: size.w, startH: size.h }
  }

  function send() {
    const q = input.trim()
    if (!q) return
    setInput('')
    setMessages(m => [...m, { role: 'user', text: q }])
    chat.mutate(q, {
      onSuccess: (d: any) => {
        setMessages(m => [...m, {
          role: 'assistant',
          text: d.answer ?? d.message ?? JSON.stringify(d),
          sql: d.sql,
        }])
      },
      onError: () => {
        setMessages(m => [...m, { role: 'assistant', text: 'Sorry, something went wrong.' }])
      },
    })
  }

  if (!open) {
    return (
      <button
        onClick={() => { setOpen(true); setMinimised(false) }}
        style={{ position: 'fixed', bottom: 24, right: 24 }}
        className="z-50 w-12 h-12 bg-indigo-600 text-white rounded-full shadow-xl hover:bg-indigo-700 hover:scale-105 transition-transform flex items-center justify-center"
        title="Ask your finances"
      >
        <MessageCircle size={22} />
      </button>
    )
  }

  return (
    <div
      style={minimised
        ? { position: 'fixed', right: 24, bottom: 0, width: size.w }
        : { position: 'fixed', left: pos.x, top: pos.y, width: size.w, height: size.h }}
      className={`z-50 bg-white shadow-2xl border border-slate-200 flex flex-col overflow-hidden ${
        minimised ? 'rounded-t-xl border-b-0' : 'rounded-xl'
      }`}
    >
      {/* draggable header — drag disabled when minimised */}
      <div
        onMouseDown={minimised ? undefined : startDrag}
        className={`flex items-center justify-between px-4 py-3 border-b border-slate-200 bg-white select-none rounded-t-xl shrink-0 ${
          minimised ? 'cursor-default' : 'cursor-grab active:cursor-grabbing'
        }`}
      >
        <div className="flex items-center gap-2">
          <MessageCircle size={14} className="text-indigo-500" />
          <span className="font-semibold text-slate-800 text-sm">Ask your finances</span>
        </div>
        <div className="flex items-center gap-0.5">
          <button
            onMouseDown={e => e.stopPropagation()}
            onClick={() => setMinimised(m => !m)}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md transition-colors"
            title={minimised ? 'Expand' : 'Minimise'}
          >
            <Minus size={13} />
          </button>
          <button
            onMouseDown={e => e.stopPropagation()}
            onClick={() => { setOpen(false); setPos(initPos()) }}
            className="p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md transition-colors"
            title="Close"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {!minimised && (
        <>
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 min-h-0">
            {messages.length === 0 && (
              <p className="text-sm text-slate-400 text-center mt-8 leading-relaxed">
                Ask anything about your transactions.<br />
                <span className="text-xs">e.g. "How much did I spend on Dining last month?"</span>
              </p>
            )}
            {messages.map((m, i) => (
              <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div className={`max-w-[85%] rounded-2xl px-3.5 py-2 text-sm ${
                  m.role === 'user'
                    ? 'bg-indigo-600 text-white rounded-br-sm'
                    : 'bg-slate-100 text-slate-800 rounded-bl-sm'
                }`}>
                  <p className="whitespace-pre-wrap">{m.text}</p>
                  {m.sql && (
                    <details className="mt-2 text-xs opacity-70">
                      <summary className="cursor-pointer">SQL</summary>
                      <pre className="mt-1 whitespace-pre-wrap font-mono text-[10px]">{m.sql}</pre>
                    </details>
                  )}
                </div>
              </div>
            ))}
            {chat.isPending && (
              <div className="flex justify-start">
                <div className="bg-slate-100 rounded-2xl rounded-bl-sm px-4 py-2.5 text-sm text-slate-500">
                  Thinking…
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <div className="px-3 py-3 border-t border-slate-200 flex gap-2 shrink-0">
            <input
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && !e.shiftKey && send()}
              placeholder="Ask a question…"
              className="flex-1 text-sm border border-slate-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
            <button
              onClick={send}
              disabled={chat.isPending || !input.trim()}
              className="p-2 bg-indigo-600 text-white rounded-lg hover:bg-indigo-700 disabled:opacity-50 transition-colors"
            >
              <Send size={15} />
            </button>
          </div>

          {/* resize handle (bottom-right corner) */}
          <div
            onMouseDown={startResize}
            className="absolute bottom-0 right-0 w-4 h-4 cursor-se-resize"
            style={{ background: 'linear-gradient(135deg, transparent 50%, #cbd5e1 50%, #94a3b8 100%)' }}
          />
        </>
      )}
    </div>
  )
}
