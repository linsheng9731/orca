// Standalone browser no-op replacements for mobile-web-shell host-stack hooks.
export function useShellOpenTarget(): boolean {
  return false
}

export function useReportedPageLocation(): void {}
