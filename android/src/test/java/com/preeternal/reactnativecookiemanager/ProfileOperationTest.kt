package com.preeternal.reactnativecookiemanager

import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertSame
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test

class ProfileOperationTest {
  @Test
  fun timedOutQueuedDeletionNeverRunsLater() {
    var queued: (() -> Unit)? = null
    var deleted = false
    val error = assertThrows(CookieManagerException::class.java) {
      awaitProfileOperation(0, { queued = it }) { deleted = true }
    }
    assertEquals(CookieManagerErrorCode.STORAGE_ERROR, error.code)
    checkNotNull(queued).invoke()
    assertFalse(deleted)
  }

  @Test
  fun returnsCompletedResultAndPropagatesNativeFailure() {
    assertEquals(true, awaitProfileOperation(0, { it() }) { true })
    val failure = IllegalStateException("Profile is loaded")
    val thrown = assertThrows(IllegalStateException::class.java) {
      awaitProfileOperation(0, { it() }) { throw failure }
    }
    assertSame(failure, thrown)
  }

  @Test
  fun alreadyStartedDeletionReturnsActualResultInsteadOfTimingOut() {
    val worker = Executors.newSingleThreadExecutor()
    val ui = Executors.newSingleThreadExecutor()
    val started = CountDownLatch(1)
    val release = CountDownLatch(1)
    try {
      val result = worker.submit<Boolean> {
        awaitProfileOperation(0, { action ->
          ui.execute(action)
          check(started.await(5, TimeUnit.SECONDS))
        }) {
          started.countDown()
          check(release.await(5, TimeUnit.SECONDS))
          true
        }
      }
      assertTrue(started.await(5, TimeUnit.SECONDS))
      assertFalse(result.isDone)
      release.countDown()
      assertTrue(result.get(5, TimeUnit.SECONDS))
    } finally {
      release.countDown()
      worker.shutdownNow()
      ui.shutdownNow()
    }
  }
}
