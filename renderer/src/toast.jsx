import { Toast, ToastDescription, ToastRegion, ToastTitle, createToaster } from '@oncesaid/ui'

export const toaster = createToaster()

export function Toasts() {
  return (
    <ToastRegion toaster={toaster}>
      {() => (
        <Toast>
          <ToastTitle />
          <ToastDescription />
        </Toast>
      )}
    </ToastRegion>
  )
}

export function toast(title, options) {
  return toaster(title, options)
}
