import { memo, type PropsWithChildren } from 'react'
import { View, type ViewStyle } from 'react-native'
import TVText from './TVText'
import { tvColors, tvSize } from '@/theme/tv'

interface Props {
  progressPercent: number
  now: string
  total: string
  light?: boolean
  style?: ViewStyle | ViewStyle[]
  controlsStyle?: ViewStyle | ViewStyle[]
}

const TVNowPlayingDock = ({ progressPercent, now, total, light = false, style, controlsStyle, children }: PropsWithChildren<Props>) => (
  <View style={[styles.root, style]}>
    <View style={[styles.progressTrack, light ? styles.progressTrackLight : null]}>
      <View style={[styles.progressBar, light ? styles.progressBarLight : null, { width: `${Math.max(0, Math.min(progressPercent, 100))}%` }]} />
    </View>
    <View style={styles.timeRow}>
      <TVText variant="caption" color={light ? '#374151' : undefined}>{now}</TVText>
      <TVText variant="caption" color={light ? '#374151' : undefined}>{total}</TVText>
    </View>
    <View style={[styles.controls, controlsStyle]}>{children}</View>
  </View>
)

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
