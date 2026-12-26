package com.preeternal.reactnativecookiemanager

import java.util.Locale

private fun unsupportedCopy(detail: String): Nothing =
  throw CookieManagerException(CookieManagerErrorCode.NOT_SUPPORTED, detail)

// GET_COOKIE_INFO returns stored attributes, not the original Set-Cookie.
// Preserve the original value (including quotes) and absolute expiry. A bare
// stored domain must be omitted on write or it would grant subdomain access.
internal fun prepareCookieCopy(
  host: String,
  headers: List<String>,
  filter: CookieFilter?
): List<CookieBatchWriteItem> {
  val items = mutableListOf<CookieBatchWriteItem>()
  for (header in headers) {
    val segments = header.split(';')
    val pair = segments.first()
    val name = pair.substringBefore('=')
    if (filter?.name != null && filter.name != name) continue
    if ('=' !in pair || name.isBlank() || header.any { it == '\r' || it == '\n' || it == '\u0000' }) {
      unsupportedCopy("Cannot copy malformed or unnamed cookies")
    }
    val attributes = mutableMapOf<String, String>()
    for (segment in segments.drop(1)) {
      val key = segment.substringBefore('=').trim().lowercase(Locale.US)
      if (attributes.put(key, segment.trim()) != null) unsupportedCopy("Ambiguous cookie metadata")
    }
    val domain = attributes["domain"]?.substringAfter('=', "")?.trim()
    val path = attributes["path"]?.substringAfter('=', "")?.trim()
    if (domain.isNullOrBlank() || path == null || !path.startsWith('/')) {
      unsupportedCopy("WebView did not provide the cookie domain and path")
    }
    if (filter != null && !filter.matches(name, domain, path, "secure" in attributes)) continue
    if ("partitioned" in attributes) unsupportedCopy("Cannot copy partitioned cookies")
    if ("max-age" in attributes) unsupportedCopy("Cannot restore a relative cookie lifetime")
    if (!domain.startsWith('.')) {
      if (!host.equals(domain, ignoreCase = true)) unsupportedCopy("Ambiguous host-only cookie")
      attributes.remove("domain")
    }
    val line = (listOf(pair) + attributes.values).joinToString("; ")
    items.add(CookieBatchWriteItem(items.size, name, line))
  }
  return items
}
