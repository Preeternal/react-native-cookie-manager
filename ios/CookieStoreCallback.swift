import Foundation

enum CookieStoreAccessError: LocalizedError {
  case webKitTimeout(operation: String, timeout: TimeInterval)

  var errorDescription: String? {
    switch self {
    case let .webKitTimeout(operation, timeout):
      return "WebKit did not answer \(operation) within \(Int(timeout.rounded(.up))) s"
    }
  }
}

private final class CookieStoreCompletionOnce<Value>: @unchecked Sendable {
  private let lock = NSLock()
  private var completion: ((Result<Value, Error>) -> Void)?

  init(_ completion: @escaping (Result<Value, Error>) -> Void) {
    self.completion = completion
  }

  func finish(_ result: Result<Value, Error>) {
    lock.lock()
    let completion = self.completion
    self.completion = nil
    lock.unlock()
    completion?(result)
  }
}

enum CookieStoreCallback {
  static let defaultTimeout: TimeInterval = 15

  static func settle<Value>(
    _ operation: String,
    timeout: TimeInterval = defaultTimeout,
    start: @escaping (@escaping @MainActor @Sendable (Value) -> Void) -> Void,
    completion: @escaping (Result<Value, Error>) -> Void
  ) {
    #if COOKIE_MANAGER_BRIDGE_TESTS
    // Compiled only into the dedicated simulator smoke build. Never enabled by
    // a JS option or a runtime flag in a normal consumer build.
    let delayCallback = ProcessInfo.processInfo.environment["CM_SMOKE_FAULT"] == operation
    let effectiveTimeout = delayCallback ? 0.05 : timeout
    let once = CookieStoreCompletionOnce<Value> { result in
      if delayCallback {
        let defaults = UserDefaults.standard
        defaults.set(defaults.integer(forKey: "CM_SMOKE_SETTLEMENTS") + 1,
                     forKey: "CM_SMOKE_SETTLEMENTS")
      }
      completion(result)
    }
    #else
    let effectiveTimeout = timeout
    let once = CookieStoreCompletionOnce(completion)
    #endif

    DispatchQueue.main.async {
      start { value in
        #if COOKIE_MANAGER_BRIDGE_TESTS
        if delayCallback {
          DispatchQueue.main.asyncAfter(deadline: .now() + 0.2) {
            UserDefaults.standard.set(true, forKey: "CM_SMOKE_LATE_CALLBACK")
            once.finish(.success(value))
          }
          return
        }
        #endif
        once.finish(.success(value))
      }
    }

    DispatchQueue.main.asyncAfter(deadline: .now() + effectiveTimeout) {
      once.finish(
        .failure(
          CookieStoreAccessError.webKitTimeout(
            operation: operation,
            timeout: timeout
          )
        )
      )
    }
  }
}
