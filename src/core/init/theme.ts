
import { getAppearance, getIsSupportedAutoTheme, onAppearanceChange } from '@/utils/tools'
import { setShouldUseDarkColors, applyTheme } from '@/core/theme'
import type { getTheme as GetThemeFn } from '@/theme/themes/index'
import settingState from '@/store/setting/state'
import StatusBar from '@/components/common/StatusBar'
import { getCachedIsTV } from '@/utils/tvMode'


export default async(setting: LX.AppSetting) => {
  const isTVMode = getCachedIsTV()
  if (getIsSupportedAutoTheme()) {
    setShouldUseDarkColors(getAppearance() == 'dark')

    onAppearanceChange(color => {
      setShouldUseDarkColors((color ?? 'light') == 'dark')
      if (!isTVMode && settingState.setting['common.isAutoTheme']) {
        // eslint-disable-next-line @typescript-eslint/no-var-requires
        const { getTheme } = require('@/theme/themes/index') as { getTheme: typeof GetThemeFn }
        void getTheme().then(applyTheme)
      }
    })
  }

  // TV 端使用轻量 tvTheme，跳过 238KB 手机主题表与 3MB 手机壁纸的冷启动加载及 @theme 读库
  if (isTVMode) return

  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { getTheme } = require('@/theme/themes/index') as { getTheme: typeof GetThemeFn }
  applyTheme(await getTheme())

  global.state_event.on('themeUpdated', (theme) => {
    StatusBar.setBarStyle(theme.isDark ? 'light-content' : 'dark-content')
  })
}
