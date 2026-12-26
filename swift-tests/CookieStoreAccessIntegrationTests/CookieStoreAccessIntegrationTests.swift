import Foundation
import XCTest
@testable import CookieStoreAccess

final class CookieStoreAccessIntegrationTests: XCTestCase {
  func testCopySessionCookieBetweenNativeStores() async throws {
    for source in [CookieStoreKind.foundation, .webKit] {
      let destination: CookieStoreKind = source == .foundation ? .webKit : .foundation
      let host = UUID().uuidString.lowercased() + ".cookie-manager.invalid"
      let url = URL(string: "https://\(host)/account/profile")!
      let cookie = try XCTUnwrap(HTTPCookie.cookies(
        withResponseHeaderFields: [
          "Set-Cookie": "sid=test; Path=/account; Secure; HttpOnly; SameSite=Strict"
        ],
        for: url
      ).first)
      await set(cookie, in: source)
      let candidates = await load(for: url, from: source, matchURL: true)
      let session = try XCTUnwrap(candidates.first { $0.name == "sid" })
      await set(session, in: destination)
      let copied = await load(for: url, from: destination, matchURL: true)
      let result = try XCTUnwrap(copied.first { $0.name == "sid" })
      XCTAssertEqual(result.value, "test")
      XCTAssertEqual(result.domain, host)
      XCTAssertEqual(result.path, "/account")
      XCTAssertTrue(result.isSecure)
      XCTAssertTrue(result.isHTTPOnly)
      XCTAssertTrue(result.isSessionOnly)
      XCTAssertEqual(result.sameSitePolicy?.rawValue.lowercased(), "strict")
      await delete(result, from: destination)
      let remaining = await load(for: url, from: source, matchURL: true)
      XCTAssertTrue(remaining.contains { $0.name == "sid" })
      await delete(session, from: source)
    }
  }

  func testFoundationRoundTripPreservesDuplicateNamesAndWaitsForDeletion() async {
    await assertRoundTrip(in: .foundation)
  }

  func testWebKitRoundTripPreservesDuplicateNamesAndWaitsForDeletion() async {
    await assertRoundTrip(in: .webKit)
  }

  func testFoundationRoundTripPreservesModernAttributes() async {
    await assertModernAttributesRoundTrip(in: .foundation)
  }

  func testWebKitRoundTripPreservesModernAttributes() async {
    await assertModernAttributesRoundTrip(in: .webKit)
  }

  func testWebKitURLMatchFiltersCookiesForTheRequestURL() async {
    let identifier = UUID().uuidString.lowercased()
    let host = identifier + ".cookie-manager.invalid"
    let url = URL(string: "https://" + host + "/account/profile")!
    let suffix = identifier.replacingOccurrences(of: "-", with: "")
    let rootName = "cookie_manager_root_" + suffix
    let accountName = "cookie_manager_account_" + suffix
    let adminName = "cookie_manager_admin_" + suffix

    for cookie in [
      makeCookie(name: rootName, value: "root", domain: host, path: "/"),
      makeCookie(name: accountName, value: "account", domain: host, path: "/account"),
      makeCookie(name: adminName, value: "admin", domain: host, path: "/admin"),
    ] {
      await set(cookie, in: .webKit)
    }

    let matching = await load(for: url, from: .webKit, matchURL: true)
    XCTAssertEqual(Set(matching.map(\.name)), Set([rootName, accountName]))

    await clearAll(from: .webKit)
  }

  func testFoundationMaxAgeZeroExpiresExistingCookie() async {
    await assertMaxAgeZeroExpiresExistingCookie(in: .foundation)
  }

  func testWebKitMaxAgeZeroExpiresExistingCookie() async {
    await assertMaxAgeZeroExpiresExistingCookie(in: .webKit)
  }

  func testClearAllTargetsSelectedStoreAndWaitsForCompletion() async {
    let identifier = UUID().uuidString.lowercased()
    let name = "cookie_manager_\(identifier.replacingOccurrences(of: "-", with: ""))"
    let host = "\(identifier).cookie-manager.invalid"
    let url = URL(string: "https://\(host)/")!

    await set(
      makeCookie(name: name, value: "foundation", domain: host, path: "/"),
      in: .foundation
    )
    await set(
      makeCookie(name: name, value: "webKit", domain: host, path: "/"),
      in: .webKit
    )

    await clearAll(from: .foundation)
    let foundationAfterClear = await load(for: url, from: .foundation)
    let webKitBeforeClear = await load(for: url, from: .webKit)
    XCTAssertTrue(foundationAfterClear.filter { $0.name == name }.isEmpty)
    XCTAssertEqual(webKitBeforeClear.first { $0.name == name }?.value, "webKit")

    await clearAll(from: .webKit)
    let webKitAfterClear = await load(for: url, from: .webKit)
    XCTAssertTrue(webKitAfterClear.filter { $0.name == name }.isEmpty)
  }

  func testWebKitCallbackTimeoutSettlesOnceAndIgnoresLateCallback() async {
    let completed = expectation(description: "timeout completion")
    var lateCallback: (@MainActor @Sendable (Int) -> Void)?
    var results: [Result<Int, Error>] = []

    CookieStoreCallback.settle(
      "testCookie",
      timeout: 0.01,
      start: { callback in
        lateCallback = callback
      },
      completion: { result in
        results.append(result)
        completed.fulfill()
      }
    )

    await fulfillment(of: [completed], timeout: 1)
    await lateCallback?(42)
    await Task.yield()

    XCTAssertEqual(results.count, 1)
    guard case let .failure(error) = results.first else {
      return XCTFail("Expected a timeout failure")
    }
    guard let timeoutError = error as? CookieStoreAccessError else {
      return XCTFail("Expected CookieStoreAccessError, got \(error)")
    }
    XCTAssertEqual(
      timeoutError.errorDescription,
      "WebKit did not answer testCookie within 1 s"
    )
  }

  private func assertRoundTrip(in store: CookieStoreKind) async {
    let identifier = UUID().uuidString.lowercased()
    let name = "cookie_manager_\(identifier.replacingOccurrences(of: "-", with: ""))"
    let host = "\(identifier).cookie-manager.invalid"
    let url = URL(string: "https://\(host)/account/profile")!
    let cookies = [
      makeCookie(name: name, value: "root", domain: host, path: "/"),
      makeCookie(name: name, value: "account", domain: host, path: "/account"),
    ]

    for cookie in cookies {
      await set(cookie, in: store)
    }

    let stored = await load(for: url, from: store).filter { $0.name == name }
    XCTAssertEqual(Set(stored.map(\.value)), Set(["root", "account"]))
    XCTAssertEqual(Set(stored.map(\.path)), Set(["/", "/account"]))

    for cookie in stored {
      await delete(cookie, from: store)
    }

    let remaining = await load(for: url, from: store).filter { $0.name == name }
    XCTAssertTrue(remaining.isEmpty)
    await clearAll(from: store)
  }

  private func assertModernAttributesRoundTrip(in store: CookieStoreKind) async {
    let identifier = UUID().uuidString.lowercased()
    let name = "cookie_manager_\(identifier.replacingOccurrences(of: "-", with: ""))"
    let host = "\(identifier).cookie-manager.invalid"
    let url = URL(string: "https://\(host)/")!
    let cookie = HTTPCookie(properties: [
      .name: name,
      .value: "modern",
      .domain: host,
      .path: "/",
      .secure: true,
      .maximumAge: "3600",
      .sameSitePolicy: "strict",
    ])!

    await set(cookie, in: store)

    let stored = await load(for: url, from: store).first { $0.name == name }
    XCTAssertEqual(stored?.sameSitePolicy?.rawValue, "strict")
    XCTAssertGreaterThan(stored?.expiresDate ?? .distantPast, Date())

    if let stored {
      await delete(stored, from: store)
    }
    await clearAll(from: store)
  }

  private func assertMaxAgeZeroExpiresExistingCookie(in store: CookieStoreKind) async {
    let identifier = UUID().uuidString.lowercased()
    let name = "cookie_manager_\(identifier.replacingOccurrences(of: "-", with: ""))"
    let host = "\(identifier).cookie-manager.invalid"
    let url = URL(string: "https://\(host)/")!

    await set(makeCookie(name: name, value: "active", domain: host, path: "/"), in: store)
    let expiredCookie = HTTPCookie(properties: [
      .name: name,
      .value: "expired",
      .domain: host,
      .path: "/",
      .maximumAge: "0",
    ])!
    await set(expiredCookie, in: store)

    let remaining = await load(for: url, from: store).filter { $0.name == name }
    XCTAssertTrue(remaining.isEmpty)
    await clearAll(from: store)
  }

  private func makeCookie(
    name: String,
    value: String,
    domain: String,
    path: String
  ) -> HTTPCookie {
    HTTPCookie(properties: [
      .name: name,
      .value: value,
      .domain: domain,
      .path: path,
      .secure: true,
    ])!
  }

  private func set(_ cookie: HTTPCookie, in store: CookieStoreKind) async {
    let result = await withCheckedContinuation { continuation in
      CookieStoreAccess.set(cookie, in: store) { result in
        continuation.resume(returning: result)
      }
    }
    if case let .failure(error) = result {
      XCTFail("Cookie set failed: \(error.localizedDescription)")
    }
  }

  private func load(
    for url: URL,
    from store: CookieStoreKind,
    matchURL: Bool = false
  ) async -> [HTTPCookie] {
    let result: Result<[HTTPCookie], Error> = await withCheckedContinuation { continuation in
      CookieStoreAccess.load(
        for: url,
        from: store,
        domainMatches: { originDomain, cookieDomain in
          originDomain.caseInsensitiveCompare(cookieDomain) == .orderedSame
        },
        matchURL: matchURL
      ) { result in
        continuation.resume(returning: result)
      }
    }
    switch result {
    case let .success(cookies):
      return cookies
    case let .failure(error):
      XCTFail("Cookie load failed: \(error.localizedDescription)")
      return []
    }
  }

  private func delete(_ cookie: HTTPCookie, from store: CookieStoreKind) async {
    let result = await withCheckedContinuation { continuation in
      CookieStoreAccess.delete(cookie, from: store) { result in
        continuation.resume(returning: result)
      }
    }
    if case let .failure(error) = result {
      XCTFail("Cookie deletion failed: \(error.localizedDescription)")
    }
  }

  private func clearAll(from store: CookieStoreKind) async {
    let result = await withCheckedContinuation { continuation in
      CookieStoreAccess.clearAll(from: store) { result in
        continuation.resume(returning: result)
      }
    }
    if case let .failure(error) = result {
      XCTFail("Cookie cleanup failed: \(error.localizedDescription)")
    }
  }
}
