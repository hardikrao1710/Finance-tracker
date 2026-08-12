import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { AppData, Transaction } from './types'

interface AccountConfig { name: string; bank: string; format: string }

// ── Fetchers ──────────────────────────────────────────────────────────────────

async function fetchAppData(): Promise<AppData> {
  const res = await fetch('/api/data')
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

export async function fetchAccounts(): Promise<AccountConfig[]> {
  const res = await fetch('/accounts-config')
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

async function fetchTransferMatches(id: number): Promise<Transaction[]> {
  const res = await fetch(`/find-transfer-matches?id=${id}`)
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}

// ── Query hooks ───────────────────────────────────────────────────────────────

export function useAppData() {
  return useQuery({ queryKey: ['appData'], queryFn: fetchAppData, staleTime: 30_000 })
}

export function useAccounts() {
  return useQuery({ queryKey: ['accounts'], queryFn: fetchAccounts, staleTime: Infinity })
}

export function useTransferMatches(id: number | null) {
  return useQuery({
    queryKey: ['transferMatches', id],
    queryFn: () => fetchTransferMatches(id!),
    enabled: id !== null,
  })
}

// ── Mutation hooks ────────────────────────────────────────────────────────────

export function usePatchCategory() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id, category }: { id: number; category: string }) => {
      const res = await fetch('/update-category', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, category }),
      })
      if (!res.ok) throw new Error(await res.text())
      return res.json() as Promise<{ ok: boolean; updated: number }>
    },
    // Optimistic: invalidate so the table re-fetches with new categories
    onSuccess: () => qc.invalidateQueries({ queryKey: ['appData'] }),
  })
}

export function useLinkTransfers() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ id_a, id_b }: { id_a: number; id_b: number }) => {
      const res = await fetch('/link-transfers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_a, id_b }),
      })
      if (!res.ok) throw new Error(await res.text())
      return res.json()
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['appData'] }),
  })
}

export function useUploadStatement() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ file, account }: { file: File; account: string }) => {
      const fd = new FormData()
      fd.append('file', file)
      fd.append('account', account)
      const res = await fetch('/upload-statement', { method: 'POST', body: fd })
      if (!res.ok) throw new Error(await res.text())
      return res.json() as Promise<{ ok: boolean; imported: number; months: string[] }>
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['appData'] }),
  })
}

export function useParseScreenshot() {
  return useMutation({
    mutationFn: async (file: File) => {
      const fd = new FormData()
      fd.append('file', file)
      const res = await fetch('/parse-screenshot', { method: 'POST', body: fd })
      if (!res.ok) throw new Error(await res.text())
      return res.json() as Promise<{ ok: boolean; transactions: Partial<Transaction>[] }>
    },
  })
}

export function useConfirmScreenshot() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({
      transactions,
      account,
    }: {
      transactions: Partial<Transaction>[]
      account: string
    }) => {
      const res = await fetch('/confirm-screenshot-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ transactions, account }),
      })
      if (!res.ok) throw new Error(await res.text())
      return res.json() as Promise<{ ok: boolean; imported: number; months: string[] }>
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['appData'] }),
  })
}

export function useChat() {
  return useMutation({
    mutationFn: async (question: string) => {
      const res = await fetch('/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
      })
      if (!res.ok) throw new Error(await res.text())
      return res.json() as Promise<{ answer: string; sql: string; row_count: number }>
    },
  })
}
