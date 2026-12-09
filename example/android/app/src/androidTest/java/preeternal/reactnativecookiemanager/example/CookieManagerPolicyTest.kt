@file:Suppress("DEPRECATION")

package preeternal.reactnativecookiemanager.example

import android.webkit.CookieManager
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.facebook.react.bridge.BridgeReactContext
import com.facebook.react.bridge.JavaOnlyMap
import com.facebook.react.bridge.JavaOnlyArray
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableMap
import com.preeternal.reactnativecookiemanager.CookieManagerModule
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class CookieManagerPolicyTest {
  private lateinit var cookieManager: CookieManager
  private lateinit var module: CookieManagerModule
  private var originalAcceptCookie = true

  @Before
  fun setUp() {
    val context = InstrumentationRegistry.getInstrumentation().targetContext
    cookieManager = CookieManager.getInstance()
    originalAcceptCookie = acceptCookie()
    setAcceptCookie(true)
    clearNativeStore()
    module = CookieManagerModule(BridgeReactContext(context))
  }

  @After
  fun tearDown() {
    setAcceptCookie(true)
    clearNativeStore()
    setAcceptCookie(originalAcceptCookie)
  }

  @Test
  fun batchPrevalidationRejectsInvalidMiddleItemWithoutWriting() {
    val seed = RecordingPromise()
    onMain { module.setCookie(TEST_URL, cookie("batch", "original"), false, true, null, seed) }
    assertEquals(true, seed.await())
    for (validate in listOf(true, false)) {
      val invalidCookies = listOf(
        cookie("invalid", "bad; Secure"),
        cookie("invalid", "value").apply { putDouble("path", 42.0) },
        cookie("invalid", "value").apply { putString("secure", "true") }
      )
      for (invalid in invalidCookies) {
        val rejected = RecordingPromise()
        onMain {
          module.setMany(
            TEST_URL,
            JavaOnlyArray.from(listOf(cookie("batch", "changed"), invalid, cookie("after", "value"))),
            false, validate, null, rejected
          )
        }
        assertTrue(rejected.awaitFailure().message?.contains("index 1") == true)
        val stored = readCookies()
        assertEquals("original", stored.getMap("batch")?.getString("value"))
        assertFalse(stored.hasKey("invalid"))
        assertFalse(stored.hasKey("after"))
      }
    }
  }

  @Test
  fun storeOperationsPreserveDisabledPolicyAndReportWriteResult() {
    val enabledWrite = RecordingPromise()
    onMain {
      module.setCookie(
        TEST_URL,
        cookie("enabled", "before-disable"),
        false,
        true,
        null,
        enabledWrite
      )
    }
    assertEquals(true, enabledWrite.await())
    assertEquals("before-disable", readCookies().getMap("enabled")?.getString("value"))
    assertTrue(acceptCookie())

    setAcceptCookie(false)

    assertEquals("before-disable", readCookies().getMap("enabled")?.getString("value"))
    assertFalse(acceptCookie())

    val disabledWrite = RecordingPromise()
    onMain {
      module.setCookie(
        TEST_URL,
        cookie("disabled", "stored-while-disabled"),
        false,
        true,
        null,
        disabledWrite
      )
    }
    assertEquals(true, disabledWrite.await())
    assertEquals("stored-while-disabled", readCookies().getMap("disabled")?.getString("value"))
    assertFalse(acceptCookie())

    val expire = RecordingPromise()
    onMain {
      module.setCookie(
        TEST_URL,
        cookie("disabled", "").apply { putDouble("maxAge", 0.0) },
        false,
        true,
        null,
        expire
      )
    }
    assertEquals(true, expire.await())
    assertFalse(readCookies().hasKey("disabled"))
    assertTrue(readCookies().hasKey("enabled"))
    assertFalse(acceptCookie())

    val rawWrite = RecordingPromise()
    onMain { module.setFromResponse(TEST_URL, "raw=stored; Path=/", null, rawWrite) }
    assertEquals(true, rawWrite.await())
    assertEquals("stored", readCookies().getMap("raw")?.getString("value"))
    assertFalse(acceptCookie())

    val rawExpire = RecordingPromise()
    onMain { module.setFromResponse(TEST_URL, "raw=; Path=/; Max-Age=0", null, rawExpire) }
    assertEquals(true, rawExpire.await())
    assertFalse(readCookies().hasKey("raw"))
    assertTrue(readCookies().hasKey("enabled"))
    assertFalse(acceptCookie())

    val clear = RecordingPromise()
    onMain { module.clearAll(false, null, clear) }
    assertEquals(true, clear.await())
    assertEquals(0, readCookies().toHashMap().size)
    assertFalse(acceptCookie())

    val flush = RecordingPromise()
    onMain { module.flush(null, flush) }
    assertEquals(true, flush.await())
    assertFalse(acceptCookie())

    setAcceptCookie(true)
    val allowedWrite = RecordingPromise()
    onMain {
      module.setCookie(
        TEST_URL,
        cookie("enabled-again", "accepted"),
        false,
        true,
        null,
        allowedWrite
      )
    }
    assertEquals(true, allowedWrite.await())
    assertEquals("accepted", readCookies().getMap("enabled-again")?.getString("value"))
    assertTrue(acceptCookie())
  }

  private fun readCookies(): ReadableMap {
    val promise = RecordingPromise()
    onMain { module.getCookies(TEST_URL, false, false, null, JavaOnlyMap(), promise) }
    return promise.await() as ReadableMap
  }

  private fun cookie(name: String, value: String) =
    JavaOnlyMap().apply {
      putString("name", name)
      putString("value", value)
      putString("path", "/")
    }

  private fun clearNativeStore() {
    val latch = CountDownLatch(1)
    onMain { cookieManager.removeAllCookies { latch.countDown() } }
    assertTrue(
      "Timed out while clearing the Android cookie store",
      latch.await(TIMEOUT_SECONDS, TimeUnit.SECONDS)
    )
    onMain { cookieManager.flush() }
  }

  private fun onMain(action: () -> Unit) {
    InstrumentationRegistry.getInstrumentation().runOnMainSync(action)
  }

  private fun setAcceptCookie(accept: Boolean) {
    onMain { cookieManager.setAcceptCookie(accept) }
  }

  private fun acceptCookie(): Boolean {
    var accepted = false
    onMain { accepted = cookieManager.acceptCookie() }
    return accepted
  }

  private class RecordingPromise : Promise {
    private val latch = CountDownLatch(1)
    @Volatile private var value: Any? = null
    @Volatile private var error: Throwable? = null

    override fun resolve(value: Any?) {
      this.value = value
      latch.countDown()
    }

    override fun reject(code: String?, message: String?) = reject(
      IllegalStateException("$code: $message")
    )

    override fun reject(code: String?, throwable: Throwable?) = reject(
      throwable ?: IllegalStateException(code ?: "Native promise rejected")
    )

    override fun reject(code: String?, message: String?, throwable: Throwable?) =
      reject(throwable ?: IllegalStateException("$code: $message"))

    override fun reject(throwable: Throwable) {
      error = throwable
      latch.countDown()
    }

    override fun reject(throwable: Throwable, userInfo: WritableMap) = reject(throwable)

    override fun reject(code: String?, userInfo: WritableMap) =
      reject(IllegalStateException(code ?: "Native promise rejected"))

    override fun reject(code: String?, throwable: Throwable?, userInfo: WritableMap) =
      reject(throwable ?: IllegalStateException(code ?: "Native promise rejected"))

    override fun reject(code: String?, message: String?, userInfo: WritableMap) =
      reject(IllegalStateException("$code: $message"))

    override fun reject(
      code: String?,
      message: String?,
      throwable: Throwable?,
      userInfo: WritableMap?
    ) = reject(throwable ?: IllegalStateException("$code: $message"))

    @Suppress("DEPRECATION", "OVERRIDE_DEPRECATION")
    override fun reject(message: String) = reject(IllegalStateException(message))

    fun await(): Any? {
      assertTrue(
        "Timed out while awaiting the native cookie operation",
        latch.await(TIMEOUT_SECONDS, TimeUnit.SECONDS)
      )
      error?.let { throw AssertionError("Native cookie operation failed", it) }
      return value
    }

    fun awaitFailure(): Throwable {
      assertTrue("Timed out awaiting native rejection", latch.await(TIMEOUT_SECONDS, TimeUnit.SECONDS))
      return requireNotNull(error) { "Expected native batch rejection" }
    }
  }

  private companion object {
    const val TEST_URL = "https://cookie-policy.example.com/"
    const val TIMEOUT_SECONDS = 10L
  }
}
