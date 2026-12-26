package com.preeternal.reactnativecookiemanager

import android.os.Build
import android.os.Looper
import android.util.Log
import android.webkit.CookieManager
import android.webkit.ValueCallback
import androidx.webkit.CookieManagerCompat
import androidx.webkit.Profile
import androidx.webkit.ProfileStore
import androidx.webkit.WebViewFeature
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableArray
import com.facebook.react.bridge.WritableMap
import com.facebook.react.module.annotations.ReactModule
import java.lang.Exception
import java.net.HttpCookie
import java.net.HttpURLConnection
import java.net.ProtocolException
import java.net.URL
import java.text.DateFormat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.Executors
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import java.util.concurrent.atomic.AtomicReference

@ReactModule(name = CookieManagerModule.NAME)
class CookieManagerModule(reactContext: ReactApplicationContext) :
  NativeCookieManagerSpec(reactContext) {

  override fun getName(): String = NAME

  override fun startCookieChangeObserving() {
    rejectCookieChangeObservation()
  }

  override fun stopCookieChangeObserving() = Unit

  override fun setCookie(
    url: String,
    cookie: ReadableMap,
    useWebKit: Boolean,
    validate: Boolean,
    profile: String?,
    promise: Promise
  ) {
    val cookieString = try {
      serializeCookieForSet(makeCookieSetData(url, cookie, validate))
    } catch (e: Exception) {
      promise.reject(cookieManagerErrorCode(e, CookieManagerErrorCode.INVALID_COOKIE), e)
      return
    }

    val cookieManager = try {
      getCookieManager(profile)
    } catch (e: Exception) {
      promise.reject(cookieManagerErrorCode(e, CookieManagerErrorCode.STORAGE_ERROR), e)
      return
    }

    addCookies(url, cookieString, cookieManager, promise)
  }

  override fun copyCookies(
    url: String,
    source: String,
    destination: String,
    filter: ReadableMap,
    promise: Promise
  ) {
    val parsed = try {
      URL(url)
    } catch (_: Exception) {
      null
    }
    if (parsed == null || !isHttpScheme(parsed.protocol) || parsed.host.isNullOrBlank()) {
      promise.reject(CookieManagerErrorCode.INVALID_URL.value, INVALID_URL_MISSING_HTTP)
      return
    }
    // Only the empty string denotes the default store at the JS/native boundary.
    if (source == destination || listOf(source, destination).any {
        it == Profile.DEFAULT_PROFILE_NAME || (it.isNotEmpty() && it.isBlank())
      }
    ) {
      promise.reject(CookieManagerErrorCode.INVALID_COOKIE.value, "Expected two distinct profiles")
      return
    }
    val selection = try {
      makeOptionalCookieFilter(filter)
    } catch (error: Exception) {
      promise.reject(CookieManagerErrorCode.INVALID_COOKIE.value, error)
      return
    }
    try {
      if (!WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE) ||
        !WebViewFeature.isFeatureSupported(WebViewFeature.GET_COOKIE_INFO)
      ) {
        promise.reject(CookieManagerErrorCode.NOT_SUPPORTED.value, "Copy requires MULTI_PROFILE and GET_COOKIE_INFO")
        return
      }
      val origin = getCookieManager(source)
      val items = prepareCookieCopy(parsed.host, CookieManagerCompat.getCookieInfo(origin, url), selection)
      if (items.isEmpty()) {
        promise.resolve(0)
        return
      }
      val target = getCookieManager(destination)
      addCookiesSequentially(url, items, target, promise, "copyCookies", items.size)
    } catch (error: UnsupportedOperationException) {
      promise.reject(CookieManagerErrorCode.NOT_SUPPORTED.value, error)
    } catch (error: Exception) {
      promise.reject(cookieManagerErrorCode(error, CookieManagerErrorCode.STORAGE_ERROR), error)
    }
  }

  override fun setMany(
    url: String,
    cookies: ReadableArray,
    useWebKit: Boolean,
    validate: Boolean,
    profile: String?,
    promise: Promise
  ) {
    if (cookies.size() == 0) {
      promise.resolve(true)
      return
    }

    val preparedCookies = try {
      (0 until cookies.size()).map { index ->
        val cookie = cookies.getMap(index)
          ?: throw IllegalArgumentException("Cookie at index $index must be an object")
        val prepared = try {
          makeCookieSetData(url, cookie, validate)
        } catch (e: Exception) {
          throw batchCookieError(index, cookieName(cookie), e, CookieManagerErrorCode.INVALID_COOKIE)
        }
        try {
          CookieBatchWriteItem(index, prepared.name, serializeCookieForSet(prepared))
        } catch (e: Exception) {
          throw batchCookieError(index, prepared.name, e, CookieManagerErrorCode.INVALID_COOKIE)
        }
      }
    } catch (e: Exception) {
      promise.reject(cookieManagerErrorCode(e, CookieManagerErrorCode.INVALID_COOKIE), e)
      return
    }

    val cookieManager = try {
      getCookieManager(profile)
    } catch (e: Exception) {
      promise.reject(cookieManagerErrorCode(e, CookieManagerErrorCode.STORAGE_ERROR), e)
      return
    }

    addCookiesSequentially(url, preparedCookies, cookieManager, promise)
  }

  override fun setFromResponse(url: String, cookie: String, profile: String?, promise: Promise) {
    val parsedUrl = try {
      URL(url)
    } catch (e: Exception) {
      promise.reject(CookieManagerErrorCode.INVALID_URL.value, INVALID_URL_MISSING_HTTP, e)
      return
    }
    if (parsedUrl.host.isEmpty()) {
      promise.reject(CookieManagerErrorCode.INVALID_URL.value, INVALID_URL_MISSING_HTTP)
      return
    }

    try {
      validateRawSetCookieHeader(cookie)
    } catch (e: Exception) {
      promise.reject(CookieManagerErrorCode.INVALID_COOKIE.value, e)
      return
    }

    val cookieManager = try {
      getCookieManager(profile)
    } catch (e: Exception) {
      promise.reject(cookieManagerErrorCode(e, CookieManagerErrorCode.STORAGE_ERROR), e)
      return
    }

    addCookies(url, cookie, cookieManager, promise)
  }

  override fun getCookies(
    url: String,
    useWebKit: Boolean,
    matchURL: Boolean,
    profile: String?,
    filter: ReadableMap,
    promise: Promise
  ) {
    if (url.isEmpty()) {
      promise.reject(CookieManagerErrorCode.INVALID_URL.value, INVALID_URL_MISSING_HTTP)
      return
    }

    val cookieFilter = try {
      makeOptionalCookieFilter(filter)
    } catch (e: Exception) {
      promise.reject(CookieManagerErrorCode.INVALID_COOKIE.value, e)
      return
    }

    try {
      promise.resolve(
        createCookieList(readCookies(url, getCookieManager(profile), cookieFilter))
      )
    } catch (e: Exception) {
      promise.reject(cookieManagerErrorCode(e, CookieManagerErrorCode.STORAGE_ERROR), e)
    }
  }

  override fun getAsArray(
    url: String,
    useWebKit: Boolean,
    matchURL: Boolean,
    profile: String?,
    filter: ReadableMap,
    promise: Promise
  ) {
    if (url.isEmpty()) {
      promise.reject(CookieManagerErrorCode.INVALID_URL.value, INVALID_URL_MISSING_HTTP)
      return
    }

    val cookieFilter = try {
      makeOptionalCookieFilter(filter)
    } catch (e: Exception) {
      promise.reject(CookieManagerErrorCode.INVALID_COOKIE.value, e)
      return
    }

    try {
      promise.resolve(
        createCookieArray(readCookies(url, getCookieManager(profile), cookieFilter))
      )
    } catch (e: Exception) {
      promise.reject(cookieManagerErrorCode(e, CookieManagerErrorCode.STORAGE_ERROR), e)
    }
  }

  override fun getCookieHeader(
    url: String,
    useWebKit: Boolean,
    profile: String?,
    filter: ReadableMap,
    promise: Promise
  ) {
    if (url.isEmpty()) {
      promise.reject(CookieManagerErrorCode.INVALID_URL.value, INVALID_URL_MISSING_HTTP)
      return
    }

    val cookieFilter = try {
      makeOptionalCookieFilter(filter)
    } catch (e: Exception) {
      promise.reject(CookieManagerErrorCode.INVALID_COOKIE.value, e)
      return
    }

    try {
      val cookieManager = getCookieManager(profile)
      if (cookieFilter == null) {
        promise.resolve(readCookieHeader(url) { cookieManager.getCookie(it) })
      } else {
        promise.resolve(cookieHeaderValue(readCookies(url, cookieManager, cookieFilter)))
      }
    } catch (e: Exception) {
      promise.reject(cookieManagerErrorCode(e, CookieManagerErrorCode.STORAGE_ERROR), e)
    }
  }

  override fun getFromResponse(url: String, profile: String?, promise: Promise) {
    val parsedUrl = try {
      URL(url)
    } catch (e: Exception) {
      promise.reject(CookieManagerErrorCode.INVALID_URL.value, INVALID_URL_MISSING_HTTP, e)
      return
    }

    if (parsedUrl.host.isEmpty() || !isHttpScheme(parsedUrl.protocol)) {
      promise.reject(CookieManagerErrorCode.INVALID_URL.value, INVALID_URL_MISSING_HTTP)
      return
    }

    val cookieManager = try {
      getCookieManager(profile)
    } catch (e: Exception) {
      promise.reject(cookieManagerErrorCode(e, CookieManagerErrorCode.STORAGE_ERROR), e)
      return
    }

    NETWORK_EXECUTOR.execute {
      fetchResponseCookies(parsedUrl, cookieManager, promise)
    }
  }

  override fun getAll(useWebKit: Boolean, filter: ReadableMap, promise: Promise) {
    promise.reject(CookieManagerErrorCode.NOT_SUPPORTED.value, GET_ALL_NOT_SUPPORTED)
  }

  override fun getAllAsArray(
    useWebKit: Boolean,
    filter: ReadableMap,
    promise: Promise
  ) {
    promise.reject(CookieManagerErrorCode.NOT_SUPPORTED.value, GET_ALL_NOT_SUPPORTED)
  }

  override fun clearByName(
    url: String,
    name: String,
    useWebKit: Boolean?,
    profile: String?,
    promise: Promise
  ) {
    if (url.isEmpty()) {
      promise.reject(CookieManagerErrorCode.INVALID_URL.value, INVALID_URL_MISSING_HTTP)
      return
    }

    val cookieManager = try {
      getCookieManager(profile)
    } catch (e: Exception) {
      promise.reject(cookieManagerErrorCode(e, CookieManagerErrorCode.STORAGE_ERROR), e)
      return
    }

    val plan = try {
      planCookieDeletion(
        name = name,
        supportsDetailedRead = WebViewFeature.isFeatureSupported(WebViewFeature.GET_COOKIE_INFO),
        detailedReader = { CookieManagerCompat.getCookieInfo(cookieManager, url) }
      )
    } catch (e: Exception) {
      promise.reject(CookieManagerErrorCode.STORAGE_ERROR.value, e)
      return
    }

    when (plan) {
      CookieDeletionPlan.Unsupported -> {
        promise.reject(CookieManagerErrorCode.NOT_SUPPORTED.value, CLEAR_BY_NAME_NOT_SUPPORTED)
      }
      is CookieDeletionPlan.Ready -> executeCookieDeletion(
        headers = plan.headers,
        setter = { header, callback ->
          cookieManager.setCookie(url, header) { accepted -> callback(accepted == true) }
        }
      ) { result ->
        result.fold(
          onSuccess = { removed ->
            if (removed) {
              flushAndResolve(cookieManager, true, promise)
            } else {
              promise.resolve(false)
            }
          },
          onFailure = { error -> promise.reject(CookieManagerErrorCode.STORAGE_ERROR.value, error) }
        )
      }
    }
  }

  override fun clearCookies(
    url: String,
    filter: ReadableMap,
    useWebKit: Boolean,
    profile: String?,
    promise: Promise
  ) {
    if (url.isEmpty()) {
      promise.reject(CookieManagerErrorCode.INVALID_URL.value, INVALID_URL_MISSING_HTTP)
      return
    }

    val deletionFilter = try {
      makeCookieFilter(filter)
    } catch (e: Exception) {
      promise.reject(CookieManagerErrorCode.INVALID_COOKIE.value, e)
      return
    }

    val cookieManager = try {
      getCookieManager(profile)
    } catch (e: Exception) {
      promise.reject(cookieManagerErrorCode(e, CookieManagerErrorCode.STORAGE_ERROR), e)
      return
    }

    val plan = try {
      planCookieDeletion(
        filter = deletionFilter,
        supportsDetailedRead = WebViewFeature.isFeatureSupported(WebViewFeature.GET_COOKIE_INFO),
        detailedReader = { CookieManagerCompat.getCookieInfo(cookieManager, url) }
      )
    } catch (e: Exception) {
      promise.reject(cookieManagerErrorCode(e, CookieManagerErrorCode.STORAGE_ERROR), e)
      return
    }

    when (plan) {
      CookieDeletionPlan.Unsupported -> {
        promise.reject(CookieManagerErrorCode.NOT_SUPPORTED.value, CLEAR_COOKIES_NOT_SUPPORTED)
      }
      is CookieDeletionPlan.Ready -> {
        if (plan.headers.isEmpty()) {
          promise.resolve(null)
          return
        }

        executeCookieDeletion(
          headers = plan.headers,
          setter = { header, callback ->
            cookieManager.setCookie(url, header) { accepted -> callback(accepted == true) }
          }
        ) { result ->
          result.fold(
            onSuccess = {
              flushAndResolve(cookieManager, null, promise)
            },
            onFailure = { error ->
              promise.reject(CookieManagerErrorCode.STORAGE_ERROR.value, error)
            }
          )
        }
      }
    }
  }

  override fun clearAll(useWebKit: Boolean?, profile: String?, promise: Promise) {
    clearAllCookies(profile, promise, returnRemovalResult = true)
  }

  override fun clearAllStores(promise: Promise) {
    clearAllCookieStores(promise)
  }

  private fun clearAllCookies(
    profile: String?,
    promise: Promise,
    returnRemovalResult: Boolean
  ) {
    try {
      clearCookieManagers(
        managers = listOf(getCookieManager(profile)),
        returnRemovalResult = returnRemovalResult,
        promise = promise
      )
    } catch (e: Exception) {
      promise.reject(cookieManagerErrorCode(e, CookieManagerErrorCode.STORAGE_ERROR), e)
    }
  }

  private fun clearAllCookieStores(promise: Promise) {
    try {
      val managers = getAllCookieManagers()
      clearCookieManagers(managers, returnRemovalResult = false, promise = promise)
    } catch (e: Exception) {
      promise.reject(cookieManagerErrorCode(e, CookieManagerErrorCode.STORAGE_ERROR), e)
    }
  }

  override fun flush(profile: String?, promise: Promise) {
    try {
      getCookieManager(profile).flush()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject(cookieManagerErrorCode(e, CookieManagerErrorCode.STORAGE_ERROR), e)
    }
  }

  override fun removeSessionCookies(
    iosClearFoundation: Boolean,
    iosClearWebKit: Boolean,
    profile: String?,
    promise: Promise
  ) {
    try {
      val cookieManager = getCookieManager(profile)
      cookieManager.removeSessionCookies {
        flushAndResolve(cookieManager, it, promise)
      }
    } catch (e: Exception) {
      promise.reject(cookieManagerErrorCode(e, CookieManagerErrorCode.STORAGE_ERROR), e)
    }
  }

  override fun deleteProfile(profile: String, promise: Promise) {
    if (profile.isEmpty()) {
      promise.reject(CookieManagerErrorCode.INVALID_COOKIE.value, INVALID_PROFILE_NAME)
      return
    }

    try {
      val deleted = runOnUiQueueAndWait {
        profileStore().deleteProfile(profile)
      }
      promise.resolve(deleted)
    } catch (e: Exception) {
      promise.reject(cookieManagerErrorCode(e, CookieManagerErrorCode.STORAGE_ERROR), e)
    }
  }

  override fun deleteAllProfiles(promise: Promise) {
    try {
      val result = runOnUiQueueAndWait {
        val store = profileStore()
        val deletion = collectProfileDeletions(
          profileNames = store.getAllProfileNames(),
          defaultProfileName = Profile.DEFAULT_PROFILE_NAME
        ) { name ->
          try {
            if (store.deleteProfile(name)) {
              ProfileDeletionAttempt.Deleted
            } else {
              ProfileDeletionAttempt.Failed(
                code = CookieManagerErrorCode.STORAGE_ERROR.value,
                message = PROFILE_DELETE_NOT_ACCEPTED
              )
            }
          } catch (e: Exception) {
            ProfileDeletionAttempt.Failed(
              code = cookieManagerErrorCode(e, CookieManagerErrorCode.STORAGE_ERROR),
              message = e.message ?: PROFILE_DELETE_FAILED
            )
          }
        }

        val deletedProfiles = Arguments.createArray()
        deletion.deleted.forEach(deletedProfiles::pushString)
        val failedProfiles = Arguments.createArray()
        deletion.failed.forEach { failure ->
          failedProfiles.pushMap(
            createProfileDeletionFailure(
              failure.profile,
              failure.code,
              failure.message
            )
          )
        }

        Arguments.createMap().apply {
          putArray("deleted", deletedProfiles)
          putArray("failed", failedProfiles)
        }
      }
      promise.resolve(result)
    } catch (e: Exception) {
      promise.reject(cookieManagerErrorCode(e, CookieManagerErrorCode.STORAGE_ERROR), e)
    }
  }

  private fun createProfileDeletionFailure(
    profile: String,
    code: String,
    message: String
  ): WritableMap = Arguments.createMap().apply {
    putString("profile", profile)
    putString("code", code)
    putString("message", message)
  }

  private fun addCookies(
    url: String,
    cookieString: String,
    cookieManager: CookieManager,
    promise: Promise
  ) {
    try {
      cookieManager.setCookie(url, cookieString) {
        flushAndResolve(cookieManager, it, promise)
      }
    } catch (e: Exception) {
      promise.reject(cookieManagerErrorCode(e, CookieManagerErrorCode.STORAGE_ERROR), e)
    }
  }

  private fun addCookiesSequentially(
    url: String,
    cookies: List<CookieBatchWriteItem>,
    cookieManager: CookieManager,
    promise: Promise,
    operation: String = "setMany",
    successValue: Any = true
  ) {
    executeCookieBatch(
      items = cookies,
      operation = operation,
      setter = { header, callback ->
        cookieManager.setCookie(url, header) { accepted ->
          callback(accepted == true)
        }
      },
      flush = { callback ->
        PERSISTENCE_EXECUTOR.execute {
          try {
            cookieManager.flush()
            callback(Result.success(Unit))
          } catch (e: Exception) {
            callback(Result.failure(e))
          }
        }
      },
      completion = { result ->
        result.fold(
          onSuccess = { promise.resolve(successValue) },
          onFailure = { error ->
            promise.reject(CookieManagerErrorCode.STORAGE_ERROR.value, error)
          }
        )
      }
    )
  }

  private fun cookieName(cookie: ReadableMap): String? =
    if (cookie.hasKey("name") && !cookie.isNull("name")) cookie.getString("name") else null

  private fun batchCookieError(
    index: Int,
    name: String?,
    error: Throwable,
    fallback: CookieManagerErrorCode
  ): CookieManagerException {
    val code = (error as? CookieManagerException)?.code ?: fallback
    val namePart = name?.let { " name '$it'" } ?: ""
    val detail = error.message?.takeIf { it.isNotEmpty() }?.let { ": $it" } ?: ""
    return CookieManagerException(
      code,
      "setMany failed at cookie index $index$namePart; " +
        "earlier cookies may already be stored$detail",
      error
    )
  }

  private fun clearCookieManagers(
    managers: List<CookieManager>,
    returnRemovalResult: Boolean,
    promise: Promise
  ) {
    if (managers.isEmpty()) {
      promise.resolve(if (returnRemovalResult) false else true)
      return
    }

    val remaining = AtomicInteger(managers.size)
    val anyRemoved = AtomicBoolean(false)
    val settled = AtomicBoolean(false)
    val firstError = AtomicReference<Throwable?>(null)

    fun finishIfDone() {
      if (remaining.get() != 0 || !settled.compareAndSet(false, true)) {
        return
      }

      firstError.get()?.let { error ->
        promise.reject(CookieManagerErrorCode.STORAGE_ERROR.value, error)
        return
      }

      PERSISTENCE_EXECUTOR.execute {
        try {
          managers.forEach { it.flush() }
          promise.resolve(if (returnRemovalResult) anyRemoved.get() else true)
        } catch (e: Exception) {
          promise.reject(CookieManagerErrorCode.STORAGE_ERROR.value, e)
        }
      }
    }

    managers.forEach { cookieManager ->
      try {
        cookieManager.removeAllCookies { removed ->
          if (removed == true) {
            anyRemoved.set(true)
          }
          remaining.decrementAndGet()
          finishIfDone()
        }
      } catch (e: Exception) {
        firstError.compareAndSet(null, e)
        remaining.decrementAndGet()
        finishIfDone()
      }
    }
  }

  private fun flushAndResolve(
    cookieManager: CookieManager,
    result: Any?,
    promise: Promise
  ) {
    PERSISTENCE_EXECUTOR.execute {
      try {
        cookieManager.flush()
        promise.resolve(result)
      } catch (e: Exception) {
        promise.reject(CookieManagerErrorCode.STORAGE_ERROR.value, e)
      }
    }
  }

  private fun readCookies(
    url: String,
    cookieManager: CookieManager,
    filter: CookieFilter? = null
  ): List<ParsedCookie> {
    val cookieHeaders = readCookieHeaders(
      supportsDetailedRead = WebViewFeature.isFeatureSupported(WebViewFeature.GET_COOKIE_INFO),
      detailedReader = { CookieManagerCompat.getCookieInfo(cookieManager, url) },
      legacyReader = { cookieManager.getCookie(url) }
    )
    if (filter?.requiresDetailedAttributes == true && cookieHeaders is CookieReadResult.Legacy) {
      throw CookieManagerException(
        CookieManagerErrorCode.NOT_SUPPORTED,
        READ_FILTER_NOT_SUPPORTED
      )
    }
    val cookies = parseCookieReadResult(cookieHeaders)
    return filter?.let { filterCookies(cookies, it) } ?: cookies
  }

  private fun createCookieList(cookies: List<ParsedCookie>): WritableMap {
    val allCookiesMap = Arguments.createMap()

    for (cookie in cookies) {
      allCookiesMap.putMap(cookie.name, createCookieMap(cookie))
    }

    return allCookiesMap
  }

  private fun createCookieArray(cookies: List<ParsedCookie>): WritableArray {
    val cookieArray = Arguments.createArray()
    for (cookie in cookies) {
      cookieArray.pushMap(createCookieMap(cookie))
    }
    return cookieArray
  }

  private fun createCookieMap(cookie: ParsedCookie): WritableMap {
    val cookieMap = Arguments.createMap()
    cookieMap.putString("name", cookie.name)
    cookieMap.putString("value", cookie.value)
    cookieMap.putString("domain", cookie.domain)
    cookieMap.putString("path", cookie.path)
    cookieMap.putBoolean("secure", cookie.secure)
    cookieMap.putBoolean("httpOnly", cookie.httpOnly)
    cookie.sameSite?.let { cookieMap.putString("sameSite", it) }
    cookie.expiresAt?.let { expiresAt ->
      formatDate(Date(expiresAt))?.let { expires ->
        cookieMap.putString("expires", expires)
      }
    }
    return cookieMap
  }

  private fun fetchResponseCookies(
    url: URL,
    cookieManager: CookieManager,
    promise: Promise
  ) {
    var currentUrl = url
    var redirectCount = 0
    var storedRedirectCookies = false

    try {
      while (true) {
        var connection: HttpURLConnection? = null
        try {
          connection = currentUrl.openConnection() as HttpURLConnection
          connection.requestMethod = "GET"
          connection.instanceFollowRedirects = false
          connection.connectTimeout = FETCH_TIMEOUT_MILLISECONDS
          connection.readTimeout = FETCH_TIMEOUT_MILLISECONDS

          val requestCookieHeader = try {
            cookieManager.getCookie(currentUrl.toString())
          } catch (e: Exception) {
            throw CookieManagerException(
              CookieManagerErrorCode.STORAGE_ERROR,
              e.message ?: "Unable to read cookies for the request",
              e
            )
          }
          if (!requestCookieHeader.isNullOrEmpty()) {
            connection.setRequestProperty("Cookie", requestCookieHeader)
          }

          // Accessing the status code performs the request. HTTP error statuses
          // are still valid responses and may contain Set-Cookie headers.
          val responseCode = connection.responseCode
          val setCookieHeaders = getSetCookieHeaders(connection)
          val redirectUrl = getRedirectUrl(currentUrl, connection, responseCode)

          if (redirectUrl != null) {
            if (redirectCount >= MAX_REDIRECTS) {
              throw ProtocolException("Too many redirects: ${redirectCount + 1}")
            }

            // Apply redirect cookies before selecting cookies for the next URL.
            // The callback confirms that WebView's cookie store has been updated.
            storeResponseCookiesAndWait(currentUrl, setCookieHeaders, cookieManager)
            storedRedirectCookies = storedRedirectCookies || setCookieHeaders.isNotEmpty()
            currentUrl = redirectUrl
            redirectCount += 1
            continue
          }

          val responseCookies = parseResponseCookies(setCookieHeaders, currentUrl)
          storeResponseCookiesAndWait(currentUrl, setCookieHeaders, cookieManager)
          val result = createResponseCookieList(responseCookies)
          if (storedRedirectCookies || setCookieHeaders.isNotEmpty()) {
            flushAndResolve(cookieManager, result, promise)
          } else {
            promise.resolve(result)
          }
          return
        } finally {
          connection?.disconnect()
        }
      }
    } catch (e: Exception) {
      promise.reject(cookieManagerErrorCode(e, CookieManagerErrorCode.NETWORK_ERROR), e)
    }
  }

  private fun getSetCookieHeaders(connection: HttpURLConnection): List<String> =
    connection.headerFields
      .filterKeys { key -> key != null && isSetCookieHeader(key) }
      .values
      .flatten()

  private fun getRedirectUrl(
    currentUrl: URL,
    connection: HttpURLConnection,
    responseCode: Int
  ): URL? {
    if (!isRedirectStatus(responseCode)) {
      return null
    }

    val location = connection.getHeaderField("Location") ?: return null
    val redirectUrl = URL(currentUrl, location)
    if (redirectUrl.host.isEmpty() || !isHttpScheme(redirectUrl.protocol)) {
      throw ProtocolException("Unsupported redirect URL: $redirectUrl")
    }
    return redirectUrl
  }

  private fun storeResponseCookiesAndWait(
    url: URL,
    headers: List<String>,
    cookieManager: CookieManager
  ) {
    awaitResponseCookieWrites(
      headers,
      FETCH_TIMEOUT_MILLISECONDS.toLong(),
      dispatch = { task -> reactApplicationContext.runOnUiQueueThread { task() } },
      write = { header, done ->
        cookieManager.setCookie(url.toString(), header) { accepted -> done(accepted == true) }
      }
    )
  }

  private fun parseResponseCookies(headers: List<String>, responseUrl: URL): List<ResponseCookie> {
    val parsedCookies = mutableListOf<ResponseCookie>()
    val parsedAt = System.currentTimeMillis()
    val defaultPath = defaultCookiePath(responseUrl)

    for (header in headers) {
      val sameSite = parseSameSiteAttribute(header)
      val cookies = try {
        HttpCookie.parse(header)
      } catch (e: IllegalArgumentException) {
        Log.i(NAME, e.message ?: "Unable to parse Set-Cookie header")
        continue
      }

      for (cookie in cookies) {
        val expiresAt = if (cookie.maxAge >= 0) {
          try {
            Math.addExact(parsedAt, Math.multiplyExact(cookie.maxAge, 1000L))
          } catch (_: ArithmeticException) {
            null
          }
        } else {
          null
        }

        parsedCookies.add(
          ResponseCookie(
            name = cookie.name,
            value = cookie.value,
            domain = cookie.domain ?: responseUrl.host,
            path = cookie.path ?: defaultPath,
            version = cookie.version.toString(),
            expiresAt = expiresAt,
            secure = cookie.secure,
            httpOnly = HTTP_ONLY_SUPPORTED && cookie.isHttpOnly,
            sameSite = sameSite
          )
        )
      }
    }

    return parsedCookies
  }

  private fun createResponseCookieList(cookies: List<ResponseCookie>): WritableMap {
    val result = Arguments.createMap()

    for (cookie in cookies) {
      val cookieMap = Arguments.createMap()
      cookieMap.putString("name", cookie.name)
      cookieMap.putString("value", cookie.value)
      cookieMap.putString("domain", cookie.domain)
      cookieMap.putString("path", cookie.path)
      cookieMap.putString("version", cookie.version)
      cookieMap.putBoolean("secure", cookie.secure)
      cookieMap.putBoolean("httpOnly", cookie.httpOnly)
      cookie.sameSite?.let { cookieMap.putString("sameSite", it) }
      cookie.expiresAt?.let { expiresAt ->
        formatDate(Date(expiresAt))?.let { expires ->
          cookieMap.putString("expires", expires)
        }
      }
      result.putMap(cookie.name, cookieMap)
    }

    return result
  }

  private fun defaultCookiePath(url: URL): String {
    val path = url.path
    if (path.isNullOrEmpty() || !path.startsWith('/')) {
      return "/"
    }

    val lastSlash = path.lastIndexOf('/')
    return if (lastSlash <= 0) "/" else path.substring(0, lastSlash)
  }

  @Throws(Exception::class)
  private fun makeCookieSetData(
    url: String,
    cookie: ReadableMap,
    validate: Boolean
  ): CookieSetData {
    val parsedUrl = try {
      URL(url)
    } catch (e: Exception) {
      throw CookieManagerException(
        CookieManagerErrorCode.INVALID_URL,
        INVALID_URL_MISSING_HTTP,
        e
      )
    }

    val topLevelDomain = parsedUrl.host
    if (isEmpty(topLevelDomain)) {
      throw CookieManagerException(
        CookieManagerErrorCode.INVALID_URL,
        INVALID_URL_MISSING_HTTP
      )
    }

    val name = cookie.getString("name")
      ?: throw IllegalArgumentException("Missing cookie name")
    val value = cookie.getString("value")
      ?: throw IllegalArgumentException("Missing cookie value")
    val rawDomain = if (cookie.hasKey("domain") && !cookie.isNull("domain")) {
      cookie.getString("domain")
    } else {
      null
    }
    val rawPath = if (cookie.hasKey("path") && !cookie.isNull("path")) {
      cookie.getString("path")
    } else {
      null
    }
    val version = if (cookie.hasKey("version") && !cookie.isNull("version")) {
      cookie.getString("version")
    } else {
      null
    }
    val expires = if (cookie.hasKey("expires") && !cookie.isNull("expires")) {
      cookie.getString("expires")
    } else {
      null
    }
    val rawSameSite = if (cookie.hasKey("sameSite") && !cookie.isNull("sameSite")) {
      cookie.getString("sameSite")
    } else {
      null
    }

    validateStructuredCookieStrings(
      StructuredCookieStrings(
        name = name,
        value = value,
        domain = rawDomain,
        path = rawPath,
        version = version,
        expires = expires,
        sameSite = rawSameSite
      ),
      validate
    )

    val validatedCookie = HttpCookie(name, value)
    var domain: String?
    if (!isEmpty(rawDomain)) {
      domain = rawDomain
      if (domain != null && domain.startsWith(".")) {
        domain = domain.substring(1)
      }

      if (domain != null && !domainMatches(topLevelDomain, domain)) {
        throw CookieManagerException(
          CookieManagerErrorCode.DOMAIN_MISMATCH,
          String.format(INVALID_DOMAINS, topLevelDomain, domain)
        )
      }
    } else {
      domain = topLevelDomain
    }

    val path = rawPath?.takeUnless { it.isEmpty() }
    val secure = cookie.hasKey("secure") && cookie.getBoolean("secure")
    val httpOnly =
      HTTP_ONLY_SUPPORTED && cookie.hasKey("httpOnly") && cookie.getBoolean("httpOnly")
    val maxAgeSeconds =
      if (cookie.hasKey("maxAge") && !cookie.isNull("maxAge")) {
        parseMaxAgeSeconds(cookie.getDouble("maxAge"))
      } else {
        null
      }
    val expiresAtMillis =
      if (
        maxAgeSeconds == null &&
        !isEmpty(expires)
      ) {
        parseCookieExpires(expires)
      } else {
        null
      }
    val sameSite =
      if (rawSameSite != null) {
        parseCookieSameSite(rawSameSite)
      } else {
        null
      }

    return CookieSetData(
      name = validatedCookie.name,
      value = validatedCookie.value,
      domain = domain,
      path = path,
      expiresAtMillis = expiresAtMillis,
      maxAgeSeconds = maxAgeSeconds,
      secure = secure,
      httpOnly = httpOnly,
      sameSite = sameSite
    )
  }

  private fun getCookieManager(profile: String?): CookieManager {
    // CookieManager's acceptance flag is application-wide state. Reading or
    // clearing the shared store must not override a policy chosen by the app.
    if (profile.isNullOrEmpty()) {
      return CookieManager.getInstance()
    }

    if (!WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) {
      throw CookieManagerException(
        CookieManagerErrorCode.NOT_SUPPORTED,
        PROFILE_NOT_SUPPORTED
      )
    }

    return runOnUiQueueAndWait {
      profileStore().getOrCreateProfile(profile).cookieManager
    }
  }

  private fun makeCookieFilter(filter: ReadableMap): CookieFilter {
    val knownFields = setOf("name", "domain", "path", "secure", "hostOnly")
    filter.toHashMap().keys.firstOrNull { it !in knownFields }?.let { unknownField ->
      throw IllegalArgumentException("Unknown cookie filter field: $unknownField")
    }

    val name = if (filter.hasKey("name") && !filter.isNull("name")) {
      filter.getString("name")
    } else {
      null
    }
    val domain = if (filter.hasKey("domain") && !filter.isNull("domain")) {
      filter.getString("domain")
    } else {
      null
    }
    val path = if (filter.hasKey("path") && !filter.isNull("path")) {
      filter.getString("path")
    } else {
      null
    }
    fun flag(key: String): Boolean? =
      if (filter.hasKey(key) && !filter.isNull(key)) filter.getBoolean(key) else null
    val secure = flag("secure")
    val hostOnly = flag("hostOnly")

    if (name == "") throw IllegalArgumentException("Cookie filter name must not be empty")
    if (domain == "") throw IllegalArgumentException("Cookie filter domain must not be empty")
    if (path != null && !path.startsWith('/')) {
      throw IllegalArgumentException("Cookie filter path must start with \"/\"")
    }
    if (name == null && domain == null && path == null && secure == null && hostOnly == null) {
      throw IllegalArgumentException("Cookie filter must contain at least one field")
    }

    return CookieFilter(name = name, domain = domain, path = path, secure = secure, hostOnly = hostOnly)
  }

  private fun makeOptionalCookieFilter(filter: ReadableMap?): CookieFilter? {
    if (filter == null || filter.toHashMap().isEmpty()) {
      return null
    }
    return makeCookieFilter(filter)
  }

  private fun getAllCookieManagers(): List<CookieManager> {
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) {
      return listOf(CookieManager.getInstance())
    }

    return runOnUiQueueAndWait {
      val store = profileStore()
      store.getAllProfileNames().mapNotNull { name ->
        if (name == Profile.DEFAULT_PROFILE_NAME) {
          CookieManager.getInstance()
        } else {
          store.getProfile(name)?.cookieManager
        }
      }
    }
  }

  private fun profileStore(): ProfileStore {
    if (!WebViewFeature.isFeatureSupported(WebViewFeature.MULTI_PROFILE)) {
      throw CookieManagerException(
        CookieManagerErrorCode.NOT_SUPPORTED,
        PROFILE_NOT_SUPPORTED
      )
    }
    return ProfileStore.getInstance()
  }

  private fun <T> runOnUiQueueAndWait(action: () -> T): T {
    if (Looper.myLooper() == Looper.getMainLooper() ||
      reactApplicationContext.isOnUiQueueThread
    ) {
      return action()
    }

    return awaitProfileOperation(
      timeoutMilliseconds = PROFILE_OPERATION_TIMEOUT_MILLISECONDS,
      dispatch = { work -> reactApplicationContext.runOnUiQueueThread { work() } },
      action = action
    )
  }

  private fun isEmpty(value: String?): Boolean {
    return value == null || value.isEmpty()
  }

  private fun domainMatches(host: String, domain: String): Boolean {
    val normalizedHost = host.lowercase(Locale.US)
    val normalizedDomain = domain.lowercase(Locale.US)

    return normalizedDomain.isNotEmpty() &&
      (normalizedHost == normalizedDomain || normalizedHost.endsWith(".$normalizedDomain"))
  }

  private fun isHttpScheme(scheme: String): Boolean =
    scheme.equals("http", ignoreCase = true) || scheme.equals("https", ignoreCase = true)

  private fun isSetCookieHeader(name: String): Boolean =
    name.equals("Set-Cookie", ignoreCase = true) ||
      name.equals("Set-Cookie2", ignoreCase = true)

  private fun isRedirectStatus(statusCode: Int): Boolean =
    statusCode == HttpURLConnection.HTTP_MULT_CHOICE ||
      statusCode == HttpURLConnection.HTTP_MOVED_PERM ||
      statusCode == HttpURLConnection.HTTP_MOVED_TEMP ||
      statusCode == HttpURLConnection.HTTP_SEE_OTHER ||
      statusCode == HTTP_TEMPORARY_REDIRECT ||
      statusCode == HTTP_PERMANENT_REDIRECT

  private fun dateFormatter(): DateFormat {
    val df = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSSZZZZZ", Locale.US)
    df.timeZone = TimeZone.getTimeZone("GMT")
    return df
  }

  private fun formatDate(date: Date): String? {
    return try {
      dateFormatter().format(date)
    } catch (e: Exception) {
      Log.i(NAME, e.message ?: "Unable to format date")
      null
    }
  }

  private data class ResponseCookie(
    val name: String,
    val value: String,
    val domain: String,
    val path: String,
    val version: String,
    val expiresAt: Long?,
    val secure: Boolean,
    val httpOnly: Boolean,
    val sameSite: String?
  )

  companion object {
    private const val INVALID_URL_MISSING_HTTP =
      "Invalid URL: It may be missing a protocol (ex. http:// or https://)."
    private const val GET_ALL_NOT_SUPPORTED = "Get all cookies not supported for Android (iOS only)"
    private const val CLEAR_BY_NAME_NOT_SUPPORTED =
      "clearByName requires GET_COOKIE_INFO support from the device's Android System WebView provider"
    private const val CLEAR_COOKIES_NOT_SUPPORTED =
      "clearCookies requires GET_COOKIE_INFO support from the device's Android System WebView provider"
    private const val READ_FILTER_NOT_SUPPORTED =
      "Cookie read filters for domain, hostOnly, path, or secure require GET_COOKIE_INFO support from the device's Android System WebView provider"
    private const val PROFILE_NOT_SUPPORTED =
      "Android WebView profiles require MULTI_PROFILE support from the device's System WebView provider"
    private const val INVALID_PROFILE_NAME = "The Android WebView profile name must not be empty"
    private const val PROFILE_DELETE_NOT_ACCEPTED =
      "AndroidX did not accept deletion for this profile"
    private const val PROFILE_DELETE_FAILED =
      "Unable to delete this Android WebView profile"
    private const val INVALID_DOMAINS =
      "Cookie URL host %s and domain %s mismatched. The cookie won't set correctly."
    private const val FETCH_TIMEOUT_MILLISECONDS = 60_000
    private const val MAX_REDIRECTS = 20
    private const val HTTP_TEMPORARY_REDIRECT = 307
    private const val HTTP_PERMANENT_REDIRECT = 308
    private const val PROFILE_OPERATION_TIMEOUT_MILLISECONDS = 15_000L

    private val USES_LEGACY_STORE = Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP
    private val HTTP_ONLY_SUPPORTED = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N
    private val NETWORK_EXECUTOR = Executors.newCachedThreadPool()
    private val PERSISTENCE_EXECUTOR = Executors.newSingleThreadExecutor()

    const val NAME = "CookieManager"
  }
}
