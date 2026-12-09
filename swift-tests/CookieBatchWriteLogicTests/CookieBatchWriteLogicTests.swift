import XCTest
@testable import CookieBatchWriteLogic

final class CookieBatchWriteLogicTests: XCTestCase {
  func testLargeSynchronousBatchUsesBoundedStack() {
    let items = (0..<20_000).map {
      CookieBatchWriteItem(index: $0, name: "cookie", value: $0)
    }
    var writes: [Int] = []
    var result: Result<Void, Error>?
    CookieBatchWriteLogic.execute(
      items: items,
      setter: { value, done in writes.append(value); done(.success(())) },
      flush: { done in done(.success(())) },
      completion: { result = $0 }
    )
    XCTAssertEqual(writes, Array(0..<20_000))
    XCTAssertNotNil(result?.successValue)
  }

  func testWaitsForEachWriteAndFlushBeforeCompleting() {
    var writes: [String] = []
    var callbacks: [(Result<Void, Error>) -> Void] = []
    var flushCallback: ((Result<Void, Error>) -> Void)?
    var completionCount = 0
    CookieBatchWriteLogic.execute(
      items: makeItems(),
      setter: { value, done in writes.append(value); callbacks.append(done) },
      flush: { flushCallback = $0 },
      completion: { _ in completionCount += 1 }
    )
    XCTAssertEqual(writes, ["first"])
    XCTAssertNil(flushCallback)
    callbacks[0](.success(()))
    XCTAssertEqual(writes, ["first", "second"])
    callbacks[0](.success(())) // Duplicate must not advance the batch.
    XCTAssertEqual(callbacks.count, 2)
    callbacks[1](.success(()))
    XCTAssertEqual(writes, ["first", "second", "third"])
    XCTAssertNil(flushCallback)
    callbacks[2](.success(()))
    XCTAssertNotNil(flushCallback)
    XCTAssertEqual(completionCount, 0)
    flushCallback?(.success(()))
    flushCallback?(.success(()))
    XCTAssertEqual(completionCount, 1)
  }

  func testPartialFailureWaitsForFlushAndNeverStartsNextWrite() {
    var callbacks: [(Result<Void, Error>) -> Void] = []
    var flushCallback: ((Result<Void, Error>) -> Void)?
    var result: Result<Void, Error>?
    CookieBatchWriteLogic.execute(
      items: makeItems(),
      setter: { _, done in callbacks.append(done) },
      flush: { flushCallback = $0 },
      completion: { result = $0 }
    )
    callbacks[0](.success(()))
    callbacks[1](.failure(TestError.rejected))
    callbacks[1](.success(()))
    XCTAssertEqual(callbacks.count, 2)
    XCTAssertNil(result)
    flushCallback?(.success(()))
    XCTAssertEqual((result?.failureValue as? CookieBatchWriteError)?.index, 1)
  }

  func testFlushFailureRejectsSuccessfulWrites() {
    var result: Result<Void, Error>?
    CookieBatchWriteLogic.execute(
      items: makeItems(),
      setter: { _, done in done(.success(())) },
      flush: { done in done(.failure(TestError.rejected)) },
      completion: { result = $0 }
    )
    XCTAssertNotNil(result?.failureValue)
  }

  func testWritesInOrderAndFlushesOnceAfterSuccess() {
    let items = makeItems()
    var writes: [String] = []
    var flushCount = 0
    var result: Result<Void, Error>?

    CookieBatchWriteLogic.execute(
      items: items,
      setter: { value, completion in
        writes.append(value)
        completion(.success(()))
      },
      flush: { completion in
        flushCount += 1
        completion(.success(()))
      },
      completion: { result = $0 }
    )

    XCTAssertEqual(writes, items.map(\.value))
    XCTAssertEqual(flushCount, 1)
    XCTAssertNotNil(result?.successValue)
  }

  func testStopsAtRejectedCallbackFlushesOnceAndReportsItem() {
    let items = makeItems()
    var writes: [String] = []
    var flushCount = 0
    var result: Result<Void, Error>?

    CookieBatchWriteLogic.execute(
      items: items,
      setter: { value, completion in
        writes.append(value)
        if value == "second" {
          completion(.failure(TestError.rejected))
        } else {
          completion(.success(()))
        }
      },
      flush: { completion in
        flushCount += 1
        completion(.success(()))
      },
      completion: { result = $0 }
    )

    XCTAssertEqual(writes, ["first", "second"])
    XCTAssertEqual(flushCount, 1)
    let error = result?.failureValue as? CookieBatchWriteError
    XCTAssertEqual(error?.index, 1)
    XCTAssertEqual(error?.cookieName, "second")
  }

  func testIgnoresDuplicateCallbackAndDoesNotFlushTwice() {
    var callback: ((Result<Void, Error>) -> Void)?
    var flushCount = 0
    var completionCount = 0

    CookieBatchWriteLogic.execute(
      items: [makeItems().first!],
      setter: { _, next in callback = next },
      flush: { completion in
        flushCount += 1
        completion(.success(()))
      },
      completion: { _ in completionCount += 1 }
    )

    callback?(.success(()))
    callback?(.failure(TestError.rejected))

    XCTAssertEqual(flushCount, 1)
    XCTAssertEqual(completionCount, 1)
  }

  func testEmptyBatchDoesNotWriteOrFlush() {
    var setterCalled = false
    var flushCount = 0
    var result: Result<Void, Error>?
    let emptyItems: [CookieBatchWriteItem<String>] = []

    CookieBatchWriteLogic.execute(
      items: emptyItems,
      setter: { _, _ in setterCalled = true },
      flush: { _ in flushCount += 1 },
      completion: { result = $0 }
    )

    XCTAssertFalse(setterCalled)
    XCTAssertEqual(flushCount, 0)
    XCTAssertNotNil(result?.successValue)
  }

  private func makeItems() -> [CookieBatchWriteItem<String>] {
    [
      CookieBatchWriteItem(index: 0, name: "first", value: "first"),
      CookieBatchWriteItem(index: 1, name: "second", value: "second"),
      CookieBatchWriteItem(index: 2, name: "third", value: "third"),
    ]
  }
}

private enum TestError: Error {
  case rejected
}

private extension Result where Failure == Error {
  var successValue: Success? {
    guard case let .success(value) = self else { return nil }
    return value
  }

  var failureValue: Failure? {
    guard case let .failure(error) = self else { return nil }
    return error
  }
}
