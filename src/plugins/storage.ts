import AsyncStorage from '@react-native-async-storage/async-storage'
import { log } from '@/utils/log'

const partKeyPrefix = '@___PART___'
const partKeyArrPrefix = '@___PART_A___'
const partKeyPrefixRxp = /^@___PART___/
const partKeyArrPrefixRxp = /^@___PART_A___/
const keySplit = ','
const limit = 500000

const buildData = (key: string, value: any, datas: Array<[string, string]>) => {
  let valueStr = JSON.stringify(value)
  if (valueStr.length <= limit) {
    datas.push([key, valueStr])
    return
  }

  const partKeys = []
  for (let i = 0, len = Math.floor(valueStr.length / limit); i <= len; i++) {
    let partKey = `${partKeyArrPrefix}${key}${i}`
    partKeys.push(partKey)
    datas.push([partKey, valueStr.substring(i * limit, (i + 1) * limit)])
  }
  datas.push([key, partKeyArrPrefix + JSON.stringify(partKeys)])
}

// 1.4.0 之前的数据分片存储方式，存在key的内容与分隔符冲突的问题
// 1.4.0 开始改用数组存储，不再使用分隔符的方式
const handleGetDataOld = async<T>(partKeys: string): Promise<T> => {
  const keys = partKeys.replace(partKeyPrefixRxp, '').split(keySplit)

  return AsyncStorage.multiGet(keys).then(datas => {
    return JSON.parse(datas.map(data => data[1]).join(''))
  })
}

const handleGetData = async<T>(partKeys: string): Promise<T> => {
  if (partKeys.startsWith(partKeyPrefix)) return handleGetDataOld<T>(partKeys)

  const keys = JSON.parse(partKeys.replace(partKeyArrPrefixRxp, '')) as string[]
  return AsyncStorage.multiGet(keys).then(datas => {
    return JSON.parse(datas.map(data => data[1]).join(''))
  })
}

// 同 key 写串行化：saveData 是 remove→multiSet 两段异步，无串行化时两个并发保存
// 交错（A.remove→B.remove→B.set→A.set）会让旧快照最后落盘——userList 这类
// 「每次列表操作都全量重写」的 key 上就是数据丢失（内存正常、重启后丢歌单）
const saveQueues = new Map<string, Promise<unknown>>()

// 启动批量预读缓存（单次 multiGet 预热，getData 命中一次后自动消费，写入/删除同步失效）
const preloadCache = new Map<string, string | null>()
// 已确认当前磁盘非分片单行存储的 key 集合：单行更新可直接走 AsyncStorage.setItem（1 次 SQLite 事务取代 3 次）
const knownSingleRowKeys = new Set<string>()

const isPartitionedRawValue = (value: string | null): boolean => (
  Boolean(value && (partKeyPrefixRxp.test(value) || partKeyArrPrefixRxp.test(value)))
)

const parseStoredRawValue = <T>(key: string, value: string | null): T | null => {
  if (value == null) return null
  try {
    return JSON.parse(value) as T
  } catch (e: any) {
    log.error('storage error[parseStoredRawValue]:', key, e.message)
    return null
  }
}

/** 启动期单次批量预读常用 key（仅 1 次 Room SQLite multiGet 往返），并返回已解析的非分片键值 */
export const preloadDataMultiple = async(keys: readonly string[]): Promise<Record<string, unknown>> => {
  const result: Record<string, unknown> = {}
  if (!keys.length) return result
  try {
    const datas = await AsyncStorage.multiGet(keys)
    for (const [key, value] of datas) {
      preloadCache.set(key, value)
      if (!isPartitionedRawValue(value)) {
        knownSingleRowKeys.add(key)
        result[key] = parseStoredRawValue(key, value)
      } else {
        knownSingleRowKeys.delete(key)
      }
    }
  } catch (e: any) {
    log.error('storage error[preloadDataMultiple]:', e.message)
  }
  return result
}

export const saveData = async(key: string, value: any) => {
  const datas: Array<[string, string]> = []
  buildData(key, value, datas)
  preloadCache.delete(key)

  const task = (saveQueues.get(key) ?? Promise.resolve()).then(async() => {
    if (datas.length === 1 && knownSingleRowKeys.has(key)) {
      await AsyncStorage.setItem(key, datas[0][1])
      return
    }
    await removeData(key)
    await AsyncStorage.multiSet(datas)
    if (datas.length === 1) knownSingleRowKeys.add(key)
    else knownSingleRowKeys.delete(key)
  })
  // 失败也要放行后续保存（吞掉的是链上的错误，真正的错误仍由下方 await 抛给调用方）
  saveQueues.set(key, task.catch(() => {}))
  try {
    await task
  } catch (e: any) {
    // saving error
    log.error('storage error[saveData]:', key, e.message)
    throw e
  }
}

export const getData = async<T = unknown>(key: string): Promise<T | null> => {
  let value: string | null
  if (preloadCache.has(key)) {
    value = preloadCache.get(key) ?? null
    preloadCache.delete(key)
  } else {
    try {
      value = await AsyncStorage.getItem(key)
    } catch (e: any) {
      // error reading value
      log.error('storage error[getData]:', key, e.message)
      throw e
    }
  }
  if (value && (partKeyPrefixRxp.test(value) || partKeyArrPrefixRxp.test(value))) {
    knownSingleRowKeys.delete(key)
    // 分片路径的 JSON.parse（拼回的大 JSON / partKey 列表）同样要兜底：
    // userList 这类大 key 恰恰走分片，损坏时穿透调用方和「按无数据兜底」就自相矛盾了
    try {
      return await handleGetData<T>(value)
    } catch (e: any) {
      log.error('storage error[getData:parts]:', key, e.message)
      return null
    }
  } else {
    knownSingleRowKeys.add(key)
    if (value == null) return value
  }
  try {
    return JSON.parse(value) as T
  } catch (e: any) {
    // 单条值损坏（截断/污染）不该炸穿调用方：记日志按「无数据」处理，调用方均有 ?? 兜底
    log.error('storage error[getData:parse]:', key, e.message)
    return null
  }
}

export const removeData = async(key: string) => {
  preloadCache.delete(key)
  let value: string | null
  try {
    value = await AsyncStorage.getItem(key)
  } catch (e: any) {
    // error reading value
    log.error('storage error[removeData]:', key, e.message)
    throw e
  }
  if (value) {
    if (partKeyPrefixRxp.test(value)) {
      let partKeys = value.replace(partKeyPrefixRxp, '').split(keySplit)
      partKeys.push(key)
      try {
        await AsyncStorage.multiRemove(partKeys)
        knownSingleRowKeys.add(key)
      } catch (e: any) {
        // remove error
        log.error('storage error[removeData]:', key, e.message)
        throw e
      }
      return
    } else if (partKeyArrPrefixRxp.test(value)) {
      let partKeys = JSON.parse(value.replace(partKeyArrPrefixRxp, '')) as string[]
      partKeys.push(key)
      try {
        await AsyncStorage.multiRemove(partKeys)
        knownSingleRowKeys.add(key)
      } catch (e: any) {
        // remove error
        log.error('storage error[removeData]:', key, e.message)
        throw e
      }
      return
    }
  }

  try {
    await AsyncStorage.removeItem(key)
    knownSingleRowKeys.add(key)
  } catch (e: any) {
    // remove error
    log.error('storage error[removeData]:', key, e.message)
    throw e
  }
}

export const getAllKeys = async() => {
  let keys
  try {
    keys = await AsyncStorage.getAllKeys()
  } catch (e: any) {
    // read key error
    log.error('storage error[getAllKeys]:', e.message)
    throw e
  }

  return keys
}


export const getDataMultiple = async<T extends readonly string[]>(keys: T) => {
  type RawData = { [K in keyof T]: [T[K], string | null] }
  let datas: RawData
  try {
    datas = await AsyncStorage.multiGet(keys) as RawData
  } catch (e: any) {
    // read error
    log.error('storage error[getDataMultiple]:', e.message)
    throw e
  }
  const promises: Array<Promise<ReadonlyArray<[unknown | null]>>> = []
  for (const [, value] of datas) {
    if (value && (partKeyPrefixRxp.test(value) || partKeyArrPrefixRxp.test(value))) {
      promises.push(handleGetData(value))
    } else {
      // eslint-disable-next-line @typescript-eslint/no-unsafe-argument
      promises.push(Promise.resolve(value ? JSON.parse(value) : value))
    }
  }
  return Promise.all(promises).then(values => {
    return datas.map(([key], index) => ([key, values[index]])) as { [K in keyof T]: [T[K], unknown] }
  })
}

export const saveDataMultiple = async(datas: Array<[string, any]>) => {
  const allData: Array<[string, string]> = []
  for (const [key, value] of datas) {
    buildData(key, value, allData)
  }
  // 与 saveData 同一套按 key 串行化：先等这些 key 上所有在途写完成，
  // 本批写完前，这些 key 的后续写也排队（防止与并发 saveData 在同 key 上交错丢写）
  const keys = datas.map(k => k[0])
  for (const key of keys) {
    preloadCache.delete(key)
    knownSingleRowKeys.delete(key)
  }
  const task = Promise.all(keys.map(async key => saveQueues.get(key) ?? Promise.resolve())).then(async() => {
    await removeDataMultiple(keys)
    await AsyncStorage.multiSet(allData)
  })
  for (const key of keys) saveQueues.set(key, task.catch(() => {}))
  try {
    await task
  } catch (e: any) {
    // save error
    log.error('storage error[saveDataMultiple]:', e.message)
    throw e
  }
}


export const removeDataMultiple = async(keys: string[]) => {
  if (!keys.length) return
  for (const key of keys) preloadCache.delete(key)
  const datas = await AsyncStorage.multiGet(keys)
  let allKeys = []
  for (const [key, value] of datas) {
    allKeys.push(key)
    if (value) {
      if (partKeyPrefixRxp.test(value)) {
        allKeys.push(...value.replace(partKeyPrefixRxp, '').split(keySplit))
      } else if (partKeyArrPrefixRxp.test(value)) {
        allKeys.push(...JSON.parse(value.replace(partKeyArrPrefixRxp, '')) as string[])
      }
    }
  }
  try {
    await AsyncStorage.multiRemove(allKeys)
    for (const key of keys) knownSingleRowKeys.add(key)
  } catch (e: any) {
    // remove error
    log.error('storage error[removeDataMultiple]:', e.message)
    throw e
  }
}

export const clearAll = async() => {
  preloadCache.clear()
  knownSingleRowKeys.clear()
  try {
    await AsyncStorage.clear()
  } catch (e: any) {
    // clear error
    log.error('storage error[clearAll]:', e.message)
    throw e
  }
}

export { useAsyncStorage } from '@react-native-async-storage/async-storage'
