// Standalone browser shim for expo-image-picker backed by <input type="file" accept="image/*">.
export const MediaTypeOptions = {
  All: 'All',
  Videos: 'Videos',
  Images: 'Images'
} as const

export const UIImagePickerPreferredAssetRepresentationMode = {
  Automatic: 'automatic',
  Current: 'current',
  Compatible: 'compatible'
} as const

export async function requestMediaLibraryPermissionsAsync() {
  return { status: 'granted', granted: true, canAskAgain: true, expires: 'never' }
}

export async function requestCameraPermissionsAsync() {
  return { status: 'granted', granted: true, canAskAgain: true, expires: 'never' }
}

export async function launchImageLibraryAsync(options?: {
  allowsMultipleSelection?: boolean
  base64?: boolean
}) {
  if (typeof document === 'undefined') {
    return { canceled: true, assets: null }
  }
  return await new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    if (options?.allowsMultipleSelection) input.multiple = true
    input.onchange = async () => {
      const files = Array.from(input.files ?? [])
      if (files.length === 0) {
        resolve({ canceled: true, assets: null })
        return
      }
      const assets = await Promise.all(
        files.map(async (file) => {
          let base64: string | undefined
          if (options?.base64) {
            const buf = new Uint8Array(await file.arrayBuffer())
            let bin = ''
            for (const b of buf) bin += String.fromCharCode(b)
            base64 = btoa(bin)
          }
          return {
            uri: URL.createObjectURL(file),
            fileName: file.name,
            fileSize: file.size,
            mimeType: file.type || 'image/png',
            width: 0,
            height: 0,
            base64
          }
        })
      )
      resolve({ canceled: false, assets })
    }
    input.oncancel = () => resolve({ canceled: true, assets: null })
    input.click()
  })
}

export const launchCameraAsync = launchImageLibraryAsync
