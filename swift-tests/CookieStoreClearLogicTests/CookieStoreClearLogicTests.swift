import XCTest
@testable import CookieStoreClearLogic

final class CookieStoreClearLogicTests: XCTestCase {
  func testClearAllStoresWaitsForWebKitAfterClearingFoundation() {
    var events: [String] = []
    var webKitCompletion: ((Result<Void, Error>) -> Void)?

    CookieStoreClearLogic.clearAllStores(
      clearFoundation: {
        events.append("foundation")
      },
      clearWebKit: { completion in
        events.append("webKitStarted")
        webKitCompletion = completion
      },
      completion: { result in
        if case .success = result {
          events.append("completed")
        }
      }
    )

    XCTAssertEqual(events, ["foundation", "webKitStarted"])
    XCTAssertNotNil(webKitCompletion)

    webKitCompletion?(.success(()))
    XCTAssertEqual(events, ["foundation", "webKitStarted", "completed"])
  }
}
