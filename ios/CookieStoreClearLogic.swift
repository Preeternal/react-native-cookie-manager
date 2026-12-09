import Foundation

enum CookieStoreClearLogic {
  static func clearAllStores(
    clearFoundation: () -> Void,
    clearWebKit: (_ completion: @escaping (Result<Void, Error>) -> Void) -> Void,
    completion: @escaping (Result<Void, Error>) -> Void
  ) {
    clearFoundation()
    clearWebKit(completion)
  }
}
