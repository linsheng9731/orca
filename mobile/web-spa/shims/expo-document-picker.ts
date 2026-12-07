// Standalone browser shim for expo-document-picker backed by <input type="file">.
export type DocumentPickerAsset = {
  uri: string
  name: string
  size?: number
  mimeType?: string
  file?: File
}

export async function getDocumentAsync(options?: {
  type?: string | string[]
  multiple?: boolean
}): Promise<{ canceled: boolean; assets: DocumentPickerAsset[] | null }> {
  if (typeof document === 'undefined') {
    return { canceled: true, assets: null }
  }
  return await new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    if (options?.multiple) input.multiple = true
    if (options?.type) {
      input.accept = Array.isArray(options.type) ? options.type.join(',') : options.type
    }
    input.onchange = () => {
      const files = Array.from(input.files ?? [])
      if (files.length === 0) {
        resolve({ canceled: true, assets: null })
        return
      }
      resolve({
        canceled: false,
        assets: files.map((file) => ({
          uri: URL.createObjectURL(file),
          name: file.name,
          size: file.size,
          mimeType: file.type || 'application/octet-stream',
          file
        }))
      })
    }
    input.oncancel = () => resolve({ canceled: true, assets: null })
    input.click()
  })
}
