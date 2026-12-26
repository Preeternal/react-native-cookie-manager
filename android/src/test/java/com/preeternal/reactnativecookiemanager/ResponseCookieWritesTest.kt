package com.preeternal.reactnativecookiemanager

import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class ResponseCookieWritesTest {
  @Test fun timedOutQueuedResponseNeverStartsWriting() {
    lateinit var queued: () -> Unit
    val written = mutableListOf<String>()
    val error = assertThrows(CookieManagerException::class.java) {
      awaitResponseCookieWrites(listOf("a=b", "c=d"), 0, { queued = it }) { header, done ->
        written.add(header)
        done(true)
      }
    }
    assertEquals(CookieManagerErrorCode.STORAGE_ERROR, error.code)
    queued()
    assertTrue(written.isEmpty())
  }

  @Test fun timeoutStopsRemainingWritesEvenIfFirstCallbackArrivesLate() {
    val ui = Executors.newSingleThreadExecutor()
    val started = CountDownLatch(1)
    val resume = CountDownLatch(1)
    val written = mutableListOf<String>()
    try {
      val error = assertThrows(CookieManagerException::class.java) {
        awaitResponseCookieWrites(listOf("a=b", "c=d"), 0, { task ->
          ui.execute(task)
          assertTrue(started.await(5, TimeUnit.SECONDS))
        }) { header, done ->
          written.add(header)
          started.countDown()
          check(resume.await(5, TimeUnit.SECONDS))
          done(true)
        }
      }
      assertEquals(CookieManagerErrorCode.STORAGE_ERROR, error.code)
      resume.countDown()
      ui.shutdown()
      assertTrue(ui.awaitTermination(5, TimeUnit.SECONDS))
      assertEquals(listOf("a=b"), written)
    } finally {
      resume.countDown()
      ui.shutdownNow()
    }
  }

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
