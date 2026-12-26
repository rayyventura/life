/** Turns a "send me back here" value into a path on this site, never another site. */
export function safeReturnPath(value: unknown): string {
  if (typeof value !== "string" || !value) return "/"
  try {
    const url = new URL(value, "http://local")
    if (url.protocol !== "http:" && url.protocol !== "https:") return "/"
    return `/${url.pathname.replace(/^[/\\]+/, "")}${url.search}`
  } catch {
    return "/"
  }
}
