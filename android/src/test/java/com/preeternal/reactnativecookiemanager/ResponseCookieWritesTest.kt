package com.preeternal.reactnativecookiemanager

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Test

class ResponseCookieWritesTest {
  @Test fun rejectedCookieFailsEvenWhenAnotherWriteSucceeds() {
    val written = mutableListOf<String>()
    val error = assertThrows(CookieManagerException::class.java) {
      awaitResponseCookieWrites(listOf("sid=secret", "a=b"), 100, { it() }) { header, done ->
        written.add(header)
        done(header == "a=b")
      }
    }
    assertEquals(2, written.size)
    assertEquals("storage_error", cookieManagerErrorCode(error, CookieManagerErrorCode.NETWORK_ERROR))
    assertFalse(error.message.orEmpty().contains("secret"))
  }

  @Test fun acceptsOutOfOrderCallbacks() {
    val callbacks = mutableListOf<(Boolean) -> Unit>()
    awaitResponseCookieWrites(listOf("a=b", "c=d"), 100, { task ->
      task()
      callbacks.reversed().forEach { it(true) }
    }) { _, done -> callbacks.add(done) }
    assertEquals(2, callbacks.size)
  }

  @Test fun emptyResponseSkipsDispatch() {
    awaitResponseCookieWrites(emptyList(), 0, { error("unexpected dispatch") }) { _, _ -> error("write") }
  }

  @Test fun storageExceptionAndMissingCallbackAreStorageFailures() {
    for (throws in listOf(true, false)) {
      val error = assertThrows(CookieManagerException::class.java) {
        awaitResponseCookieWrites(listOf("a=b"), 0, { it() }) { _, _ ->
          if (throws) error("write failed")
        }
      }
      assertEquals(CookieManagerErrorCode.STORAGE_ERROR, error.code)
    }
  }
}
