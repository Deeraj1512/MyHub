// Turn an app name into a clean URL slug: "My Cool App!" -> "my-cool-app"
export function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40) || 'app'
  )
}

// Make sure the slug is unique in the DB by adding -2, -3... if needed.
export async function uniqueSlug(base: string, taken: Set<string>): Promise<string> {
  let slug = base
  let n = 2
  while (taken.has(slug)) {
    slug = `${base}-${n}`
    n++
  }
  taken.add(slug)
  return slug
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}
