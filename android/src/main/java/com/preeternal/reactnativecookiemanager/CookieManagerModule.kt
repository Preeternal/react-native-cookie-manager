package com.preeternal.reactnativecookiemanager

import android.os.Build
import android.util.Log
import android.webkit.CookieManager
import android.webkit.ValueCallback
import androidx.webkit.CookieManagerCompat
import androidx.webkit.WebViewFeature
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableArray
import com.facebook.react.bridge.WritableMap
import com.facebook.react.module.annotations.ReactModule
import java.lang.Exception
import java.net.HttpCookie
import java.net.HttpURLConnection
import java.net.ProtocolException
import java.net.SocketTimeoutException
import java.net.URL
import java.text.DateFormat
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.CountDownLatch
import java.util.concurrent.Executors
import java.util.concurrent.TimeUnit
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
    promise: Promise
  ) {
    val cookieString = try {
      serializeCookieForSet(makeCookieSetData(url, cookie, validate))
    } catch (e: Exception) {
      promise.reject(cookieManagerErrorCode(e, CookieManagerErrorCode.INVALID_COOKIE), e)
      return
    }

    addCookies(url, cookieString, promise)
  }

  override fun setFromResponse(url: String, cookie: String, promise: Promise) {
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

    addCookies(url, cookie, promise)
  }

  override fun getCookies(
    url: String,
    useWebKit: Boolean?,
    matchURL: Boolean?,
    promise: Promise
  ) {
    if (url.isEmpty()) {
      promise.reject(CookieManagerErrorCode.INVALID_URL.value, INVALID_URL_MISSING_HTTP)
      return
    }

    try {
      promise.resolve(createCookieList(readCookies(url)))
    } catch (e: Exception) {
      promise.reject(CookieManagerErrorCode.STORAGE_ERROR.value, e)
    }
  }

  override fun getAsArray(
    url: String,
    useWebKit: Boolean?,
    matchURL: Boolean?,
    promise: Promise
  ) {
    if (url.isEmpty()) {
      promise.reject(CookieManagerErrorCode.INVALID_URL.value, INVALID_URL_MISSING_HTTP)
      return
    }

    try {
      promise.resolve(createCookieArray(readCookies(url)))
    } catch (e: Exception) {
      promise.reject(CookieManagerErrorCode.STORAGE_ERROR.value, e)
    }
  }

  override fun getCookieHeader(url: String, useWebKit: Boolean?, promise: Promise) {
    if (url.isEmpty()) {
      promise.reject(CookieManagerErrorCode.INVALID_URL.value, INVALID_URL_MISSING_HTTP)
      return
    }

    try {
      promise.resolve(readCookieHeader(url) { getCookieManager().getCookie(it) })
    } catch (e: Exception) {
      promise.reject(CookieManagerErrorCode.STORAGE_ERROR.value, e)
    }
  }

  override fun getFromResponse(url: String, promise: Promise) {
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

    NETWORK_EXECUTOR.execute {
      fetchResponseCookies(parsedUrl, promise)
    }
  }

  override fun getAll(useWebKit: Boolean?, promise: Promise) {
    promise.reject(CookieManagerErrorCode.NOT_SUPPORTED.value, GET_ALL_NOT_SUPPORTED)
  }

  override fun getAllAsArray(useWebKit: Boolean?, promise: Promise) {
    promise.reject(CookieManagerErrorCode.NOT_SUPPORTED.value, GET_ALL_NOT_SUPPORTED)
  }

  override fun clearByName(url: String, name: String, useWebKit: Boolean?, promise: Promise) {
    if (url.isEmpty()) {
      promise.reject(CookieManagerErrorCode.INVALID_URL.value, INVALID_URL_MISSING_HTTP)
      return
    }

    val cookieManager = try {
      getCookieManager()
    } catch (e: Exception) {
      promise.reject(CookieManagerErrorCode.STORAGE_ERROR.value, e)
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

  override fun clearAll(useWebKit: Boolean?, promise: Promise) {
    clearAllCookies(promise, returnRemovalResult = true)
  }

  override fun clearAllStores(promise: Promise) {
    clearAllCookies(promise, returnRemovalResult = false)
  }

  private fun clearAllCookies(promise: Promise, returnRemovalResult: Boolean) {
    try {
      val cookieManager = getCookieManager()
      cookieManager.removeAllCookies { removed ->
        val result = if (returnRemovalResult) removed else true
        flushAndResolve(cookieManager, result, promise)
      }
    } catch (e: Exception) {
      promise.reject(CookieManagerErrorCode.STORAGE_ERROR.value, e)
    }
  }

  override fun flush(promise: Promise) {
    try {
      getCookieManager().flush()
      promise.resolve(true)
    } catch (e: Exception) {
      promise.reject(CookieManagerErrorCode.STORAGE_ERROR.value, e)
    }
  }

  override fun removeSessionCookies(
    iosClearFoundation: Boolean,
    iosClearWebKit: Boolean,
    promise: Promise
  ) {
    try {
      val cookieManager = getCookieManager()
      cookieManager.removeSessionCookies {
        flushAndResolve(cookieManager, it, promise)
      }
    } catch (e: Exception) {
      promise.reject(CookieManagerErrorCode.STORAGE_ERROR.value, e)
    }
  }

  private fun addCookies(url: String, cookieString: String, promise: Promise) {
    try {
      val cookieManager = getCookieManager()
      cookieManager.setCookie(url, cookieString) {
        flushAndResolve(cookieManager, it, promise)
      }
    } catch (e: Exception) {
      promise.reject(CookieManagerErrorCode.STORAGE_ERROR.value, e)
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

  private fun readCookies(url: String): List<ParsedCookie> {
    val cookieManager = getCookieManager()
    val cookieHeaders = readCookieHeaders(
      supportsDetailedRead = WebViewFeature.isFeatureSupported(WebViewFeature.GET_COOKIE_INFO),
      detailedReader = { CookieManagerCompat.getCookieInfo(cookieManager, url) },
      legacyReader = { cookieManager.getCookie(url) }
    )
    return parseCookieReadResult(cookieHeaders)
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
            getCookieManager().getCookie(currentUrl.toString())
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
            storeResponseCookiesAndWait(currentUrl, setCookieHeaders)
            storedRedirectCookies = storedRedirectCookies || setCookieHeaders.isNotEmpty()
            currentUrl = redirectUrl
            redirectCount += 1
            continue
          }

          val responseCookies = parseResponseCookies(setCookieHeaders, currentUrl)
          reactApplicationContext.runOnUiQueueThread {
            storeResponseCookies(
              currentUrl,
              setCookieHeaders,
              responseCookies,
              shouldFlush = storedRedirectCookies || setCookieHeaders.isNotEmpty(),
              promise = promise
            )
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

  private fun storeResponseCookiesAndWait(url: URL, headers: List<String>) {
    if (headers.isEmpty()) {
      return
    }

    val completionLatch = CountDownLatch(headers.size)
    val storeError = AtomicReference<Exception?>(null)

    reactApplicationContext.runOnUiQueueThread {
      try {
        val cookieManager = getCookieManager()
        for (header in headers) {
          try {
            cookieManager.setCookie(url.toString(), header) {
              completionLatch.countDown()
            }
          } catch (e: Exception) {
            storeError.compareAndSet(null, e)
            completionLatch.countDown()
          }
        }
      } catch (e: Exception) {
        storeError.compareAndSet(null, e)
        while (completionLatch.count > 0) {
          completionLatch.countDown()
        }
      }
    }

    if (!completionLatch.await(FETCH_TIMEOUT_MILLISECONDS.toLong(), TimeUnit.MILLISECONDS)) {
      val timeoutError = SocketTimeoutException("Timed out while storing redirect cookies")
      throw CookieManagerException(
        CookieManagerErrorCode.STORAGE_ERROR,
        timeoutError.message ?: "Timed out while storing redirect cookies",
        timeoutError
      )
    }
    storeError.get()?.let { error ->
      throw CookieManagerException(
        CookieManagerErrorCode.STORAGE_ERROR,
        error.message ?: "Unable to store response cookies",
        error
      )
    }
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

  private fun storeResponseCookies(
    responseUrl: URL,
    headers: List<String>,
    cookies: List<ResponseCookie>,
    shouldFlush: Boolean,
    promise: Promise
  ) {
    val result = createResponseCookieList(cookies)
    if (!shouldFlush) {
      promise.resolve(result)
      return
    }

    var settled = false
    try {
      val cookieManager = getCookieManager()
      if (headers.isEmpty()) {
        flushAndResolve(cookieManager, result, promise)
        return
      }

      var remaining = headers.size

      for (header in headers) {
        cookieManager.setCookie(responseUrl.toString(), header) {
          remaining -= 1
          if (remaining == 0 && !settled) {
            settled = true
            flushAndResolve(cookieManager, result, promise)
          }
        }
      }
    } catch (e: Exception) {
      if (!settled) {
        settled = true
        promise.reject(CookieManagerErrorCode.STORAGE_ERROR.value, e)
      }
    }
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

  private fun getCookieManager(): CookieManager {
    // CookieManager's acceptance flag is application-wide state. Reading or
    // clearing the shared store must not override a policy chosen by the app.
    return CookieManager.getInstance()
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
    private const val INVALID_DOMAINS =
      "Cookie URL host %s and domain %s mismatched. The cookie won't set correctly."
    private const val FETCH_TIMEOUT_MILLISECONDS = 60_000
    private const val MAX_REDIRECTS = 20
    private const val HTTP_TEMPORARY_REDIRECT = 307
    private const val HTTP_PERMANENT_REDIRECT = 308

    private val USES_LEGACY_STORE = Build.VERSION.SDK_INT < Build.VERSION_CODES.LOLLIPOP
    private val HTTP_ONLY_SUPPORTED = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N
    private val NETWORK_EXECUTOR = Executors.newCachedThreadPool()
    private val PERSISTENCE_EXECUTOR = Executors.newSingleThreadExecutor()

    const val NAME = "CookieManager"
  }
}
