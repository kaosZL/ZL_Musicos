// @flow

import { Navigation } from 'react-native-navigation'

import {
  Home,
  PlayDetail,
  SonglistDetail,
  Comment,
  TVHome,
  TVPlayer,
  TVSearch,
  TVQueue,
  TVHistory,
  TVSettings,
  TVDetail,
  TVMyList,
  TVRename,
  TVPreferences,
  TVSinger,
} from '@/screens'
import { Provider } from '@/store/Provider'
import TVRemoteFocusController from '@/components/TV/TVRemoteFocusController'
import TVKeepScreenOn from '@/components/TV/TVKeepScreenOn'
import { TVFocusScopeContext } from '@/components/TV/tvFocusManager'

import {
  HOME_SCREEN,
  PLAY_DETAIL_SCREEN,
  SONGLIST_DETAIL_SCREEN,
  COMMENT_SCREEN,
  VERSION_MODAL,
  PACT_MODAL,
  SYNC_MODE_MODAL,
  TV_HOME_SCREEN,
  TV_PLAYER_SCREEN,
  TV_SEARCH_SCREEN,
  TV_QUEUE_SCREEN,
  TV_HISTORY_SCREEN,
  TV_SETTINGS_SCREEN,
  TV_DETAIL_SCREEN,
  TV_MYLIST_SCREEN,
  TV_RENAME_SCREEN,
  TV_PREFERENCES_SCREEN,
  TV_SINGER_SCREEN,
} from './screenNames'
import VersionModal from './components/VersionModal'
import PactModal from './components/PactModal'
import SyncModeModal from './components/SyncModeModal'

function WrappedComponent(Component: any) {
  return function inject(props: Record<string, any>) {
    const componentId = String(props.componentId ?? 'tv-root')
    const EnhancedComponent = () => (
      <Provider>
        <TVFocusScopeContext.Provider value={componentId}>
          <TVRemoteFocusController componentId={componentId} />
          <TVKeepScreenOn />
          <Component
            {...props}
          />
        </TVFocusScopeContext.Provider>
      </Provider>
    )

    return <EnhancedComponent />
  }
}

export default () => {
  Navigation.registerComponent(HOME_SCREEN, () => WrappedComponent(Home))
  Navigation.registerComponent(PLAY_DETAIL_SCREEN, () => WrappedComponent(PlayDetail))
  Navigation.registerComponent(SONGLIST_DETAIL_SCREEN, () => WrappedComponent(SonglistDetail))
  Navigation.registerComponent(COMMENT_SCREEN, () => WrappedComponent(Comment))
  Navigation.registerComponent(VERSION_MODAL, () => WrappedComponent(VersionModal))
  Navigation.registerComponent(PACT_MODAL, () => WrappedComponent(PactModal))
  Navigation.registerComponent(SYNC_MODE_MODAL, () => WrappedComponent(SyncModeModal))
  Navigation.registerComponent(TV_HOME_SCREEN, () => WrappedComponent(TVHome))
  Navigation.registerComponent(TV_PLAYER_SCREEN, () => WrappedComponent(TVPlayer))
  Navigation.registerComponent(TV_SEARCH_SCREEN, () => WrappedComponent(TVSearch))
  Navigation.registerComponent(TV_QUEUE_SCREEN, () => WrappedComponent(TVQueue))
  Navigation.registerComponent(TV_HISTORY_SCREEN, () => WrappedComponent(TVHistory))
  Navigation.registerComponent(TV_SETTINGS_SCREEN, () => WrappedComponent(TVSettings))
  Navigation.registerComponent(TV_DETAIL_SCREEN, () => WrappedComponent(TVDetail))
  Navigation.registerComponent(TV_MYLIST_SCREEN, () => WrappedComponent(TVMyList))
  Navigation.registerComponent(TV_RENAME_SCREEN, () => WrappedComponent(TVRename))
  Navigation.registerComponent(TV_PREFERENCES_SCREEN, () => WrappedComponent(TVPreferences))
  Navigation.registerComponent(TV_SINGER_SCREEN, () => WrappedComponent(TVSinger))

  console.info('All screens have been registered...')
}
