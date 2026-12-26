package com.preeternal.reactnativecookiemanager

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

class CookieReadLogicTest {
  @Test
  fun scopeUsesStoredDomainBeforeNormalization() {
    val cookies = parseCookieReadResult(CookieReadResult.Detailed(listOf(
      "sid=host; Domain=example.com; Path=/",
      "sid=shared; Domain=.example.com; Path=/"
    )))
    val filter = CookieFilter(domain = ".EXAMPLE.com")
    assertEquals(2, filterCookies(cookies, filter).size)
    assertTrue(CookieFilter(hostOnly = false).requiresDetailedAttributes)
    assertEquals("sid=host", cookieHeaderValue(filterCookies(cookies, filter.copy(hostOnly = true))))
    assertEquals("sid=shared", cookieHeaderValue(filterCookies(cookies, filter.copy(hostOnly = false))))
  }


  @Test
  fun returnsRawRequestCookieHeaderForUrl() {
    var requestedUrl: String? = null

    val result = readCookieHeader("https://example.com/account") { url ->
      requestedUrl = url
      "session=root; session=account; theme=dark"
    }

    assertEquals("https://example.com/account", requestedUrl)
    assertEquals("session=root; session=account; theme=dark", result)
  }

  @Test
  fun returnsEmptyHeaderWhenStoreHasNoMatchingCookies() {
    assertEquals("", readCookieHeader("https://example.com") { null })
  }

  @Test
  fun usesDetailedReaderWhenSupported() {
    var legacyReaderCalled = false

    val result = readCookieHeaders(
      supportsDetailedRead = true,
      detailedReader = { listOf("session=abc; domain=example.com; path=/") },
      legacyReader = {
        legacyReaderCalled = true
        "legacy=value"
      }
    )

    assertEquals(
      CookieReadResult.Detailed(listOf("session=abc; domain=example.com; path=/")),
      result
    )
    assertFalse(legacyReaderCalled)
  }

  @Test
  fun usesLegacyReaderWhenDetailedReadIsUnsupported() {
    var detailedReaderCalled = false

    val result = readCookieHeaders(
      supportsDetailedRead = false,
      detailedReader = {
        detailedReaderCalled = true
        emptyList()
      },
      legacyReader = { "session=abc; theme=dark" }
    )

    assertEquals(CookieReadResult.Legacy("session=abc; theme=dark"), result)
    assertFalse(detailedReaderCalled)
  }

  @Test
  fun keepsNameValueReadsAvailableWithoutGetCookieInfo() {
    val result = readCookieHeaders(
      supportsDetailedRead = false,
      detailedReader = { error("GET_COOKIE_INFO should not be called") },
      legacyReader = { "session=abc" }
    )

    val cookie = parseCookieReadResult(result).single()

    assertEquals("session", cookie.name)
    assertEquals("abc", cookie.value)
    assertNull(cookie.domain)
    assertNull(cookie.path)
    assertNull(cookie.expiresAt)
  }

  @Test
  fun fallsBackWhenWebViewRejectsDetailedRead() {
    val result = readCookieHeaders(
      supportsDetailedRead = true,
      detailedReader = { throw UnsupportedOperationException("Not supported") },
      legacyReader = { "session=abc" }
    )

    assertEquals(CookieReadResult.Legacy("session=abc"), result)
  }

  @Test
  fun doesNotFallbackWhenDetailedReadReturnsNoCookies() {
    var legacyReaderCalled = false

    val result = readCookieHeaders(
      supportsDetailedRead = true,
      detailedReader = { emptyList() },
      legacyReader = {
        legacyReaderCalled = true
        "legacy=value"
      }
    )

    assertEquals(CookieReadResult.Detailed(emptyList()), result)
    assertFalse(legacyReaderCalled)
  }

  @Test
  fun parsesDetailedCookieAttributes() {
    val parsedAt = 1_700_000_000_000L
    val result = CookieReadResult.Detailed(
      listOf(
        "session=abc; domain=.example.com; path=/account; max-age=3600; " +
          "secure; httponly; partitioned; samesite=lax"
      )
    )

    val cookies = parseCookieReadResult(result, parsedAt)

    assertEquals(1, cookies.size)
    assertEquals("session", cookies[0].name)
    assertEquals("abc", cookies[0].value)
    assertEquals(".example.com", cookies[0].domain)
    assertEquals("/account", cookies[0].path)
    assertEquals(parsedAt + 3_600_000L, cookies[0].expiresAt)
    assertTrue(cookies[0].secure)
    assertTrue(cookies[0].httpOnly)
    assertEquals("lax", cookies[0].sameSite)
  }

  @Test
  fun filtersDetailedCookiesByEveryProvidedField() {
    val cookies = parseCookieReadResult(
      CookieReadResult.Detailed(
        listOf(
          "session=account; domain=.Example.COM; path=/account; secure",
          "session=root; domain=example.com; path=/; secure",
          "session=plain; domain=example.com; path=/account"
        )
      )
    )

    val filtered = filterCookies(
      cookies,
      CookieFilter(
        name = "session",
        domain = "example.com",
        path = "/account",
        secure = true
      )
    )

    assertEquals(1, filtered.size)
    assertEquals("account", filtered.single().value)
  }

  @Test
  fun filtersLegacyReadsByNameOnly() {
    val cookies = parseCookieReadResult(CookieReadResult.Legacy("session=abc; theme=dark"))

    val filtered = filterCookies(cookies, CookieFilter(name = "session"))

    assertEquals(1, filtered.size)
    assertEquals("abc", filtered.single().value)
  }

  @Test
  fun preservesSecureFalseAsAnExactFilter() {
    val cookies = parseCookieReadResult(
      CookieReadResult.Detailed(
        listOf(
          "session=plain; domain=example.com; path=/",
          "session=secure; domain=example.com; path=/; secure"
        )
      )
    )

    val filtered = filterCookies(cookies, CookieFilter(secure = false))

    assertEquals(listOf("plain"), filtered.map { it.value })
  }

  @Test
  fun preservesRawValuesInNameFilteredHeadersOnBothProviders() {
    val pairs = listOf("session=\"a=b\"", "theme=dark", "session=", "session=\"\"")
    val results = listOf(
      CookieReadResult.Legacy(pairs.joinToString("; ")),
      CookieReadResult.Detailed(pairs.map { "$it; Domain=example.com; Path=/" })
    )

    for (result in results) {
      val cookies = parseCookieReadResult(result)
      assertEquals(
        "session=\"a=b\"; session=; session=\"\"",
        cookieHeaderValue(filterCookies(cookies, CookieFilter(name = "session")))
      )
      assertEquals(
        "",
        cookieHeaderValue(filterCookies(cookies, CookieFilter(name = "missing")))
      )
    }
  }

  @Test
  fun preservesQuotedValueWhenFilteringHeaderByPath() {
    val cookies = parseCookieReadResult(
      CookieReadResult.Detailed(
        listOf(
          "session=\"root\"; Domain=example.com; Path=/",
          "session=\"account\"; Domain=example.com; Path=/account"
        )
      )
    )

    assertEquals(
      "session=\"account\"",
      cookieHeaderValue(filterCookies(cookies, CookieFilter(path = "/account")))
    )
  }

  @Test
  fun convertsExpiresAttributeToAbsoluteTime() {
    val parsedAt = System.currentTimeMillis()
    val expectedExpiresAt = ((parsedAt + 3_600_000L) / 1000L) * 1000L
    val formatter = SimpleDateFormat("EEE, dd MMM yyyy HH:mm:ss zzz", Locale.US).apply {
      timeZone = TimeZone.getTimeZone("GMT")
    }
    val expires = formatter.format(Date(expectedExpiresAt))

    val cookie = parseCookieReadResult(
      CookieReadResult.Detailed(
        listOf("session=abc; domain=example.com; path=/; expires=$expires")
      ),
      parsedAt
    ).single()

    assertEquals(expectedExpiresAt, cookie.expiresAt)
  }

  @Test
  fun maxAgeTakesPrecedenceOverExpires() {
    val parsedAt = 1_700_000_000_000L
    val cookie = parseCookieReadResult(
      CookieReadResult.Detailed(
        listOf(
          "session=abc; domain=example.com; path=/; max-age=60; " +
            "expires=Wed, 09 Jun 2032 10:18:14 GMT"
        )
      ),
      parsedAt
    ).single()

    assertEquals(parsedAt + 60_000L, cookie.expiresAt)
  }

  @Test
  fun legacyHeaderKeepsPreviousNameValueOnlyBehavior() {
    val cookies = parseCookieReadResult(
      CookieReadResult.Legacy("session=abc; theme=dark")
    )

    assertEquals(listOf("session", "theme"), cookies.map { it.name })
    assertEquals(listOf("abc", "dark"), cookies.map { it.value })
    for (cookie in cookies) {
      assertNull(cookie.domain)
      assertNull(cookie.path)
      assertNull(cookie.expiresAt)
      assertFalse(cookie.secure)
      assertFalse(cookie.httpOnly)
      assertNull(cookie.sameSite)
    }
  }

  @Test
  fun preservesDetailedCookiesWithEmptyValues() {
    val cookies = parseCookieReadResult(
      CookieReadResult.Detailed(
        listOf(
          "empty=; domain=example.com; path=/",
          "session=abc; domain=example.com; path=/"
        )
      )
    )

    assertEquals(listOf("empty", "session"), cookies.map { it.name })
    assertEquals(listOf("", "abc"), cookies.map { it.value })
  }

  @Test
  fun preservesLegacyCookiesWithEmptyValues() {
    val cookies = parseCookieReadResult(
      CookieReadResult.Legacy("empty=; session=abc")
    )

    assertEquals(listOf("empty", "session"), cookies.map { it.name })
    assertEquals(listOf("", "abc"), cookies.map { it.value })
  }

  @Test
  fun normalizesSupportedSameSiteAndIgnoresUnknownValues() {
    assertEquals("none", parseSameSiteAttribute("session=abc; SameSite=None; Secure"))
    assertEquals("strict", parseSameSiteAttribute("session=abc; samesite=STRICT"))
    assertNull(parseSameSiteAttribute("session=abc; SameSite=Cross-Site"))
  }

  @Test
  fun preservesDuplicateCookieNamesForArraySerialization() {
    val detailedCookies = parseCookieReadResult(
      CookieReadResult.Detailed(
        listOf(
          "session=root; domain=example.com; path=/",
          "session=; domain=example.com; path=/account"
        )
      )
    )
    val legacyCookies = parseCookieReadResult(
      CookieReadResult.Legacy("session=root; session=")
    )

    assertEquals(listOf("root", ""), detailedCookies.map { it.value })
    assertEquals(listOf("/", "/account"), detailedCookies.map { it.path })
    assertEquals(listOf("root", ""), legacyCookies.map { it.value })
  }
}
