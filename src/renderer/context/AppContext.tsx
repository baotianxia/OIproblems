import { createContext, useContext, useState, useCallback, useEffect, useRef, ReactNode } from 'react'
import type { SelectedNode } from '../types'

interface AppState {
  selectedNode: SelectedNode | null
  treeVersion: number
  dataVersion: number
  contentReloadSignal: number
  isDark: boolean
}

interface AppContextType extends AppState {
  selectNode: (node: SelectedNode | null) => void
  refreshTree: () => Promise<void>
  bumpDataVersion: () => void
  bumpContentReload: () => void
  toggleTheme: () => void
  /** Shared tree data so the initial render only fetches it once. */
  ensureTreeData: () => Promise<TreeBasicData>
}

const AppContext = createContext<AppContextType | null>(null)

export function AppProvider({ children }: { children: ReactNode }): JSX.Element {
  const [selectedNode, setSelectedNode] = useState<SelectedNode | null>(null)
  const [treeVersion, setTreeVersion] = useState(0)
  const [dataVersion, setDataVersion] = useState(0)
  const [contentReloadSignal, setContentReloadSignal] = useState(0)
  const [isDark, setIsDark] = useState(() => {
    try {
      return localStorage.getItem('theme') === 'dark'
    } catch {
      return false
    }
  })

  const treeDataRef = useRef<TreeBasicData | null>(null)
  const treePromiseRef = useRef<Promise<TreeBasicData> | null>(null)
  const treeGenerationRef = useRef(0)

  const fetchTreeData = useCallback((): Promise<TreeBasicData> => {
    if (treePromiseRef.current) return treePromiseRef.current
    const generation = treeGenerationRef.current
    // The renderer can become ready before the main process finished opening
    // the database. Retry briefly instead of ending up with an empty sidebar.
    const load = async (): Promise<TreeBasicData> => {
      let lastError: unknown
      for (let attempt = 0; attempt < 20; attempt++) {
        try {
          return await window.api.tree.getBasic()
        } catch (err) {
          lastError = err
          await new Promise(resolve => setTimeout(resolve, 50))
        }
      }
      throw lastError
    }
    const promise = load().then((data: TreeBasicData) => {
      // Ignore a stale response if a refresh started while this request was in flight.
      if (generation === treeGenerationRef.current) {
        treeDataRef.current = data
      }
      return data
    }).finally(() => {
      if (treePromiseRef.current === promise) treePromiseRef.current = null
    })
    treePromiseRef.current = promise
    return promise
  }, [])

  const ensureTreeData = useCallback((): Promise<TreeBasicData> => {
    if (treeDataRef.current) return Promise.resolve(treeDataRef.current)
    return fetchTreeData()
  }, [fetchTreeData])

  useEffect(() => {
    let cancelled = false
    ensureTreeData()
      .then(() => window.api.ui.get('theme'))
      .then(val => {
        if (cancelled) return
        const dark = val === 'dark'
        setIsDark(dark)
        try {
          localStorage.setItem('theme', dark ? 'dark' : 'light')
        } catch {
          // Ignore storage failures.
        }
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [ensureTreeData])

  const selectNode = useCallback((node: SelectedNode | null) => {
    setSelectedNode(node)
  }, [])

  const refreshTree = useCallback(async () => {
    treeGenerationRef.current += 1
    treeDataRef.current = null
    treePromiseRef.current = null
    setTreeVersion(v => v + 1)
    await fetchTreeData()
  }, [fetchTreeData])

  const bumpDataVersion = useCallback(() => {
    setDataVersion(v => v + 1)
  }, [])

  const bumpContentReload = useCallback(() => {
    setContentReloadSignal(v => v + 1)
  }, [])

  const toggleTheme = useCallback(() => {
    setIsDark(prev => {
      const next = !prev
      return next
    })
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem('theme', isDark ? 'dark' : 'light')
    } catch {
      // Ignore storage failures.
    }
    window.api.ui.set('theme', isDark ? 'dark' : 'light').catch(() => {})
  }, [isDark])

  return (
    <AppContext.Provider value={{ selectedNode, treeVersion, dataVersion, contentReloadSignal, isDark, selectNode, refreshTree, bumpDataVersion, bumpContentReload, toggleTheme, ensureTreeData }}>
      {children}
    </AppContext.Provider>
  )
}

export function useAppContext(): AppContextType {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useAppContext must be used within AppProvider')
  return ctx
}
