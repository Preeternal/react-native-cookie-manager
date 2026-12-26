import Foundation

struct CookieFilter {
  let name: String?
  let domain: String?
  let path: String?
  let secure: Bool?
  let hostOnly: Bool?

  func matches(_ cookie: HTTPCookie) -> Bool {
    if let name, cookie.name != name {
      return false
    }
    if let path, cookie.path != path {
      return false
    }
    if let secure, cookie.isSecure != secure {
      return false
    }
    // HTTPCookie.domain retains the scope marker even when the filter ignores it.
    if let hostOnly, hostOnly != !cookie.domain.hasPrefix(".") {
      return false
    }
    if let domain {
      return normalizeDomain(cookie.domain) == normalizeDomain(domain)
    }
    return true
  }

  private func normalizeDomain(_ value: String) -> String {
    let lowercased = value.lowercased()
    return lowercased.hasPrefix(".") ? String(lowercased.dropFirst()) : lowercased
  }
}
