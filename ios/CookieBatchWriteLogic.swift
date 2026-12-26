import Foundation

struct CookieBatchWriteItem<Value> {
  let index: Int
  let name: String
  let value: Value
}

struct CookieBatchWriteError: LocalizedError {
  let index: Int
  let cookieName: String
  let detail: String
  let operation: String

  var errorDescription: String? {
    "\(operation) failed at cookie index \(index) name '\(cookieName)'; " +
      "earlier cookies may already be stored: \(detail)"
  }
}

enum CookieBatchWriteLogic {
  static func execute<Value>(
    items: [CookieBatchWriteItem<Value>],
    operation: String = "setMany",
    setter: @escaping (
      Value,
      @escaping (Result<Void, Error>) -> Void
    ) throws -> Void,
    flush: @escaping (
      @escaping (Result<Void, Error>) -> Void
    ) throws -> Void,
    completion: @escaping (Result<Void, Error>) -> Void
  ) {
    guard !items.isEmpty else {
      completion(.success(()))
      return
    }

    var settled = false
    var flushStarted = false

    func finishAfterFlush(_ result: Result<Void, Error>) {
      guard !flushStarted else { return }
      flushStarted = true
      do {
        try flush { flushResult in
          guard !settled else { return }
          settled = true
          switch flushResult {
          case .success:
            completion(result)
          case let .failure(error):
            completion(.failure(error))
          }
        }
      } catch {
        settled = true
        completion(.failure(error))
      }
    }

    func fail(_ item: CookieBatchWriteItem<Value>, detail: String) {
      guard !settled else { return }
      finishAfterFlush(
        .failure(
          CookieBatchWriteError(
            index: item.index,
            cookieName: item.name,
            detail: detail,
            operation: operation
          )
        )
      )
    }

    var position = 0
    var draining = false
    var waiting = false

    func drain() {
      guard !draining else { return }
      draining = true
      defer { draining = false }
      // Synchronous completions advance this loop; asynchronous completions
      // resume it after the setter has returned, keeping stack usage bounded.
      while !waiting && !flushStarted {
        guard position < items.count else {
          finishAfterFlush(.success(()))
          return
        }
        let item = items[position]
        var callbackSettled = false
        waiting = true
        do {
          try setter(item.value) { result in
            guard !callbackSettled, !flushStarted else { return }
            callbackSettled = true
            waiting = false
            switch result {
            case .success:
              position += 1
              drain()
            case let .failure(error):
              fail(item, detail: error.localizedDescription)
            }
          }
        } catch {
          if !callbackSettled {
            callbackSettled = true
            fail(item, detail: error.localizedDescription)
          }
        }
      }
    }

    drain()
  }
}
