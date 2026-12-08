import Foundation

enum CookieSessionLogic {
  static func isSessionCookie(_ cookie: HTTPCookie) -> Bool {
    cookie.isSessionOnly || cookie.expiresDate == nil
  }

  static func sessionCookies(
    from cookies: [HTTPCookie],
    enabled: Bool = true
  ) -> [HTTPCookie] {
    guard enabled else { return [] }
    return cookies.filter(isSessionCookie)
  }

  static func removeSessionCookies(
    foundationCookies: [HTTPCookie],
    clearFoundation: Bool,
    clearWebKit: Bool,
    deleteFoundation: (_ cookie: HTTPCookie) -> Void,
    loadWebKitCookies: (_ completion: @escaping (Result<[HTTPCookie], Error>) -> Void) -> Void,
    deleteWebKitCookie: @escaping (
      _ cookie: HTTPCookie,
      _ completion: @escaping (Result<Void, Error>) -> Void
    ) -> Void,
    completion: @escaping (Result<Bool, Error>) -> Void
  ) {
    let foundationSessionCookies = sessionCookies(
      from: foundationCookies,
      enabled: clearFoundation
    )
    for cookie in foundationSessionCookies {
      deleteFoundation(cookie)
    }
    let removedFromFoundation = !foundationSessionCookies.isEmpty

    guard clearWebKit else {
      completion(.success(removedFromFoundation))
      return
    }

    loadWebKitCookies { result in
      switch result {
      case let .failure(error):
        completion(.failure(error))
      case let .success(webKitCookies):
        removeSessionCookies(
          from: webKitCookies,
          delete: deleteWebKitCookie
        ) { result in
          completion(result.map { removedFromFoundation || $0 })
        }
      }
    }
  }

  static func removeSessionCookies(
    from cookies: [HTTPCookie],
    delete: (_ cookie: HTTPCookie, _ completion: @escaping (Result<Void, Error>) -> Void) -> Void,
    completion: @escaping (Result<Bool, Error>) -> Void
  ) {
    let sessionCookies = sessionCookies(from: cookies)
    guard !sessionCookies.isEmpty else {
      completion(.success(false))
      return
    }

    let deletionGroup = DispatchGroup()
    let lock = NSLock()
    var firstError: Error?
    for cookie in sessionCookies {
      deletionGroup.enter()
      delete(cookie) { result in
        if case let .failure(error) = result {
          lock.lock()
          firstError = firstError ?? error
          lock.unlock()
        }
        deletionGroup.leave()
      }
    }

    deletionGroup.notify(queue: .main) {
      lock.lock()
      let error = firstError
      lock.unlock()
      if let error {
        completion(.failure(error))
      } else {
        completion(.success(true))
      }
    }
  }
}
