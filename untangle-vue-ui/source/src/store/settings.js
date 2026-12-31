import { set } from 'vue'
import { cloneDeep, isEqual } from 'lodash'
import Util from '@/util/setupUtil'
import util from '@/util/util'

const getDefaultState = () => ({
  editCallback: null,
  networkSetting: null,
  networkSettingDraft: null,
  systemSetting: null,
  deviceTemperatureInfo: null,
  enabledWanInterfaces: [],
  uriSettings: null,
  systemTimeZones: [],
  shieldSettings: null,
  languageSettings: null,
  accessRuleSshEnabled: false,
  adminSetting: null,
  systemLogs: {}, // system logs stored by logName
})

const getters = {
  languageSettings: state => state.languageSettings,
  networkSetting: state => state.networkSetting || [],
  networkSettingDraft: state => state.networkSettingDraft,
  interfacesDirty: state => {
    if (!state.networkSetting || !state.networkSettingDraft) return false
    return !isEqual(state.networkSetting.interfaces || [], state.networkSettingDraft.interfaces || [])
  },
  interfaces: state => state?.networkSetting?.interfaces || [],
  interface: state => device => {
    return state.networkSetting?.interfaces?.find(intf => intf.device === device)
  },
  systemSetting: state => state.systemSetting || {},
  deviceTemperatureInfo: state => state.deviceTemperatureInfo || '',
  systemTimeZones: state => state.systemTimeZones || [],
  enabledWanInterfaces: state => state.enabledWanInterfaces || [],
  staticRoutes: state => state?.networkSetting?.staticRoutes || [],
  dnsSettings: state => state?.networkSetting?.dnsSettings || {},
  uriSettings: state => state?.uriSettings || {},
  /**
   * Check expert mode is enabled via RPC.
   * Avoids using Rpc.directData method by getting the value directly from window.rpc.
   */
  isExpertMode: () => window?.rpc?.isExpertMode || false,
  dynamicRoutingSettings: state => state?.networkSetting?.dynamicRoutingSettings || {},
  shieldSettings: state => state?.shieldSettings || {},
  accessRuleSshEnabled: state => state.accessRuleSshEnabled,
  adminSetting: state => state.adminSetting || {},
  /**
   * Get logs for a given log.
   * Usage: getters.getLogs('uvm')
   */
  getLogsByName: state => logName => state.systemLogs[logName] || null,
}

const mutations = {
  setEditCallback(state, cb) {
    state.editCallback = cb
  },
  SET_INTERFACES: (state, value) => set(state.networkSetting, 'interfaces', value),
  SET_NETWORK_SETTINGS: (state, value) => set(state, 'networkSetting', value),
  SET_NETWORK_SETTING_DRAFT: (state, value) => set(state, 'networkSettingDraft', value),
  SET_SYSTEM_SETTINGS: (state, value) => set(state, 'systemSetting', value),
  SET_DEVICE_TEMP_INFO: (state, value) => set(state, 'deviceTemperatureInfo', value),
  SET_SYSTEM_TIMEZONES: (state, value) => set(state, 'systemTimeZones', value),
  SET_ENABLED_WAN_INTERFACES: (state, value) => set(state, 'enabledWanInterfaces', value),
  SET_URI_SETTINGS: (state, value) => set(state, 'uriSettings', value),
  SET_SHIELD_SETTINGS: (state, value) => set(state, 'shieldSettings', value),
  SET_LANGUAGE_SETTINGS: (state, value) => set(state, 'languageSettings', value),
  SET_ACCESS_RULE_SSH_ENABLED: (state, value) => set(state, 'accessRuleSshEnabled', value),
  SET_ADMIN_SETTINGS: (state, value) => set(state, 'adminSetting', value),
  /**
   * Dynamically set logs for an app
   * Usage: commit('SET_LOGS', { logName: 'uvm', value: data })
   */
  SET_LOGS(state, { logName, value }) {
    if (!state.systemLogs) {
      set(state, 'systemLogs', {})
    }
    set(state.systemLogs, logName, value)
  },
}

const actions = {
  async getLanguageSettings({ commit }) {
    if (!window.rpc || !window.rpc.languageManager) {
      return
    }
    try {
      const data = await window.rpc.languageManager.getLanguageSettings()
      commit('SET_LANGUAGE_SETTINGS', data)
    } catch (err) {
      Util.handleException(err)
    }
  },

  async getInterfaces({ commit }) {
    try {
      const data = await window.rpc.networkManager.getNetworkSettingsV2().interfaces
      commit('SET_INTERFACES', await data)
    } catch (err) {
      Util.handleException(err)
    }
  },

  async getNetworkSettings({ state, commit, dispatch }, refetch) {
    try {
      if (state.networkSetting && !refetch) {
        return
      }
      const data = await window.rpc.networkManager.getNetworkSettingsV2()
      commit('SET_NETWORK_SETTINGS', data)
      dispatch('setAccessRuleSshEnabled')
    } catch (err) {
      Util.handleException(err)
    }
  },

  async initializeNetworkSettingDraft({ state, commit, dispatch }) {
    if (state.networkSettingDraft !== null) return
    await dispatch('getNetworkSettings')
    if (state.networkSetting) {
      commit('SET_NETWORK_SETTING_DRAFT', { interfaces: cloneDeep(state.networkSetting.interfaces) })
    }
  },

  clearNetworkSettingDraft({ commit }) {
    commit('SET_NETWORK_SETTING_DRAFT', null)
  },

  /**
   * Stages an interface for addition or update in the network settings draft.
   * If the interface already exists, it updates it; otherwise, it adds a new interface.
   * For VLAN interfaces, it derives the device name based on the parent interface and VLAN ID.
   *
   * @param {object} context - Vuex action context containing state and commit methods.
   * @param {object} intf - The interface object to be staged for addition or update.
   */
  stageInterfaceUpsert({ state, commit }, intf) {
    const draft = state.networkSettingDraft
    if (!draft) return

    const interfaces = [...(draft.interfaces || [])]
    const idx = interfaces.findIndex(i => i.interfaceId === intf.interfaceId)

    if (idx >= 0) {
      interfaces[idx] = intf
    } else {
      // -1 is the form default; floor of -1 ensures first allocation is -2, never colliding
      const minId = Math.min(-1, ...interfaces.map(i => i.interfaceId))
      interfaces.push({ ...intf, interfaceId: minId - 1 })
    }

    // Derive device for new staged VLANs only (backend still owns device for persisted VLANs until Save)
    const staged = interfaces[idx >= 0 ? idx : interfaces.length - 1]
    if (staged.interfaceId < 0) {
      const parent = interfaces.find(p => p.interfaceId === staged.boundInterfaceId)
      if (!parent?.systemDev || !staged.vlanid) {
        throw new Error('vlan_device_derivation_failed')
      }
      staged.device = `${parent.systemDev}.${staged.vlanid}`
      // A stale persisted VLAN (VLAN ID changed but not yet saved) may hold the same device in the draft
      if (interfaces.some(i => i.interfaceId !== staged.interfaceId && i.device === staged.device)) {
        throw Object.assign(new Error('vlan_device_conflict'), {
          device: staged.device,
          vlanid: staged.vlanid,
          parentName: parent.name,
        })
      }
    }

    commit('SET_NETWORK_SETTING_DRAFT', { ...draft, interfaces })
  },

  /**
   * Stages an interface for deletion in the network settings draft.
   * It removes the specified interface from the draft's interfaces array.
   *
   * @param {object} context - Vuex action context containing state and commit methods.
   * @param {object} intf - The interface object to be staged for deletion.
   */
  stageInterfaceDelete({ state, commit }, intf) {
    const draft = state.networkSettingDraft
    if (!draft) return
    const interfaces = (draft.interfaces || []).filter(i => i.interfaceId !== intf.interfaceId)
    commit('SET_NETWORK_SETTING_DRAFT', { ...draft, interfaces })
  },

  /**
   * Stages the remap dialog result in the network settings draft.
   *
   * @param {object} context - Vuex action context containing state and commit methods.
   * @param {Array} remapResult - Updated physical interface array emitted by the remap dialog event.
   */
  stageInterfaceRemap({ state, commit }, remapResult) {
    const draft = state.networkSettingDraft
    if (!draft) return
    commit('SET_NETWORK_SETTING_DRAFT', { ...draft, interfaces: remapResult })
  },

  /**
   * Saves the current network settings draft to the backend.
   * It creates a payload containing the current network settings and the staged interfaces,
   * then dispatches the 'setNetworkSettingV2' action to persist the changes.
   *
   * @param {object} context - Vuex action context containing state and dispatch methods.
   * @returns {Promise<object>} A promise that resolves with the result of the save operation.
   */
  async saveInterfacesDraft({ state, dispatch }) {
    const draft = state.networkSettingDraft
    if (!draft) return { success: false, message: 'No draft' }
    const payload = cloneDeep(state.networkSetting)
    payload.interfaces = cloneDeep(draft.interfaces || [])
    return await dispatch('setNetworkSettingV2', payload)
  },

  /* get system settings configuration */
  getSystemSettings({ state, commit }, refetch) {
    try {
      if (state.systemSetting && !refetch) {
        return
      }
      const data = window.rpc.systemManager.getSystemSettingsV2()
      commit('SET_SYSTEM_SETTINGS', data)
      return { success: true, message: null, data } //  success
    } catch (err) {
      Util.handleException(err)
    }
  },

  /* get device temperature information configuration */
  async getDeviceTemperatureInfo({ commit }) {
    try {
      const data = await window.rpc.systemManager.getDeviceTemperatureInfo()
      commit('SET_DEVICE_TEMP_INFO', data)
      return { success: true, message: null, data } //  success
    } catch (err) {
      Util.handleException(err)
    }
  },

  /*
   * Retrieve system timezones and transform them into the list item format
   * required by Vuntangle components.
   */
  getSystemTimeZones({ commit }) {
    try {
      const timeZones = []
      const systemTimeZones = window.rpc.systemManager.getTimeZones()
      const jsonStr = systemTimeZones.replace(/'/g, '"')
      const timezonesArray = JSON.parse(jsonStr)

      if (timezonesArray && Array.isArray(timezonesArray)) {
        for (let i = 0; i < timezonesArray.length; i++) {
          const [zone, offset] = timezonesArray[i]

          const tzObject = {
            text: `(${offset}) ${zone}`,
            value: zone,
          }
          timeZones.push(tzObject)
        }
      }
      commit('SET_SYSTEM_TIMEZONES', timeZones)
      return { success: true, message: null, timeZones }
    } catch (err) {
      Util.handleException(err)
    }
  },

  /*
   * get list of all enabled interfaces
   * it is used in the hostname for listing interface list
   */
  async getEnabledInterfaces({ commit }) {
    try {
      const enabledWanname = ['Default']
      const interfaces = await window.rpc.networkManager.getEnabledInterfaces()
      interfaces.list.forEach(intf => {
        if (intf.isWan) {
          enabledWanname.push(intf.name)
        }
      })
      commit('SET_ENABLED_WAN_INTERFACES', enabledWanname)
      return { success: true, message: null, enabledWanname } //  success
    } catch (err) {
      Util.handleException(err)
    }
  },

  /* get Admin settings configuration */
  async getAdminSettings({ state, commit }, refetch) {
    try {
      if (state.adminSetting && !refetch) {
        return
      }
      const data = await window.rpc.adminManager.getSettingsV2()
      commit('SET_ADMIN_SETTINGS', data)
      return { success: true, message: null, data } //  success
    } catch (err) {
      Util.handleException(err)
    }
  },

  /* setSystemSettings will update system regarding configurations */
  setSystemSettings({ dispatch }, systemSettings) {
    try {
      const data = new Promise(resolve => {
        window.rpc.systemManager.setSystemSettingsV2(async (ex, result) => {
          if (ex) {
            Util.handleException(ex)
            return resolve({ success: false, message: ex?.toString()?.slice(0, 100) || 'Unknown error' })
          }

          if (result?.code && result?.message) {
            Util.handleException(result.message)
            return resolve({ success: false, message: result.message.slice(0, 100) })
          }
          // fetch updated settings after successful save
          await dispatch('getSystemSettings', true)
          return resolve({ success: true })
        }, systemSettings)
      })
      return data
    } catch (err) {
      Util.handleException(err)
      return { success: false, message: err?.toString()?.slice(0, 100) || 'Unknown error' }
    }
  },
  /**
   * Persists the updated list of network interfaces to the backend using RPC.
   * This action sends a payload to the backend containing all network interfaces
   * and a required Java class identifier. It handles errors from both RPC exceptions
   * and response objects with error codes. On success, it commits the updated interfaces
   * to the Vuex state.
   */
  setNetworkSettingV2({ dispatch }, payload) {
    try {
      payload.javaClass = 'com.untangle.uvm.network.generic.NetworkSettingsGeneric'
      const data = new Promise(resolve => {
        window.rpc.networkManager.setNetworkSettingsV2((_result, ex) => {
          if (ex) {
            Util.handleException(ex)
            return resolve({ success: false, message: ex?.message?.slice(0, 100) })
          }
          dispatch('getNetworkSettings', true)
          return resolve({ success: true })
        }, payload)
      })
      return data
    } catch (err) {
      Util.handleException(err)
      return { success: false, message: err?.toString()?.slice(0, 100) || 'Unknown error' }
    }
  },

  /**
   * Dispatches admin settings to the backend via RPC.
   * This action sends the provided admin settings to the 'adminManager' service.
   * returning a success or failure status along with an error message if applicable.
   * Upon successful saving, it triggers a refetch of the admin settings to ensure
   * @param {object} { dispatch } - Vuex action context for dispatching other actions.
   * @param {object} adminettings - The administration settings object to be saved.
   * @returns {Promise<object>} A promise that resolves with an object indicating
   */
  setAdminSettings({ dispatch }, adminettings) {
    try {
      const data = new Promise(resolve => {
        window.rpc.adminManager.setSettingsV2(async (ex, result) => {
          if (ex) {
            Util.handleException(ex)
            return resolve({ success: false, message: ex?.toString()?.slice(0, 100) || 'Unknown error' })
          }

          if (result?.code && result?.message) {
            Util.handleException(result.message)
            return resolve({ success: false, message: result.message.slice(0, 100) })
          }
          // fetch updated settings after successful save
          await dispatch('getAdminSettings', true)
          return resolve({ success: true })
        }, adminettings)
      })
      return data
    } catch (err) {
      Util.handleException(err)
      return { success: false, message: err?.toString()?.slice(0, 100) || 'Unknown error' }
    }
  },

  /**
   * Synchronize the system time using the NTP (Network Time Protocol) service
   */
  async doForceTimeSync() {
    try {
      return await new Promise(resolve => {
        window.rpc.UvmContext.forceTimeSync((ex, result) => {
          if (ex) {
            Util.handleException(ex)
            return resolve({ success: false, message: ex?.toString()?.slice(0, 100) || 'Unknown error' })
          }
          if (result?.code && result?.message) {
            Util.handleException(result.message)
            return resolve({
              success: false,
              message: result.message.slice(0, 100),
            })
          }
          return resolve({ success: true })
        })
      })
    } catch (err) {
      Util.handleException(err)
      return { success: false, message: err?.toString()?.slice(0, 100) || 'Unknown error' }
    }
  },

  /* factory reset */
  factoryReset() {
    try {
      window.rpc.UvmContext.configManager().doFactoryReset()
      return { success: true }
    } catch (err) {
      Util.handleException(err)
      return { success: false, message: err?.toString()?.slice(0, 100) || 'Unknown error' }
    }
  },

  /* reboot */
  reboot() {
    try {
      window.rpc.UvmContext.rebootBox()
      return { success: true }
    } catch (err) {
      Util.handleException(err)
      return { success: false, message: err?.toString()?.slice(0, 100) || 'Unknown error' }
    }
  },

  /* shutdown */
  shutdown() {
    try {
      window.rpc.UvmContext.shutdownBox()
      return { success: true }
    } catch (err) {
      Util.handleException(err)
      return { success: false, message: err?.toString()?.slice(0, 100) || 'Unknown error' }
    }
  },

  /** update all interfaces */
  async setInterfaces({ state, dispatch }, interfaces) {
    const networkSettings = cloneDeep(state.networkSetting)

    interfaces.forEach(intf => {
      const existing = networkSettings.interfaces.find(i => i.interfaceId === intf.interfaceId)
      if (existing) {
        Object.assign(existing, intf) // update existing
      } else {
        networkSettings.interfaces.push(intf) // add new
      }
    })
    // Save updated interface list
    return await dispatch('setNetworkSettingV2', networkSettings)
  },

  // fetch uri settings
  async getUriSettings({ state, commit }, refetch) {
    try {
      if (state.uriSettings && !refetch) {
        return
      }
      const data = await window.rpc.uriManager.getSettings()
      commit('SET_URI_SETTINGS', data)
    } catch (err) {
      Util.handleException(err)
      return false
    }
  },

  // Fetch Shield Settings
  async getShieldSettings({ state, commit }, refetch) {
    try {
      if (state.shieldSettings && !refetch) {
        return
      }
      const data = await window.rpc.appManager.app('shield').getSettingsV2()
      commit('SET_SHIELD_SETTINGS', data)
    } catch (err) {
      Util.handleException(err)
      return false
    }
  },

  /* setShieldSettings will update system regarding configurations */
  async setShieldSettings({ dispatch }, shieldSettings) {
    try {
      const result = await new Promise(resolve => {
        window.rpc.appManager.app('shield').setSettingsV2(async (ex, res) => {
          if (ex) return resolve({ success: false, message: ex?.toString()?.slice(0, 100) || 'Unknown error' })
          if (res?.code && res?.message) return resolve({ success: false, message: res.message.slice(0, 100) })

          // Fetch updated settings after successful save
          await dispatch('getShieldSettings', true)
          return resolve({ success: true })
        }, shieldSettings)
      })

      // Handle RPC-level errors (optional logging)
      if (!result.success) {
        Util.handleException(result.message)
      }

      return result
    } catch (err) {
      Util.handleException(err)
      return { success: false, message: err?.toString()?.slice(0, 100) || 'Unknown error' }
    }
  },

  setAccessRuleSshEnabled({ state, commit }) {
    const accessRules = state?.networkSetting?.access_rules || []
    commit('SET_ACCESS_RULE_SSH_ENABLED', util.getRuleEnabledStatus(accessRules, 'Allow SSH'))
  },

  getLogsByName({ commit, state }, { logName, refetch }) {
    let logs
    try {
      if (state.systemLogs && state.systemLogs[logName] && !refetch) {
        // just return logs from store
        logs = state.systemLogs[logName]
        return { success: true, logs }
      }

      if (logName === 'uvm') {
        logs = window.rpc.systemManager.getUvmLogs()
      }
      commit('SET_LOGS', { logName, value: logs })
      return { success: true, logs }
    } catch (err) {
      Util.handleException(err)
    }
  },
}

export default {
  namespaced: true,
  state: getDefaultState,
  getters,
  mutations,
  actions,
}
