@file:Suppress("DEPRECATION")

package preeternal.reactnativecookiemanager.example

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import androidx.webkit.WebViewFeature
import com.facebook.react.bridge.BridgeReactContext
import com.facebook.react.bridge.JavaOnlyMap
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableMap
import com.preeternal.reactnativecookiemanager.CookieManagerModule
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class CookieManagerProfileTest {
  private lateinit var module: CookieManagerModule

  @Before
  fun setUp() {
    assumeTrue(
      "The Android System WebView does not support MULTI_PROFILE",
      WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)
    )
    val context = InstrumentationRegistry.getInstrumentation().targetContext
    module = CookieManagerModule(BridgeReactContext(context))
  }

  @Test
  fun copyPreservesHostOnlyScopeOnWebView() {
    assumeTrue(WebViewFeature.isFeatureSupported(WebViewFeature.GET_COOKIE_INFO))
    val profile = "scope-" + System.nanoTime()
    val name = "scope_" + System.nanoTime()
    val write = RecordingPromise()
    onMain {
      module.setFromResponse(TEST_URL, "$name=only; Path=/; Secure; HttpOnly; SameSite=Strict", null, write)
    }
    assertEquals(true, write.await())
    val result = RecordingPromise()
    onMain {
      module.copyCookies(TEST_URL, "", profile,
        JavaOnlyMap.of("name", name, "hostOnly", true, "secure", true), result)
    }
    assertEquals(1, (result.await() as Number).toInt())
    val copied = getCookies(profile).getMap(name)!!
    assertEquals("only", copied.getString("value"))
    assertTrue(copied.getBoolean("httpOnly"))
    assertTrue(copied.getBoolean("secure"))
    assertEquals("strict", copied.getString("sameSite"))
    val child = RecordingPromise()
    onMain {
      module.getCookies("https://child.cookie-profile.example.com/", false, false, profile, JavaOnlyMap(), child)
    }
    assertFalse((child.await() as ReadableMap).hasKey(name))
  }

  @Test
  fun copiesSelectedCookiesBetweenDefaultAndNamedProfiles() {
    assumeTrue(WebViewFeature.isFeatureSupported(WebViewFeature.GET_COOKIE_INFO))
    val a = "copy-a-" + System.nanoTime()
    val b = "copy-b-" + System.nanoTime()
    val name = "copy_" + System.nanoTime()
    fun copy(from: String, to: String, key: String): Int {
      val result = RecordingPromise()
      onMain { module.copyCookies(TEST_URL, from, to, JavaOnlyMap.of("name", key), result) }
      return (result.await() as Number).toInt()
    }
    setCookie(null, name, "original")
    setCookie(null, name + "_ignored", "skip")
    assertEquals(1, copy("", a, name))
    assertCookieAbsent(a, name + "_ignored")
    assertCookieValue(a, name, "original")
    assertEquals(1, copy(a, b, name))
    assertCookieValue(b, name, "original")
    setCookie(b, name, "changed")
    assertEquals(1, copy(b, "", name))
    assertCookieValue(null, name, "changed")
    assertCookieValue(a, name, "original")
    assertEquals(0, copy(a, "", name + "_missing"))
  }

  @Test
  fun namedProfilesAreIsolatedAndClearAllStoresCleansEveryProfile() {
    val suffix = System.nanoTime()
    val profileA = "ci-profile-a-$suffix"
    val profileB = "ci-profile-b-$suffix"

    clearAllStores()
    setCookie(null, "default", "default")
    setCookie(profileA, "profile_a", "a")
    setCookie(profileB, "profile_b", "b")

    assertCookieValue(null, "default", "default")
    assertCookieValue(profileA, "profile_a", "a")
    assertCookieValue(profileB, "profile_b", "b")
    assertCookieAbsent(null, "profile_a")
    assertCookieAbsent(null, "profile_b")

    val clearProfile = RecordingPromise()
    onMain { module.clearAll(false, profileA, clearProfile) }
    assertEquals(true, clearProfile.await())
    assertCookieAbsent(profileA, "profile_a")
    assertCookieValue(profileB, "profile_b", "b")
    assertCookieValue(null, "default", "default")

    clearAllStores()
    assertCookieAbsent(null, "default")
    assertCookieAbsent(profileA, "profile_a")
    assertCookieAbsent(profileB, "profile_b")

    val deletion = RecordingPromise()
    onMain { module.deleteAllProfiles(deletion) }
    val result = deletion.await() as ReadableMap
    val deleted = result.getArray("deleted")
    val failed = result.getArray("failed")
    assertNotNull(deleted)
    assertNotNull(failed)
    assertFalse(containsString(deleted, "Default"))
    assertFalse(containsProfile(failed, "Default"))
    for (profile in listOf(profileA, profileB)) {
      val successes = (0 until deleted!!.size()).count { deleted.getString(it) == profile }
      val failures = (0 until failed!!.size()).count {
        failed.getMap(it)?.getString("profile") == profile
      }
      assertEquals("Each profile must have exactly one result: $profile", 1, successes + failures)
    }
    for (index in 0 until failed!!.size()) {
      val failure = failed.getMap(index)!!
      assertFalse(failure.getString("code").isNullOrBlank())
      assertFalse(failure.getString("message").isNullOrBlank())
    }
  }

  private fun clearAllStores() {
    val promise = RecordingPromise()
    onMain { module.clearAllStores(promise) }
    assertEquals(true, promise.await())
  }

  private fun setCookie(profile: String?, name: String, value: String) {
    val promise = RecordingPromise()
    onMain {
      module.setCookie(
        TEST_URL,
        cookie(name, value),
        false,
        true,
        profile,
        promise
      )
    }
    assertEquals(true, promise.await())
  }

  private fun assertCookieValue(profile: String?, name: String, value: String) {
    val cookies = getCookies(profile)
    assertEquals(value, cookies.getMap(name)?.getString("value"))
  }

  private fun assertCookieAbsent(profile: String?, name: String) {
    assertFalse(getCookies(profile).hasKey(name))
  }

  private fun getCookies(profile: String?): ReadableMap {
    val promise = RecordingPromise()
    onMain { module.getCookies(TEST_URL, false, false, profile, JavaOnlyMap(), promise) }
    return promise.await() as ReadableMap
  }

  private fun cookie(name: String, value: String) =
    JavaOnlyMap().apply {
      putString("name", name)
      putString("value", value)
      putString("path", "/")
    }

  private fun onMain(action: () -> Unit) {
    InstrumentationRegistry.getInstrumentation().runOnMainSync(action)
  }

  private fun containsString(values: ReadableArray?, expected: String): Boolean {
    if (values == null) return false
    for (index in 0 until values.size()) {
      if (values.getString(index) == expected) return true
    }
    return false
  }

  private fun containsProfile(values: ReadableArray?, expected: String): Boolean {
    if (values == null) return false
    for (index in 0 until values.size()) {
      if (values.getMap(index)?.getString("profile") == expected) return true
    }
    return false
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
  }

  private companion object {
    const val TEST_URL = "https://cookie-profile.example.com/"
    const val TIMEOUT_SECONDS = 15L
  }
}
