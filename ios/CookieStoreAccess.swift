import Foundation
import WebKit

enum CookieStoreKind {
  case foundation
  case webKit
}

enum CookieStoreAccess {
  static func set(
    _ cookie: HTTPCookie,
    in store: CookieStoreKind,
    completion: @escaping (Result<Void, Error>) -> Void
  ) {
    switch store {
    case .foundation:
      HTTPCookieStorage.shared.setCookie(cookie)
      completion(.success(()))
    case .webKit:
      guard #available(iOS 11.0, macOS 10.13, *) else {
        completion(.success(()))
        return
      }
      settleWebKit("setCookie", completion: completion) { callback in
        WKWebsiteDataStore.default().httpCookieStore.setCookie(
          cookie,
          completionHandler: { callback(()) }
        )
      }
    }
  }

  static func loadAll(
    from store: CookieStoreKind,
    completion: @escaping (Result<[HTTPCookie], Error>) -> Void
  ) {
    switch store {
    case .foundation:
      completion(.success(HTTPCookieStorage.shared.cookies ?? []))
    case .webKit:
      guard #available(iOS 11.0, macOS 10.13, *) else {
        completion(.success([]))
        return
      }
      settleWebKit("getAllCookies", completion: completion) { callback in
        WKWebsiteDataStore.default().httpCookieStore.getAllCookies(callback)
      }
    }
  }

  static func load(
    for url: URL,
    from store: CookieStoreKind,
    domainMatches: @escaping (
      _ originDomain: String,
      _ cookieDomain: String
    ) -> Bool,
    completion: @escaping (Result<[HTTPCookie], Error>) -> Void
  ) {
    switch store {
    case .foundation:
      completion(.success(HTTPCookieStorage.shared.cookies(for: url) ?? []))
    case .webKit:
      guard let host = url.host, !host.isEmpty else {
        completion(.success([]))
        return
      }
      loadAll(from: .webKit) { result in
        completion(
          result.map { cookies in
            cookies.filter { cookie in
              domainMatches(host, cookie.domain)
            }
          }
        )
      }
    }
  }

  static func delete(
    _ cookie: HTTPCookie,
    from store: CookieStoreKind,
    completion: @escaping (Result<Void, Error>) -> Void
  ) {
    switch store {
    case .foundation:
      HTTPCookieStorage.shared.deleteCookie(cookie)
      completion(.success(()))
    case .webKit:
      guard #available(iOS 11.0, macOS 10.13, *) else {
        completion(.success(()))
        return
      }
      settleWebKit("deleteCookie", completion: completion) { callback in
        WKWebsiteDataStore.default().httpCookieStore.delete(
          cookie,
          completionHandler: { callback(()) }
        )
      }
    }
  }

  static func clearAll(
    from store: CookieStoreKind,
    completion: @escaping (Result<Void, Error>) -> Void
  ) {
    switch store {
    case .foundation:
      let storage = HTTPCookieStorage.shared
      storage.cookies?.forEach { storage.deleteCookie($0) }
      completion(.success(()))
    case .webKit:
      guard #available(iOS 11.0, macOS 10.13, *) else {
        completion(.success(()))
        return
      }
      settleWebKit("removeData", completion: completion) { callback in
        WKWebsiteDataStore.default().removeData(
          ofTypes: [WKWebsiteDataTypeCookies],
          modifiedSince: Date(timeIntervalSince1970: 0),
          completionHandler: { callback(()) }
        )
      }
    }
  }

  private static func settleWebKit<Value>(
    _ operation: String,
    completion: @escaping (Result<Value, Error>) -> Void,
    start: @escaping (@escaping @MainActor @Sendable (Value) -> Void) -> Void
  ) {
    CookieStoreCallback.settle(
      operation,
      start: { callback in
        Self.keepDefaultWebKitStoreAlive()
        start(callback)
      },
      completion: completion
    )
  }

  private static var defaultStoreKeeper: WKWebView?

  private static func keepDefaultWebKitStoreAlive() {
    if defaultStoreKeeper == nil {
      let configuration = WKWebViewConfiguration()
      configuration.websiteDataStore = .default()
      defaultStoreKeeper = WKWebView(frame: .zero, configuration: configuration)
    }
  }
}
