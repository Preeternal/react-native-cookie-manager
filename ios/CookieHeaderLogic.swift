import Foundation
#if SWIFT_PACKAGE
import CookieURLMatchingLogic
#endif

enum CookieHeaderLogic {
  static func headerValue(for cookies: [HTTPCookie]) -> String {
    let fields = HTTPCookie.requestHeaderFields(with: cookies)
    return fields.first { key, _ in
      key.caseInsensitiveCompare("Cookie") == .orderedSame
    }?.value ?? ""
  }

  static func matchingWebKitCookies(
    for url: URL,
    from cookies: [HTTPCookie],
    now: Date = Date()
  ) -> [HTTPCookie] {
    CookieURLMatchingLogic.matchingWebKitCookies(
      for: url,
      from: cookies,
      now: now
    )
  }
}
