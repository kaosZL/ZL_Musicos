import fs from 'node:fs'
import path from 'node:path'

// 修复 react-native-track-player MusicService.onCreate / onStartForeground 首次
// startForeground(1, new NotificationCompat.Builder(this, channel).build()) 缺少 smallIcon
// 导致 Android 9+ 车机/TV 报 "Attempted to start a foreground service with a broken notification (no icon)"（Issue #42）
const target = path.resolve(
  process.cwd(),
  'node_modules/react-native-track-player/android/src/main/java/com/guichaguri/trackplayer/service/MusicService.java',
)

if (!fs.existsSync(target)) {
  process.exit(0)
}

const raw = fs.readFileSync(target, 'utf8')
const needle = 'new NotificationCompat.Builder(this, channel).build()'
const replacement = 'new NotificationCompat.Builder(this, channel).setSmallIcon(com.guichaguri.trackplayer.R.drawable.play).build()'

if (raw.includes(replacement)) {
  process.exit(0)
}

if (!raw.includes(needle)) {
  console.warn('[patch-track-player] target pattern not found, skipping')
  process.exit(0)
}

const patched = raw.replaceAll(needle, replacement)
fs.writeFileSync(target, patched, 'utf8')
console.log('[patch-track-player] patched MusicService.java foreground notification smallIcon')
