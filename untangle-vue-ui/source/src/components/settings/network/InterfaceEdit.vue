<template>
  <v-container>
    <settings-interface
      ref="component"
      :settings="intfSetting"
      :type="type"
      :interfaces="draftInterfaces"
      :status="status"
      :features="features"
      @check-network-availability="isNetworkAvailable"
      @renew-dhcp="onRenewDhcp"
      @get-wifi-channels="onGetWifiChannels"
      @get-country-code-items="onGetCountryItems"
      @get-wireless-channels="onGetWirelessChannels"
      @get-wireless-regulatory-compliant="onWirelessRegulatoryCompliant"
      @get-vrrp-master="getVrrpMaster"
    >
      <template #actions="{ newSettings, isDirty, validate }">
        <u-btn to="/settings/network/interfaces" class="mr-2">{{ $t('back_to_list') }}</u-btn>
        <u-btn :min-width="null" :disabled="!isDirty" @click="onStage(newSettings, validate)">
          {{ isAddMode ? $t('add') : $t('update') }}
        </u-btn>
      </template>
    </settings-interface>
  </v-container>
</template>

<script>
  import { SettingsInterface } from 'vuntangle'
  import interfaceMixin from './interfaceMixin'
  import { rpcCall } from '@/util/rpcHelpers'
  export default {
    components: {
      SettingsInterface,
    },
    mixins: [interfaceMixin],
    data: () => ({
      status: null,
      features: {
        hasPppoe: true,
        hasNatIngress: true,
        hasBridged: true,
        hasNoDelete: true,
      },
    }),
    computed: {
      device: ({ $route }) => $route.params.device,
      type: ({ $route }) => $route.params.type,
      isAddMode: ({ device }) => !device,
      draftInterfaces: ({ $store }) => $store.getters['settings/networkSettingDraft']?.interfaces || [],
      intfSetting: ({ draftInterfaces, device }) =>
        device ? draftInterfaces.find(i => i.device === device) : undefined,
    },
    async mounted() {
      // Skip status for Add VLAN (no device) and staged VLANs (negative interfaceId = no backend record)
      if (this.device && this.intfSetting?.interfaceId > 0) {
        await this.getInterfaceStatus()
      }
    },
    methods: {
      // check if network is available
      async isNetworkAvailable(network, cb) {
        const result = await rpcCall(
          window.rpc?.UvmContext?.netspaceManager?.()?.isNetworkAvailable,
          ['networking', network],
          { fallback: null },
        )
        if (cb) {
          cb(result)
        }
        return (this.status = result)
      },

      // get the interface status
      async getInterfaceStatus() {
        const result = await rpcCall(window.rpc?.networkManager?.getInterfaceStatusV2, [this.device], {
          fallback: null,
        })

        return (this.status = result)
      },

      // renews DHCP and refetches status
      async onRenewDhcp(device, cb) {
        let interfaceId
        if (this.intfSetting?.device === device) interfaceId = this.intfSetting?.interfaceId
        else interfaceId = this.draftInterfaces?.find(intf => intf.device === device)?.interfaceId
        if (interfaceId && interfaceId > 0) {
          await rpcCall(window.rpc?.networkManager?.renewDhcpLease, [interfaceId], { fallback: null })
          await this.getInterfaceStatus()
        }
        cb()
      },

      /** returns box Wi-Fi channels */
      async onGetWifiChannels(countryCode, cb) {
        if (countryCode === '') {
          countryCode = await rpcCall(
            window.rpc?.networkManager?.getWirelessRegulatoryCountryCode,
            [this.intfSetting?.systemDev],
            { fallback: '' },
          )
        }
        const response = (await rpcCall(
          window.rpc?.networkManager?.getWirelessChannels,
          [this.intfSetting?.systemDev, countryCode],
          { fallback: null },
        )) || [{ frequency: this.$t('no_channel_match'), channel: -1 }]
        cb(response ?? null)
      },

      /** returns country codes */
      async onGetCountryItems(systemDev, cb) {
        const response = await rpcCall(
          window.rpc?.networkManager?.getWirelessValidRegulatoryCountryCodes,
          [systemDev],
          { fallback: null },
        )
        cb(response ?? null)
      },

      /** returns wireless channels */
      async onGetWirelessChannels(systemDev, newValue, cb) {
        const response = await rpcCall(window.rpc?.networkManager?.getWirelessChannels, [systemDev, newValue], {
          fallback: null,
        })
        cb(response ?? null)
      },

      /** returns wireless regulatory compliant */
      async onWirelessRegulatoryCompliant(systemDev, cb) {
        const response = await rpcCall(window.rpc?.networkManager?.isWirelessRegulatoryCompliant, [systemDev], {
          fallback: null,
        })
        cb(response ?? null)
      },

      /** fetches and returns whether the given interface is the VRRP master */
      async getVrrpMaster(interfaceId, cb) {
        const response = await rpcCall(window.rpc?.networkManager?.isVrrpMaster, [interfaceId], { fallback: null })
        cb(response ?? null)
      },

      async onStage(newSettings, validate) {
        const isValid = await validate()
        if (!isValid) return
        try {
          await this.$store.dispatch('settings/stageInterfaceUpsert', newSettings)
          this.$router.push('/settings/network/interfaces')
        } catch (e) {
          const msg =
            e?.message === 'vlan_device_conflict'
              ? this.$t('vlan_device_conflict', { device: e.device, vlanid: e.vlanid, parentName: e.parentName })
              : this.$t('vlan_device_derivation_failed')
          this.$vuntangle.toast.add(msg, 'error')
        }
      },
    },
  }
</script>
