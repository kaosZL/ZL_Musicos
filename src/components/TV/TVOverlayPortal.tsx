import {
  createContext,
  memo,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
  type ReactNode,
} from 'react'

interface OverlayStore {
  mount: (id: number, node: ReactNode) => void
  unmount: (id: number) => void
  subscribe: (listener: () => void) => () => void
  getEntries: () => Array<[number, ReactNode]>
}

const TVOverlayContext = createContext<OverlayStore | null>(null)
let nextPortalId = 1

export const useTVOverlayStore = (): OverlayStore => {
  const mapRef = useRef<Map<number, ReactNode>>(new Map())
  const listenersRef = useRef<Set<() => void>>(new Set())
  return useMemo<OverlayStore>(() => ({
    mount(id, node) {
      mapRef.current.set(id, node)
      for (const fn of Array.from(listenersRef.current)) fn()
    },
    unmount(id) {
      if (!mapRef.current.delete(id)) return
      for (const fn of Array.from(listenersRef.current)) fn()
    },
    subscribe(listener) {
      listenersRef.current.add(listener)
      return () => {
        listenersRef.current.delete(listener)
      }
    },
    getEntries() {
      return Array.from(mapRef.current.entries())
    },
  }), [])
}

export const TVOverlayProvider = TVOverlayContext.Provider

/** 挂在 TVAppleScaffold 根节点的全屏弹层宿主：只重渲染本层，绝不惊动页面子树 */
export const TVScaffoldOverlayLayer = memo(({ store }: { store: OverlayStore }) => {
  const [, setVersion] = useState(0)
  useEffect(() => store.subscribe(() => { setVersion(v => v + 1) }), [store])
  const entries = store.getEntries()
  if (entries.length === 0) return null
  return (
    <>
      {entries.map(([id, node]) => (
        <FragmentWrapper key={id}>{node}</FragmentWrapper>
      ))}
    </>
  )
})

const FragmentWrapper = ({ children }: PropsWithChildren) => <>{children}</>

/**
 * 将局部弹层（音源管理、扫码浮层、二级页 localDialog 等）提升到 TVAppleScaffold 根节点渲染：
 * 彻底避免嵌套在 Home.tabStage 或带 padding 的 content 内导致遮罩只盖下半屏、在白色主题下
 * 顶部导航栏下方与四周出现明显分割线。
 * 若外层没有 TVOverlayProvider（如 TVDialogHost 自身已在根节点），则原地直接渲染。
 */
export const TVOverlayPortal = ({ active = true, children }: PropsWithChildren<{ active?: boolean }>) => {
  const store = useContext(TVOverlayContext)
  const idRef = useRef<number>(0)
  if (idRef.current === 0) idRef.current = nextPortalId++

  useLayoutEffect(() => {
    if (!store) return
    const id = idRef.current
    if (active) {
      store.mount(id, children)
    } else {
      store.unmount(id)
    }
  }, [active, children, store])

  useLayoutEffect(() => {
    if (!store) return
    const id = idRef.current
    return () => {
      store.unmount(id)
    }
  }, [store])

  if (!store) {
    return active ? <>{children}</> : null
  }
  return null
}
