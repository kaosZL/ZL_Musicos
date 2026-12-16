export default class Event {
  listeners: Map<string, Set<(...args: any[]) => any>>
  constructor() {
    this.listeners = new Map()
  }

  on(eventName: string, listener: (...args: any[]) => any) {
    let targetListeners = this.listeners.get(eventName)
    if (!targetListeners) this.listeners.set(eventName, targetListeners = new Set())
    targetListeners.add(listener)
  }

  off(eventName: string, listener: (...args: any[]) => any) {
    const targetListeners = this.listeners.get(eventName)
    if (!targetListeners) return
    targetListeners.delete(listener)
    if (targetListeners.size === 0) this.listeners.delete(eventName)
  }

  emit(eventName: string, ...args: any[]) {
    setImmediate(() => {
      const targetListeners = this.listeners.get(eventName)
      if (!targetListeners || targetListeners.size === 0) return
      // 快照遍历，防止回调期间调用 off() 造成迭代跳过或脏读
      for (const listener of Array.from(targetListeners)) {
        // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
        listener(...args)
      }
    })
  }

  offAll(eventName: string) {
    this.listeners.delete(eventName)
  }
}
