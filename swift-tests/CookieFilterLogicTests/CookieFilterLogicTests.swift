import Foundation
import XCTest
@testable import CookieFilterLogic

final class CookieFilterLogicTests: XCTestCase {
  func testScopeBeforeDomainNormalization() {
    let cookies = ["example.com", ".example.com"].map {
      makeCookie(name: "sid", domain: $0, path: "/", secure: false)
    }
    for hostOnly in [true, false] {
      let filter = CookieFilter(
        name: "sid", domain: ".EXAMPLE.COM", path: "/", secure: false, hostOnly: hostOnly
      )
      XCTAssertEqual(cookies.filter(filter.matches).map(\.domain), [hostOnly ? "example.com" : ".example.com"])
    }
  }

  func testMatchesOnlyTheProvidedFields() {
    let filter = CookieFilter(
      name: "session",
      domain: "example.com",
      path: "/account",
      secure: true,
      hostOnly: nil
    )

    XCTAssertTrue(
      filter.matches(
        makeCookie(
          name: "session",
          domain: ".example.com",
          path: "/account",
          secure: true
        )
      )
    )
    XCTAssertFalse(
      filter.matches(
        makeCookie(
          name: "session",
          domain: ".example.com",
          path: "/",
          secure: true
        )
      )
    )
    XCTAssertFalse(
      filter.matches(
        makeCookie(
          name: "session",
          domain: ".other.example.com",
          path: "/account",
          secure: true
        )
      )
    )
    XCTAssertFalse(
      filter.matches(
        makeCookie(
          name: "session",
          domain: ".example.com",
          path: "/account",
          secure: false
        )
      )
    )
  }

  func testOmittedFieldsMatchAnyValue() {
    let filter = CookieFilter(name: nil, domain: "example.com", path: nil, secure: nil, hostOnly: nil)

    XCTAssertTrue(
      filter.matches(
        makeCookie(
          name: "any-name",
          domain: ".example.com",
          path: "/anywhere",
          secure: true
        )
      )
    )
  }

  private func makeCookie(
    name: String,
    domain: String,
    path: String,
    secure: Bool
  ) -> HTTPCookie {
    var properties: [HTTPCookiePropertyKey: Any] = [
      .name: name,
      .value: "value",
      .domain: domain,
      .path: path,
    ]
    if secure {
      properties[.secure] = true
    }
    return HTTPCookie(properties: properties)!
  }
}
