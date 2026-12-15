import { forwardRef, memo, useCallback, useMemo, useRef, useState, type ComponentProps, type ComponentRef } from 'react'
import { View, findNodeHandle, type TextStyle, type ViewStyle } from 'react-native'
import Focusable from './Focusable'
import TVText from './TVText'
import { tvFont, tvSize } from '@/theme/tv'
import { useTVTheme, type TVPalette } from '@/theme/tvTheme'
import { tvText } from '@/screens/TV/labels'

interface Props {
  onKeyPress: (key: string) => void
  onBackspace: () => void
  onClear: () => void
  onSubmit: () => void
  firstKeyRef?: React.MutableRefObject<ComponentRef<typeof Focusable> | null>
  onFirstKeyReady?: () => void
  nextFocusUp?: number
  topRowFocusUpTargets?: Array<number | undefined>
  nextFocusRight?: number
}

const alphaRows = [
  ['Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P'],
  ['A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L'],
  ['Z', 'X', 'C', 'V', 'B', 'N', 'M'],
]

const numericRows = [
  ['1', '2', '3', '4', '5', '6', '7', '8', '9', '0'],
  ['-', '_', '.', '/', '&', '+', '#', '(', ')'],
  ['!', '?', ':', ',', '~', '@', "'"],
]

const MODE_TOGGLE_NUMERIC = '123'
const MODE_TOGGLE_ALPHA = 'ABC'

const Key = forwardRef<ComponentRef<typeof Focusable>, Omit<ComponentProps<typeof Focusable>, 'children'> & { label: string, wide?: boolean, palette: TVPalette }>(({ label, wide, palette, onPress, ...props }, ref) => (
  <Focusable
    ref={ref}
    style={[styles.key, { backgroundColor: palette.pillBg, borderColor: palette.border }, wide ? styles.keyWide : null]}
    focusStyle={[styles.keyFocused, { backgroundColor: palette.focusBg, borderColor: palette.focusBorder }]}
    onPress={onPress}
    {...props}
  >
    {focused => (
      <TVText variant="body" color={focused ? palette.focusText : palette.text} style={styles.keyText}>{label}</TVText>
    )}
  </Focusable>
))

const TVSearchKeyboard = ({ onKeyPress, onBackspace, onClear, onSubmit, firstKeyRef, onFirstKeyReady, nextFocusUp, topRowFocusUpTargets, nextFocusRight }: Props) => {
  const palette = useTVTheme()
  const [numericMode, setNumericMode] = useState(false)
  const keyRows = useMemo(() => [
    ...(numericMode ? numericRows : alphaRows),
    [numericMode ? MODE_TOGGLE_ALPHA : MODE_TOGGLE_NUMERIC, tvText.space, tvText.backspace, tvText.clear, tvText.search],
  ], [numericMode])
  const keyRefs = useRef<Record<string, ComponentRef<typeof Focusable> | null>>({})
  const keyRefCallbacks = useRef<Record<string, (node: ComponentRef<typeof Focusable> | null) => void>>({})
  const firstKeyRefRef = useRef(firstKeyRef)
  firstKeyRefRef.current = firstKeyRef
  const onFirstKeyReadyRef = useRef(onFirstKeyReady)
  onFirstKeyReadyRef.current = onFirstKeyReady
  // 缓存每个键位的 ref 回调并对 onFirstKeyReady 去重，彻底避免每次 commit 先 null 后同节点的 ref 抖动
  const firstKeyNodeRef = useRef<ComponentRef<typeof Focusable> | null>(null)
  const getKeyId = (rowIndex: number, colIndex: number) => `${rowIndex}_${colIndex}`
  const getKeyHandle = (rowIndex: number, colIndex: number, clampColumn = false) => {
    const row = keyRows[rowIndex]
    if (!row) return null
    if (colIndex < 0) return null
    const targetColumn = clampColumn ? Math.min(colIndex, row.length - 1) : colIndex
    if (targetColumn >= row.length) return null
    const node = keyRefs.current[getKeyId(rowIndex, targetColumn)]
    return node ? findNodeHandle(node) : null
  }
  const bindKeyRef = useCallback((rowIndex: number, colIndex: number) => {
    const id = `${rowIndex}_${colIndex}`
    let cb = keyRefCallbacks.current[id]
    if (!cb) {
      cb = (node: ComponentRef<typeof Focusable> | null) => {
        keyRefs.current[id] = node
        if (rowIndex === 0 && colIndex === 0 && firstKeyRefRef.current) {
          firstKeyRefRef.current.current = node
          if (node && firstKeyNodeRef.current !== node) {
            firstKeyNodeRef.current = node
            onFirstKeyReadyRef.current?.()
          }
        }
      }
      keyRefCallbacks.current[id] = cb
    }
    return cb
  }, [])
  const getKeyPress = (label: string) => {
    switch (label) {
      case MODE_TOGGLE_NUMERIC:
      case MODE_TOGGLE_ALPHA:
        return () => { setNumericMode(prev => !prev) }
      case tvText.space: return () => { onKeyPress(' ') }
      case tvText.backspace: return onBackspace
      case tvText.clear: return onClear
      case tvText.search: return onSubmit
      default: return () => { onKeyPress(label) }
    }
  }
  const getTopRowFocusUp = (colIndex: number) => {
    if (!topRowFocusUpTargets?.length) return nextFocusUp
    return topRowFocusUpTargets[Math.min(colIndex, topRowFocusUpTargets.length - 1)] ?? nextFocusUp
  }

  return (
    <View style={styles.root}>
      {keyRows.map((row, rowIndex) => (
        <View key={rowIndex} style={styles.row}>
          {row.map((key, colIndex) => (
            <Key
              key={getKeyId(rowIndex, colIndex)}
              ref={bindKeyRef(rowIndex, colIndex) as any}
              label={key}
              wide={rowIndex === keyRows.length - 1}
              palette={palette}
              onPress={getKeyPress(key)}
              nextFocusLeft={getKeyHandle(rowIndex, colIndex - 1) ?? getKeyHandle(rowIndex, colIndex) ?? undefined}
              nextFocusRight={getKeyHandle(rowIndex, colIndex + 1) ?? nextFocusRight ?? getKeyHandle(rowIndex, colIndex) ?? undefined}
              nextFocusUp={getKeyHandle(rowIndex - 1, colIndex, true) ?? (rowIndex === 0 ? getTopRowFocusUp(colIndex) : nextFocusUp) ?? getKeyHandle(rowIndex, colIndex) ?? undefined}
              nextFocusDown={getKeyHandle(rowIndex + 1, colIndex, true) ?? getKeyHandle(rowIndex, colIndex) ?? undefined}
            />
          ))}
        </View>
      ))}
    </View>
  )
}

const styles: Record<string, ViewStyle | TextStyle> = {
  root: { gap: tvSize(5) },
  row: { flexDirection: 'row', gap: tvSize(4) },
  key: { width: tvSize(32), height: tvSize(30), borderRadius: tvSize(15), borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  keyWide: { width: tvSize(66) },
  keyFocused: { transform: [{ scale: 1.08 }] },
  keyText: { fontWeight: '900', fontSize: tvFont(14) },
}

export default memo(TVSearchKeyboard)
