package com.preeternal.reactnativecookiemanager

import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicReference

// Called on the network executor for both redirect and final responses.
internal fun awaitResponseCookieWrites(
  headers: List<String>,
  timeoutMillis: Long,
  dispatch: (() -> Unit) -> Unit,
  write: (String, (Boolean) -> Unit) -> Unit
) {
  if (headers.isEmpty()) return
  val pending = CountDownLatch(headers.size)
  val cancelled = AtomicBoolean(false)
  val failure = AtomicReference<Exception?>(null)
  try {
    dispatch {
      for (header in headers) {
        // The UI queue can resume after the network worker has timed out.
        // WebView cannot cancel writes it has already received.
        if (cancelled.get()) break
        try {
          write(header) { accepted ->
            if (!accepted) {
              failure.compareAndSet(null, IllegalStateException("WebView rejected a response cookie"))
            }
            pending.countDown()
          }
        } catch (error: Exception) {
          failure.compareAndSet(null, error)
          pending.countDown()
        }
      }
    }
    if (!pending.await(timeoutMillis, TimeUnit.MILLISECONDS)) {
      throw java.net.SocketTimeoutException("Timed out while storing response cookies")
    }
    failure.get()?.let { throw it }
  } catch (error: Exception) {
    cancelled.set(true)
    if (error is InterruptedException) Thread.currentThread().interrupt()
    throw CookieManagerException(
      CookieManagerErrorCode.STORAGE_ERROR,
      error.message ?: "Unable to store response cookies",
      error
    )
  }
}
