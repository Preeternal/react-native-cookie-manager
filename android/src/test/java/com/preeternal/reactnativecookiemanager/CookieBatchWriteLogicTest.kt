package com.preeternal.reactnativecookiemanager

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class CookieBatchWriteLogicTest {
  @Test
  fun largeSynchronousBatchUsesBoundedStack() {
    val items = (0 until 20_000).map { CookieBatchWriteItem(it, "cookie", "$it") }
    val writes = mutableListOf<String>()
    var result: Result<Unit>? = null
    executeCookieBatch(
      items,
      setter = { value, done -> writes += value; done(true) },
      flush = { done -> done(Result.success(Unit)) },
      completion = { result = it }
    )
    assertEquals(items.map { it.header }, writes)
    assertTrue(result?.isSuccess == true)
  }

  @Test
  fun waitsForEachWriteAndFlushBeforeCompleting() {
    val writes = mutableListOf<String>()
    val callbacks = mutableListOf<(Boolean) -> Unit>()
    var flushCallback: ((Result<Unit>) -> Unit)? = null
    var completionCount = 0
    executeCookieBatch(
      items(),
      setter = { value, done -> writes += value; callbacks += done },
      flush = { flushCallback = it },
      completion = { completionCount += 1 }
    )
    assertEquals(listOf("first"), writes)
    assertEquals(null, flushCallback)
    callbacks[0](true)
    assertEquals(listOf("first", "second"), writes)
    callbacks[0](true)
    assertEquals(2, callbacks.size)
    callbacks[1](true)
    assertEquals(listOf("first", "second", "third"), writes)
    assertEquals(null, flushCallback)
    callbacks[2](true)
    assertTrue(flushCallback != null)
    assertEquals(0, completionCount)
    flushCallback?.invoke(Result.success(Unit))
    flushCallback?.invoke(Result.success(Unit))
    assertEquals(1, completionCount)
  }

  @Test
  fun partialFailureWaitsForFlushAndNeverStartsNextWrite() {
    val callbacks = mutableListOf<(Boolean) -> Unit>()
    var flushCallback: ((Result<Unit>) -> Unit)? = null
    var result: Result<Unit>? = null
    executeCookieBatch(
      items(),
      setter = { _, done -> callbacks += done },
      flush = { flushCallback = it },
      completion = { result = it }
    )
    callbacks[0](true)
    callbacks[1](false)
    callbacks[1](true)
    assertEquals(2, callbacks.size)
    assertEquals(null, result)
    flushCallback?.invoke(Result.success(Unit))
    assertEquals(1, (result?.exceptionOrNull() as? CookieBatchWriteException)?.index)
  }

  @Test
  fun flushFailureRejectsSuccessfulWrites() {
    var result: Result<Unit>? = null
    executeCookieBatch(
      items(),
      setter = { _, done -> done(true) },
      flush = { done -> done(Result.failure(IllegalStateException("flush failed"))) },
      completion = { result = it }
    )
    assertTrue(result?.isFailure == true)
  }

  @Test
  fun writesInOrderAndFlushesOnceAfterSuccess() {
    val items = items()
    val writes = mutableListOf<String>()
    var flushCount = 0
    var result: Result<Unit>? = null

    executeCookieBatch(
      items = items,
      setter = { header, callback ->
        writes += header
        callback(true)
      },
      flush = { callback ->
        flushCount += 1
        callback(Result.success(Unit))
      },
      completion = { result = it }
    )

    assertEquals(items.map { it.header }, writes)
    assertEquals(1, flushCount)
    assertTrue(result?.isSuccess == true)
  }

  @Test
  fun stopsAtRejectedCallbackFlushesOnceAndReportsItem() {
    val items = items()
    val writes = mutableListOf<String>()
    var flushCount = 0
    var result: Result<Unit>? = null

    executeCookieBatch(
      items = items,
      setter = { header, callback ->
        writes += header
        callback(header != "second")
      },
      flush = { callback ->
        flushCount += 1
        callback(Result.success(Unit))
      },
      completion = { result = it }
    )

    assertEquals(listOf("first", "second"), writes)
    assertEquals(1, flushCount)
    val error = result?.exceptionOrNull()
    assertTrue(error is CookieBatchWriteException)
    assertTrue(error?.message?.contains("index 1") == true)
    assertTrue(error?.message?.contains("second") == true)
  }

  @Test
  fun ignoresDuplicateCallbackAndDoesNotFlushTwice() {
    var callback: ((Boolean) -> Unit)? = null
    var flushCount = 0
    var completionCount = 0

    executeCookieBatch(
      items = listOf(items().first()),
      setter = { _, next -> callback = next },
      flush = { next ->
        flushCount += 1
        next(Result.success(Unit))
      },
      completion = { completionCount += 1 }
    )

    callback?.invoke(true)
    callback?.invoke(false)

    assertEquals(1, flushCount)
    assertEquals(1, completionCount)
  }

  @Test
  fun emptyBatchDoesNotWriteOrFlush() {
    var setterCalled = false
    var flushCount = 0
    var result: Result<Unit>? = null

    executeCookieBatch(
      items = emptyList(),
      setter = { _, _ -> setterCalled = true },
      flush = { flushCount += 1 },
      completion = { result = it }
    )

    assertFalse(setterCalled)
    assertEquals(0, flushCount)
    assertTrue(result?.isSuccess == true)
  }

  private fun items() = listOf(
    CookieBatchWriteItem(0, "first", "first"),
    CookieBatchWriteItem(1, "second", "second"),
    CookieBatchWriteItem(2, "third", "third")
  )
}
