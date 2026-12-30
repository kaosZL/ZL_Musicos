import { memo, useCallback, useState, type PropsWithChildren } from 'react'
import { View, type LayoutChangeEvent, type ViewStyle } from 'react-native'
import TVText from './TVText'
import { tvColors, tvSize } from '@/theme/tv'

interface Props {
  progressPercent: number
  now: string
  total: string
  light?: boolean
  showProgress?: boolean
  style?: ViewStyle | ViewStyle[]
  controlsStyle?: ViewStyle | ViewStyle[]
}

const TVNowPlayingDock = ({ progressPercent, now, total, light = false, showProgress = true, style, controlsStyle, children }: PropsWithChildren<Props>) => {
  const [trackWidth, setTrackWidth] = useState(0)
  const ratio = Math.max(0, Math.min(progressPercent / 100, 1))
  const handleTrackLayout = useCallback((e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width
    if (w > 0) setTrackWidth(prev => (Math.abs(prev - w) > 0.5 ? w : prev))
  }, [])
  return (
    <View style={[styles.root, style]}>
      {showProgress ? (
        <>
          <View onLayout={handleTrackLayout} style={[styles.progressTrack, light ? styles.progressTrackLight : null]}>
            {trackWidth > 0 ? (
              <View
                style={[
                  styles.progressBar,
                  light ? styles.progressBarLight : null,
                  {
                    width: trackWidth,
                    transform: [{ translateX: -trackWidth * (1 - ratio) * 0.5 }, { scaleX: ratio }],
                  },
                ]}
              />
            ) : null}
          </View>
          <View style={styles.timeRow}>
            <TVText variant="caption" color={light ? '#374151' : undefined}>{now}</TVText>
            <TVText variant="caption" color={light ? '#374151' : undefined}>{total}</TVText>
          </View>
        </>
      ) : null}
      <View style={[styles.controls, controlsStyle]}>{children}</View>
    </View>
  )
}

const styles: Record<string, ViewStyle> = {
  root: {
    position: 'relative',
    paddingTop: 0,
  },
  progressTrack: {
    height: tvSize(4),
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.18)',
    overflow: 'hidden',
  },
  progressTrackLight: {
    backgroundColor: 'rgba(15,23,42,0.12)',
  },
  progressBar: {
    height: '100%',
    borderRadius: 999,
    backgroundColor: tvColors.text,
  },
  progressBarLight: {
    backgroundColor: '#007AFF',
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: tvSize(6),
    opacity: 0.70,
  },
  controls: {
    position: 'absolute',
    marginTop: tvSize(8),
    flexDirection: 'column',
    alignItems: 'flex-end',
    justifyContent: 'center',
    gap: 0,
  },
}

export default memo(TVNowPlayingDock)
