package com.preeternal.reactnativecookiemanager

internal data class CookieBatchWriteItem(
  val index: Int,
  val name: String,
  val header: String
)

internal class CookieBatchWriteException(
  val index: Int,
  val cookieName: String,
  detail: String,
  operation: String
) : Exception(
  "$operation failed at cookie index $index name '$cookieName'; " +
    "earlier cookies may already be stored: $detail"
)

/**
 * Executes prepared writes in order and flushes exactly once after the batch
 * has either succeeded or observed a write failure.
 */
internal fun executeCookieBatch(
  items: List<CookieBatchWriteItem>,
  operation: String = "setMany",
  setter: (String, (Boolean) -> Unit) -> Unit,
  flush: ((Result<Unit>) -> Unit) -> Unit,
  completion: (Result<Unit>) -> Unit
) {
  if (items.isEmpty()) {
    completion(Result.success(Unit))
    return
  }

  var settled = false
  var flushStarted = false

  fun finishAfterFlush(result: Result<Unit>) {
    if (flushStarted) {
      return
    }
    flushStarted = true
    try {
      flush flushCallback@{ flushResult ->
        if (settled) {
          return@flushCallback
        }
        settled = true
        completion(
          flushResult.fold(
            onSuccess = { result },
            onFailure = { Result.failure(it) }
          )
        )
      }
    } catch (error: Throwable) {
      settled = true
      completion(Result.failure(error))
    }
  }

  fun fail(item: CookieBatchWriteItem, detail: String) {
    if (settled) {
      return
    }
    finishAfterFlush(
      Result.failure(CookieBatchWriteException(item.index, item.name, detail, operation))
    )
  }

  var position = 0
  var draining = false
  var waiting = false
  fun drain() {
    if (draining) return
    draining = true
    try {
      while (!waiting && !flushStarted) {
        if (position == items.size) {
          finishAfterFlush(Result.success(Unit))
          return
        }
        val item = items[position]
        var callbackSettled = false
        waiting = true
        try {
          setter(item.header) setterCallback@{ accepted ->
            if (callbackSettled || flushStarted) return@setterCallback
            callbackSettled = true
            waiting = false
            if (accepted) {
              position += 1
              drain()
            } else {
              fail(item, "native callback rejected the cookie")
            }
          }
        } catch (error: Throwable) {
          if (!callbackSettled) {
            callbackSettled = true
            fail(item, error.message ?: "native setter failed")
          }
        }
      }
    } finally {
      draining = false
    }
  }

  drain()
}
