/**
 * This route guard is used to manage the network settings draft when navigating to and from the interfaces route.
 * It initializes the draft when entering the interfaces route and prompts for confirmation when leaving if there are unsaved changes.
 */

import store from '@/store'
import { confirmDiscard } from '@/util/confirmDiscard'

const INTERFACES_ROUTE_RE = /^\/settings\/network\/interfaces(\/.*)?$/

export default async function interfacesRouteGuard(to, from, next) {
  const enteringInterfaces = INTERFACES_ROUTE_RE.test(to.path) && !INTERFACES_ROUTE_RE.test(from.path)
  const leavingInterfaces = INTERFACES_ROUTE_RE.test(from.path) && !INTERFACES_ROUTE_RE.test(to.path)

  // If entering the interfaces route, initialize the network settings draft.
  if (enteringInterfaces) {
    await store.dispatch('settings/initializeNetworkSettingDraft')
    return next()
  }

  // If leaving the interfaces route, check for unsaved changes and prompt for confirmation.
  if (leavingInterfaces) {
    if (!store.getters['settings/interfacesDirty']) {
      store.dispatch('settings/clearNetworkSettingDraft')
      return next()
    }
    const discard = await confirmDiscard()
    if (discard) {
      store.dispatch('settings/clearNetworkSettingDraft')
      next()
    }
    return
  }

  next()
}
