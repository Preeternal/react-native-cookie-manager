package com.preeternal.reactnativecookiemanager

import org.junit.Assert.assertEquals
import org.junit.Assert.assertThrows
import org.junit.Test

class CookieCopyLogicTest {
  private val host = "example.com"
  private val hostCookie = "__Host-id=\"a=b\"; domain=example.com; path=/; secure; httponly; samesite=strict"
  private val shared = "id=; domain=.example.com; path=/account; expires=Tue, 01 Jan 2030 00:00:00 GMT"

  @Test
  fun preservesAbsoluteExpiryAndQuotedValuesWithoutBroadeningHostScope() {
    val items = prepareCookieCopy(host, listOf(hostCookie, shared), null)
    assertEquals("__Host-id=\"a=b\"; path=/; secure; httponly; samesite=strict", items[0].header)
    assertEquals(shared, items[1].header)
  }

  @Test
  fun appliesEveryFilterBeforePreparingWrites() {
    val selection = CookieFilter(name = "id", domain = "EXAMPLE.COM", path = "/account",
      secure = false, hostOnly = false)
    val headers = listOf(hostCookie, shared, "id=a; domain=example.com; path=/account",
      "id=b; domain=.example.com; path=/", "id=c; domain=.example.com; path=/account; secure")
    assertEquals(shared, prepareCookieCopy(host, headers, selection).single().header)
    assertEquals(emptyList<CookieBatchWriteItem>(), prepareCookieCopy(host, headers, CookieFilter(name = "absent")))
  }

  @Test
  fun rejectsUnsafeCopiesBeforeWriting() {
    for (header in listOf(
      "id=a; path=/",
      "id=a; domain=example.com",
      "id=a; domain=other.example.com; path=/",
      "id=a; domain=example.com; path=/; Partitioned; Secure",
      "id=a; domain=example.com; path=/; Max-Age=42",
      "id=a; domain=example.com; path=/; DOMAIN=.example.com"
    )) {
      val error = assertThrows(CookieManagerException::class.java) {
        prepareCookieCopy(host, listOf(hostCookie, header), null)
      }
      assertEquals(CookieManagerErrorCode.NOT_SUPPORTED, error.code)
    }
  }
}
