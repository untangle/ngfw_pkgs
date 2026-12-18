<template>
  <v-container>
    <!-- Upgrades settings section -->
    <!-- Upgrade status alert -->
    <u-alert class="my-4">
      <div v-if="isCheckingUpgrade">
        <v-progress-circular indeterminate size="26" color="aristaMediumBlue" />
      </div>
      <template v-else-if="upgradeText">
        {{ $t('system_running_latest_version') }}
      </template>
      <template v-else-if="showUpgradeIssues">
        {{ $t('unable_to_upgrade') }}
        <div v-html="upgradeIssueText"></div>
      </template>
      <template v-else-if="showUpgradeButton">
        {{ $t('new_version_available') }}
        <u-btn :small="false" class="ml-4" @click="onUpgradeNowClick">{{ $t('upgrade_now') }}</u-btn>
      </template>
    </u-alert>
    <u-section>
      <appliance-upgrade :settings="settings">
        <template #boxActions="{ upgradeData }">
          <u-btn class="mt-4" @click="onSaveAutoUpgrade(upgradeData)">{{ $t('save') }}</u-btn>
        </template>
      </appliance-upgrade>
    </u-section>

    <!-- Disk Health Warning Dialog -->
    <v-dialog v-model="diskHealthDialog" max-width="500">
      <v-card>
        <v-card-title>{{ $t('warning') }}</v-card-title>
        <v-card-text>
          <div v-html="diskHealthMessage"></div>
        </v-card-text>
        <v-card-actions>
          <v-spacer />
          <u-btn @click="cancelDiskIssue">{{ $t('cancel') }}</u-btn>
          <u-btn color="primary" @click="proceedWithDiskIssue">{{ $t('ok') }}</u-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>

    <!-- Download Progress Dialog -->
    <v-dialog v-model="downloadDialog" persistent max-width="420">
      <v-card class="pa-4 text-center">
        <v-card-title class="justify-center">{{ downloadDialogTitle }}</v-card-title>
        <v-progress-circular v-if="downloadProgress === 0" indeterminate size="32" class="mb-3" />
        <v-progress-linear v-else :value="downloadProgress * 100" height="8" class="mb-3" />
        <div v-html="downloadText"></div>
      </v-card>
    </v-dialog>

    <v-dialog v-model="upgradeDialog" persistent max-width="600">
      <v-card class="pa-4 text-center">
        <v-progress-circular v-if="showSpinner" indeterminate size="24" class="mb-3" />
        <v-card-title>{{ upgradeDialogTitle }}</v-card-title>
      </v-card>
    </v-dialog>

    <v-dialog v-model="showDialog" persistent max-width="470">
      <v-card>
        <v-card-title>
          <v-progress-circular v-if="showSpinner" indeterminate size="20" class="mr-2" />
          {{ title }}
        </v-card-title>
        <v-card-text><div v-html="text"></div></v-card-text>
        <v-card-actions>
          <v-spacer />
          <u-btn @click="closeWarning">{{ $t('ok') }}</u-btn>
        </v-card-actions>
      </v-card>
    </v-dialog>
  </v-container>
</template>
<script>
  import { VProgressCircular } from 'vuetify/lib'
  import { ApplianceUpgrade } from 'vuntangle'
  import store from '@/store'
  import Util from '@/util/setupUtil'

  export default {
    components: { ApplianceUpgrade, VProgressCircular },
    data: () => ({
      showUpgradeButton: false,
      isUpgradeAvailable: null,
      showUpgradeIssues: false,
      upgradeIssueText: '',
      upgradeText: false,
      diskHealthMessage: '',
      diskHealthDialog: false,
      downloadDialog: false,
      downloadDialogTitle: '',
      downloadText: '',
      checkDownloadStatus: false,
      downloadProgress: 0,
      upgradeDialog: false,
      upgradeDialogTitle: '',
      showSpinner: false,
      title: '',
      text: '',
      showDialog: false,
      reloadOnClose: false,
    }),

    computed: {
      settings: ({ $store }) => $store.getters['settings/systemSetting'],
      isCheckingUpgrade() {
        return !this.upgradeText && !this.showUpgradeIssues && !this.showUpgradeButton
      },
    },

    created() {
      this.$store.dispatch('settings/getSystemSettings', false)
      this.checkUpgrades()
    },

    methods: {
      // Closes the warning dialog and reloads the page after the upgrade is complete if the reloadOnClose flag is set
      closeWarning() {
        this.showDialog = false
        if (this.reloadOnClose) {
          this.reloadOnClose = false
          window.location.reload()
        }
      },

      // Checks for available upgrades and updates the UI accordingly
      async checkUpgrades() {
        this.$store.commit('SET_LOADER', true)
        try {
          this.isUpgradeAvailable = await new Promise((resolve, reject) =>
            window.rpc.systemManager.upgradesAvailable((res, err) => (err ? reject(err) : resolve(res))),
          )
          if (this.isUpgradeAvailable) {
            this.canUpgrade()
          } else {
            this.upgradeText = true
          }
        } catch (ex) {
          Util.handleException(ex)
        } finally {
          this.$store.commit('SET_LOADER', false)
        }
      },

      // On upgrade button click, checks if the system can upgrade and handles any issues
      async canUpgrade() {
        this.$store.commit('SET_LOADER', true)
        try {
          const result = await new Promise((resolve, reject) =>
            window.rpc.systemManager.canUpgrade((res, err) => (err ? reject(err) : resolve(res))),
          )
          this.showUpgradeIssues = false
          this.showUpgradeButton = false
          const issues = result?.set || {}
          const issueKeys = Object.keys(issues)
          const numIssues = issueKeys.length
          if (numIssues === 0) {
            // Enable Upgrade Now button
            this.showUpgradeButton = true
            this.upgradeIssueText = ''
          } else {
            // Hide UpgradeNow button if having any system issue
            this.showUpgradeButton = false
            // Display upgrade issues message
            this.upgradeIssueText = this.formatIssueMessage(issueKeys)
            this.showUpgradeIssues = true
          }
        } catch (ex) {
          Util.handleException(ex)
        } finally {
          this.$store.commit('SET_LOADER', false)
        }
      },

      // Formats the issue message based on the provided issue keys, returning a string with the appropriate messages for each issue
      formatIssueMessage(issueKeys) {
        // Display upgrade issues message
        let msg = `${this.$t('upgrades_are_ready_but_unable_to_install')}<br/>`
        // Iterate through each upgrade issue and list them
        issueKeys.forEach(issue => {
          switch (issue) {
            case 'LOW_DISK':
              msg += `• ${this.$t('not_enough_disk_space')}<br/>`
              break
            default:
              msg += `• ${this.$t('unknown_issue')} ${issue}<br/>`
              break
          }
        })
        return msg
      },

      // saves the auto upgrade settings
      async onSaveAutoUpgrade(upgradeData) {
        if (upgradeData.enabled) {
          if (upgradeData.autoUpgradeDays === '') {
            this.title = this.$t('warning')
            this.text = this.$t('automatic_upgrade_message')
            this.showDialog = true
            return
          }
        }
        store.commit('SET_LOADER', true)
        const response = await store.dispatch('settings/setSystemSettings', upgradeData)
        if (response.success) {
          this.$vuntangle.toast.add(this.$t('saved_successfully', [this.$t('settings')]))
        } else {
          this.$vuntangle.toast.add(this.$t('rolled_back_settings', [response.message]))
        }
        store.commit('SET_LOADER', false)
      },

      // Initiates the upgrade process, checking disk health before proceeding
      async onUpgradeNowClick() {
        this.$store.commit('SET_LOADER', true)
        try {
          const diskHealthStatus = await new Promise((resolve, reject) =>
            window.rpc.systemManager.checkDiskHealth((res, err) => (err ? reject(err) : resolve(res))),
          )
          if (diskHealthStatus.includes("'fail'")) {
            this.diskHealthMessage = this.$t('disk_health_message')
            this.diskHealthDialog = true
          } else {
            this.downloadUpgrades()
          }
        } catch (ex) {
          Util.handleException(ex)
        } finally {
          this.$store.commit('SET_LOADER', false)
        }
      },

      // Proceeds with the upgrade despite disk health issues, setting a flag to skip the disk check and initiating the download of upgrades
      proceedWithDiskIssue() {
        this.diskHealthDialog = false
        this.setSkipDiskCheckFlag(true)
        this.downloadUpgrades()
      },

      // Cancels the disk health warning dialog without proceeding with the upgrade
      cancelDiskIssue() {
        this.diskHealthDialog = false
      },

      // Sets the skip disk check flag in the system manager
      setSkipDiskCheckFlag(skipDiskCheck) {
        window.rpc.systemManager.setSkipDiskCheck(skipDiskCheck)
      },

      // Initiates the download of upgrades and handles the download status
      async downloadUpgrades() {
        this.downloadDialogTitle = this.$t('downloading_upgrade')
        this.downloadDialog = true
        this.checkDownloadStatus = true
        this.getDownloadStatus()

        try {
          const downloadUpgrades = await new Promise((resolve, reject) =>
            window.rpc.systemManager.downloadUpgrades((res, err) => (err ? reject(err) : resolve(res))),
          )
          this.checkDownloadStatus = false
          this.downloadDialog = false
          if (downloadUpgrades) {
            this.upgrade()
          } else {
            this.title = this.$t('warning')
            this.text = this.$t('downloading_failed')
            this.showDialog = true
            this.setSkipDiskCheckFlag(false)
          }
        } catch (ex) {
          Util.handleException(ex)
          this.checkDownloadStatus = false
          this.downloadDialog = false
        }
      },

      // Fetches the download status and updates the progress dialog
      async getDownloadStatus() {
        if (!this.checkDownloadStatus) return
        try {
          const result = await new Promise((resolve, reject) =>
            window.rpc.systemManager.getDownloadStatus((res, err) => (err ? reject(err) : resolve(res))),
          )
          if (!this.checkDownloadStatus) return

          this.downloadText =
            `${this.$t('package')}: ${result.downloadCurrentFileCount} / ${result.downloadTotalFileCount}<br>` +
            `${this.$t('speed')}: ${result.downloadCurrentFileRate}`

          let fileProgress = 0
          if (result.downloadCurrentFileProgress) {
            fileProgress = parseFloat(result.downloadCurrentFileProgress.replace('%', '')) / 100
          }

          let fileIndex = parseFloat(result.downloadCurrentFileCount)
          if (fileIndex > 0) fileIndex -= 1

          const totalFiles = parseFloat(result.downloadTotalFileCount) || 1
          const percent = (fileIndex + fileProgress) / totalFiles
          this.downloadProgress = 0.99 * percent

          setTimeout(() => this.getDownloadStatus(), 500)
        } catch (ex) {
          Util.handleException(ex)
          this.downloadDialog = false
        }
      },

      // Initiates the upgrade process, showing a dialog to the user
      async upgrade() {
        Util.ignoreExceptions = true
        this.ignoreUpgradeExceptions = true

        this.upgradeDialog = true
        this.upgradeDialogTitle = this.$t('launching_message')
        this.showSpinner = true

        try {
          await new Promise((resolve, reject) => {
            window.rpc.systemManager.upgrade((res, err) => {
              // VM shuts down during upgrade so err is expected — either way proceed
              this.showSpinner = false
              this.startProcessingUpgradePhase()
              if (err) {
                reject(err)
              } else {
                resolve(res)
              }
            })
          })
        } catch (ex) {
          Util.handleException(ex)
        }
      },

      // Starts the 180-second processing wait before showing the final message
      startProcessingUpgradePhase() {
        this.upgradeDialog = true
        this.showSpinner = false
        this.upgradeDialogTitle = this.$t('upgrade_message')
        setTimeout(() => {
          this.upgradeDialog = false
          this.showUpgradeFinalMessage()
        }, 180000)
      },

      // Displays the final message after the upgrade is complete
      showUpgradeFinalMessage() {
        this.showSpinner = false
        this.showDialog = true
        this.reloadOnClose = true
        this.title = this.$t('upgrade_in_progress')
        this.text = this.$t('upgrade_complete_message')
      },

      /**
       * Optional hook triggered on browser refresh.
       * Fetches updated system settings and updates the store.
       */
      onBrowserRefresh() {
        this.$store.dispatch('settings/getSystemSettings', true)
      },
    },
  }
</script>
