package com.preeternal.reactnativecookiemanager

import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

// A timeout may cancel queued work, but cannot report failure while a native
// deletion is already running. In that case its actual result must be returned.
internal fun <T> awaitProfileOperation(
  timeoutMilliseconds: Long,
  dispatch: (() -> Unit) -> Unit,
  action: () -> T
): T {
  val state = AtomicReference(ProfileOperationState.PENDING)
  val completed = CountDownLatch(1)
  val result = AtomicReference<Result<T>?>(null)

  dispatch {
    if (state.compareAndSet(ProfileOperationState.PENDING, ProfileOperationState.RUNNING)) {
      try {
        result.set(runCatching(action))
      } finally {
        completed.countDown()
      }
    }
  }

  if (!completed.await(timeoutMilliseconds, TimeUnit.MILLISECONDS)) {
    if (state.compareAndSet(ProfileOperationState.PENDING, ProfileOperationState.CANCELLED)) {
      throw CookieManagerException(
        CookieManagerErrorCode.STORAGE_ERROR,
        "Timed out before accessing the Android WebView profile store; queued operation cancelled"
      )
    }
    completed.await()
  }

  return checkNotNull(result.get()).getOrThrow()
}

private enum class ProfileOperationState { PENDING, RUNNING, CANCELLED }
