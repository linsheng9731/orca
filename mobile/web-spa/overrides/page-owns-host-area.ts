// In standalone browser SPA, the page always owns the full host area (enables desktop Master-Detail sidebar).
export function usePageOwnsHostArea(): boolean {
  return true
}
