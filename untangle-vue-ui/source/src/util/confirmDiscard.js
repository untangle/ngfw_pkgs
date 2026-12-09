import vuntangle from '@/plugins/vuntangle'

/**
 * Shows the standard Stay / Discard confirmation dialog.
 * Returns a Promise that resolves to `true` when the user chooses Discard
 * and `false` when they choose Cancel (Stay).
 *
 * @returns {Promise<boolean>}
 */
export function confirmDiscard() {
  return new Promise(resolve => {
    vuntangle.confirm.show({
      title: vuntangle.$t('discard_changes'),
      message: vuntangle.$t('discard_changes_text'),
      buttons: [
        {
          name: vuntangle.$t('cancel'),
          props: { minWidth: null, small: false, text: true, depressed: true, class: 'text-capitalize' },
          handler() {
            this.onClose()
            resolve(false)
          },
        },
        {
          name: vuntangle.$t('discard_changes'),
          props: { minWidth: null, small: false, depressed: true, class: 'text-capitalize px-4' },
          handler() {
            this.onClose()
            resolve(true)
          },
        },
      ],
    })
  })
}
