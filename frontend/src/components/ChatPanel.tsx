import { useState, useRef, useEffect } from 'react'
import { X, Send } from 'lucide-react'
import { useChat } from '../api'

interface Props {
  open: boolean
  onClose: () => void
}

interface Message {
  role: 'user' | 'assistant'
  text: string
  sql?: string
}

export default function ChatPanel({ open, onClose }: Props) {
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const bottomRef = useRef<HTMLDivElement>(null)
  const chat = useChat()

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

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

  return (
    <div
      className={`fixed top-0 right-0 h-full w-full sm:w-[420px] bg-white shadow-2xl border-l border-slate-200 z-50 flex flex-col transition-transform duration-300 ${open ? 'translate-x-0' : 'translate-x-full'}`}
    >
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-200">
        <h2 className="font-semibold text-slate-800">Ask your finances</h2>
        <button onClick={onClose} className="text-slate-400 hover:text-slate-700"><X size={18} /></button>
      </div>

      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {messages.length === 0 && (
          <p className="text-sm text-slate-400 text-center mt-8">
            Ask anything about your transactions.<br />
            e.g. "How much did I spend on Dining last month?"
          </p>
        )}

        {messages.map((m, i) => (
          <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] rounded-2xl px-4 py-2.5 text-sm ${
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

      <div className="px-4 py-3 border-t border-slate-200 flex gap-2">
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
          <Send size={16} />
        </button>
      </div>
    </div>
  )
}
