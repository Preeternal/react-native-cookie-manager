import Foundation
import React

@objc(CookieManagerImpl)
public class CookieManagerImpl: NSObject {
  private let formatter: DateFormatter
  private let cookieChangeObserver = CookieChangeObserver()

  public override init() {
    formatter = DateFormatter()
    formatter.locale = Locale(identifier: "en_US_POSIX")
    formatter.dateFormat = "yyyy-MM-dd'T'HH:mm:ss.SSSZZZZZ"
    super.init()
  }

  deinit {
    cookieChangeObserver.stop()
  }

  @objc(startCookieChangeObserving:)
  public func startCookieChangeObserving(
    _ handler: @escaping (String) -> Void
  ) {
    cookieChangeObserver.start { store in
      handler(store.rawValue)
    }
  }

  @objc(stopCookieChangeObserving)
  public func stopCookieChangeObserving() {
    cookieChangeObserver.stop()
  }

  @objc(set:cookie:useWebKit:validate:profile:resolve:reject:)
  public func set(
    url: NSString,
    cookie props: NSDictionary,
    useWebKit: Bool,
    validate: Bool,
    profile: String?,
    resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    guard let parsedUrl = URL(string: url as String) else {
      reject(CookieManagerErrorCode.invalidURL.rawValue, Self.invalidURLMissingHTTP, nil)
      return
    }
    let cookie: HTTPCookie
    do {
      cookie = try makeHTTPCookie(url: parsedUrl, props: props, validate: validate)
    } catch let error as CookieManagerInputError {
      reject(error.code.rawValue, error.localizedDescription, error)
      return
    } catch {
      reject(CookieManagerErrorCode.invalidCookie.rawValue, error.localizedDescription, error)
      return
    }

    if useWebKit {
      guard #available(iOS 11.0, *) else {
        reject(CookieManagerErrorCode.notSupported.rawValue, Self.notAvailableErrorMessage, nil)
        return
      }
      CookieStoreAccess.set(cookie, in: .webKit) { result in
        switch result {
        case .success:
          resolve(true)
        case let .failure(error):
          self.rejectStorageError(error, reject: reject)
        }
      }
    } else {
      CookieStoreAccess.set(cookie, in: .foundation) { result in
        switch result {
        case .success:
          resolve(true)
        case let .failure(error):
          self.rejectStorageError(error, reject: reject)
        }
      }
    }
  }

  @objc(copyCookies:source:destination:filter:resolve:reject:)
  public func copyCookies(
    url: NSString,
    source: String,
    destination: String,
    filter: NSDictionary,
    resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    guard let target = URL(string: url as String),
          let scheme = target.scheme?.lowercased(), ["http", "https"].contains(scheme),
          target.host?.isEmpty == false else {
      reject(CookieManagerErrorCode.invalidURL.rawValue, Self.invalidURLMissingHTTP, nil)
      return
    }
    guard (source == "foundation" && destination == "webKit") ||
          (source == "webKit" && destination == "foundation") else {
      reject(CookieManagerErrorCode.invalidCookie.rawValue, "Invalid copy direction", nil)
      return
    }
    let selection: CookieFilter?
    do {
      selection = try makeOptionalCookieFilter(filter)
    } catch {
      reject(CookieManagerErrorCode.invalidCookie.rawValue, error.localizedDescription, error)
      return
    }
    let from: CookieStoreKind = source == "webKit" ? .webKit : .foundation
    let to: CookieStoreKind = destination == "webKit" ? .webKit : .foundation
    CookieStoreAccess.load(
      for: target,
      from: from,
      domainMatches: CookieDomainLogic.isMatchingDomain,
      matchURL: true
    ) { result in
      switch result {
      case let .failure(error):
        self.rejectStorageError(error, reject: reject)
      case let .success(cookies):
        let selected = cookies.filter { selection?.matches($0) ?? true }
        // The public API has no portable partition key. Never recreate a
        // known partitioned cookie in a different storage context.
        if selected.contains(where: { cookie in
          cookie.properties?.keys.contains { $0.rawValue.lowercased().contains("partition") } == true
        }) {
          reject(CookieManagerErrorCode.notSupported.rawValue, "Cannot copy partitioned cookies", nil)
          return
        }
        let items = selected.enumerated().map {
          CookieBatchWriteItem(index: $0.offset, name: $0.element.name, value: $0.element)
        }
        CookieBatchWriteLogic.execute(
          items: items,
          operation: "copyCookies",
          setter: { cookie, done in CookieStoreAccess.set(cookie, in: to, completion: done) },
          flush: { done in done(.success(())) },
          completion: { writeResult in
            switch writeResult {
            case .success:
              resolve(items.count)
            case let .failure(error):
              self.rejectStorageError(error, reject: reject)
            }
          }
        )
      }
    }
  }

  @objc(setMany:cookies:useWebKit:validate:profile:resolve:reject:)
  public func setMany(
    url: NSString,
    cookies props: NSArray,
    useWebKit: Bool,
    validate: Bool,
    profile: String?,
    resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    if props.count == 0 {
      resolve(true)
      return
    }

    guard
      let parsedUrl = URL(string: url as String),
      parsedUrl.host?.isEmpty == false
    else {
      reject(CookieManagerErrorCode.invalidURL.rawValue, Self.invalidURLMissingHTTP, nil)
      return
    }

    var preparedCookies: [CookieBatchWriteItem<HTTPCookie>] = []
    preparedCookies.reserveCapacity(props.count)
    for index in 0..<props.count {
      let cookieProps = props[index] as? NSDictionary
      let name = cookieProps?["name"] as? String
      guard let cookieProps else {
        let error = batchCookieInputError(
          index: index,
          name: name,
          error: CookieManagerInputError(
            code: .invalidCookie,
            message: "Cookie must be an object"
          )
        )
        reject(error.code.rawValue, error.localizedDescription, error)
        return
      }

      do {
        let cookie = try makeHTTPCookie(url: parsedUrl, props: cookieProps, validate: validate)
        preparedCookies.append(
          CookieBatchWriteItem(index: index, name: cookie.name, value: cookie)
        )
      } catch {
        let batchError = batchCookieInputError(index: index, name: name, error: error)
        reject(batchError.code.rawValue, batchError.localizedDescription, batchError)
        return
      }
    }

    let store: CookieStoreKind = useWebKit ? .webKit : .foundation
    if useWebKit {
      guard #available(iOS 11.0, *) else {
        reject(CookieManagerErrorCode.notSupported.rawValue, Self.notAvailableErrorMessage, nil)
        return
      }
    }

    CookieBatchWriteLogic.execute(
      items: preparedCookies,
      setter: { cookie, completion in
        CookieStoreAccess.set(cookie, in: store, completion: completion)
      },
      flush: { completion in
        completion(.success(()))
      },
      completion: { result in
        switch result {
        case .success:
          resolve(true)
        case let .failure(error):
          self.rejectStorageError(error, reject: reject)
        }
      }
    )
  }

  @objc(setFromResponse:cookie:profile:resolve:reject:)
  public func setFromResponse(
    url: NSString,
    cookie: String,
    profile: String?,
    resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    guard
      let parsedUrl = URL(string: url as String),
      parsedUrl.host?.isEmpty == false
    else {
      reject(CookieManagerErrorCode.invalidURL.rawValue, Self.invalidURLMissingHTTP, nil)
      return
    }
    do {
      try CookieValidationLogic.validateRawSetCookieHeader(cookie)
    } catch {
      reject(CookieManagerErrorCode.invalidCookie.rawValue, error.localizedDescription, error)
      return
    }
    let cookies = HTTPCookie.cookies(withResponseHeaderFields: ["Set-Cookie": cookie], for: parsedUrl)
    for cookieItem in cookies {
      CookieStoreAccess.set(cookieItem, in: .foundation) { _ in }
    }
    resolve(true)
  }

  @objc(getFromResponse:profile:resolve:reject:)
  public func getFromResponse(
    url: NSString,
    profile: String?,
    resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    guard
      let parsedUrl = URL(string: url as String),
      let scheme = parsedUrl.scheme?.lowercased(),
      ["http", "https"].contains(scheme),
      parsedUrl.host != nil
    else {
      reject(CookieManagerErrorCode.invalidURL.rawValue, Self.invalidURLMissingHTTP, nil)
      return
    }
    let request = URLRequest(url: parsedUrl)
    URLSession.shared.dataTask(with: request) { _, response, error in
      if let error {
        reject(CookieManagerErrorCode.networkError.rawValue, error.localizedDescription, error)
        return
      }

      guard
        let httpResponse = response as? HTTPURLResponse,
        let headerFields = httpResponse.allHeaderFields as? [String: String]
      else {
        reject(CookieManagerErrorCode.networkError.rawValue, "Invalid response", nil)
        return
      }

      let responseURL = httpResponse.url ?? parsedUrl
      let cookies = HTTPCookie.cookies(withResponseHeaderFields: headerFields, for: responseURL)
      var result: [String: Any] = [:]
      cookies.forEach { cookie in
        result[cookie.name] = self.createCookieData(cookie)
        CookieStoreAccess.set(cookie, in: .foundation) { _ in }
      }
      resolve(result)
    }.resume()
  }

  @objc(get:useWebKit:matchURL:profile:filter:resolve:reject:)
  public func get(
    url: NSString,
    useWebKit: Bool,
    matchURL: Bool,
    profile: String?,
    filter: NSDictionary?,
    resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    let cookieFilter: CookieFilter?
    do {
      cookieFilter = try makeOptionalCookieFilter(filter)
    } catch let error as CookieManagerInputError {
      reject(error.code.rawValue, error.localizedDescription, error)
      return
    } catch {
      reject(CookieManagerErrorCode.invalidCookie.rawValue, error.localizedDescription, error)
      return
    }

    loadCookies(
      url: url,
      useWebKit: useWebKit,
      matchURL: matchURL,
      reject: reject
    ) { cookies in
      switch cookies {
      case let .success(cookies):
        let filteredCookies = cookieFilter.map { filter in cookies.filter(filter.matches) } ?? cookies
        resolve(self.createCookieList(filteredCookies))
      case let .failure(error):
        self.rejectStorageError(error, reject: reject)
      }
    }
  }

  @objc(getAsArray:useWebKit:matchURL:profile:filter:resolve:reject:)
  public func getAsArray(
    url: NSString,
    useWebKit: Bool,
    matchURL: Bool,
    profile: String?,
    filter: NSDictionary?,
    resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    let cookieFilter: CookieFilter?
    do {
      cookieFilter = try makeOptionalCookieFilter(filter)
    } catch let error as CookieManagerInputError {
      reject(error.code.rawValue, error.localizedDescription, error)
      return
    } catch {
      reject(CookieManagerErrorCode.invalidCookie.rawValue, error.localizedDescription, error)
      return
    }

    loadCookies(
      url: url,
      useWebKit: useWebKit,
      matchURL: matchURL,
      reject: reject
    ) { cookies in
      switch cookies {
      case let .success(cookies):
        let filteredCookies = cookieFilter.map { filter in cookies.filter(filter.matches) } ?? cookies
        resolve(self.createCookieArray(filteredCookies))
      case let .failure(error):
        self.rejectStorageError(error, reject: reject)
      }
    }
  }

  @objc(getCookieHeader:useWebKit:profile:filter:resolve:reject:)
  public func getCookieHeader(
    url: NSString,
    useWebKit: Bool,
    profile: String?,
    filter: NSDictionary?,
    resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    guard let parsedUrl = URL(string: url as String) else {
      reject(CookieManagerErrorCode.invalidURL.rawValue, Self.invalidURLMissingHTTP, nil)
      return
    }

    let cookieFilter: CookieFilter?
    do {
      cookieFilter = try makeOptionalCookieFilter(filter)
    } catch let error as CookieManagerInputError {
      reject(error.code.rawValue, error.localizedDescription, error)
      return
    } catch {
      reject(CookieManagerErrorCode.invalidCookie.rawValue, error.localizedDescription, error)
      return
    }

    if useWebKit {
      guard #available(iOS 11.0, *) else {
        reject(CookieManagerErrorCode.notSupported.rawValue, Self.notAvailableErrorMessage, nil)
        return
      }
      guard parsedUrl.host?.isEmpty == false else {
        reject(CookieManagerErrorCode.invalidURL.rawValue, Self.invalidURLMissingHTTP, nil)
        return
      }

      CookieStoreAccess.loadAll(from: .webKit) { result in
        switch result {
        case let .success(cookies):
          let matchingCookies = CookieHeaderLogic.matchingWebKitCookies(
            for: parsedUrl,
            from: cookies
          )
          let filteredCookies = cookieFilter.map { filter in matchingCookies.filter(filter.matches) } ?? matchingCookies
          resolve(CookieHeaderLogic.headerValue(for: filteredCookies))
        case let .failure(error):
          self.rejectStorageError(error, reject: reject)
        }
      }
    } else {
      let cookies = HTTPCookieStorage.shared.cookies(for: parsedUrl) ?? []
      let filteredCookies = cookieFilter.map { filter in cookies.filter(filter.matches) } ?? cookies
      resolve(CookieHeaderLogic.headerValue(for: filteredCookies))
    }
  }

  @objc(clearAll:profile:resolve:reject:)
  public func clearAll(
    useWebKit: Bool,
    profile: String?,
    resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    if useWebKit {
      guard #available(iOS 11.0, *) else {
        reject(CookieManagerErrorCode.notSupported.rawValue, Self.notAvailableErrorMessage, nil)
        return
      }
      clearWebKitCookies { result in
        switch result {
        case .success:
          resolve(true)
        case let .failure(error):
          self.rejectStorageError(error, reject: reject)
        }
      }
    } else {
      clearFoundationCookies()
      resolve(true)
    }
  }

  @objc(clearAllStoresWithResolve:reject:)
  public func clearAllStores(
    resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    guard #available(iOS 11.0, *) else {
      reject(CookieManagerErrorCode.notSupported.rawValue, Self.notAvailableErrorMessage, nil)
      return
    }

    CookieStoreClearLogic.clearAllStores(
      clearFoundation: {
        self.clearFoundationCookies()
      },
      clearWebKit: { completion in
        self.clearWebKitCookies(completion: completion)
      },
      completion: { result in
        switch result {
        case .success:
          resolve(true)
        case let .failure(error):
          self.rejectStorageError(error, reject: reject)
        }
      }
    )
  }

  @objc(clearByName:name:useWebKit:profile:resolve:reject:)
  public func clearByName(
    url: NSString,
    name: String,
    useWebKit: Bool,
    profile: String?,
    resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    guard let parsedUrl = URL(string: url as String) else {
      reject(CookieManagerErrorCode.invalidURL.rawValue, Self.invalidURLMissingHTTP, nil)
      return
    }
    if useWebKit {
      guard #available(iOS 11.0, *) else {
        reject(CookieManagerErrorCode.notSupported.rawValue, Self.notAvailableErrorMessage, nil)
        return
      }
      guard let topLevelDomain = parsedUrl.host, !topLevelDomain.isEmpty else {
        reject(CookieManagerErrorCode.invalidURL.rawValue, Self.invalidURLMissingHTTP, nil)
        return
      }

      CookieStoreAccess.loadAll(from: .webKit) { result in
        switch result {
        case let .failure(error):
          self.rejectStorageError(error, reject: reject)
        case let .success(allCookies):
          let matchingCookies = allCookies.filter { cookie in
            cookie.name == name &&
              CookieDomainLogic.isMatchingDomain(
                originDomain: topLevelDomain,
                cookieDomain: cookie.domain
              )
          }

          guard !matchingCookies.isEmpty else {
            resolve(false)
            return
          }

          let deletionGroup = DispatchGroup()
          let errorLock = NSLock()
          var deletionError: Error?
          for cookie in matchingCookies {
            deletionGroup.enter()
            CookieStoreAccess.delete(cookie, from: .webKit) { result in
              if case let .failure(error) = result {
                errorLock.lock()
                deletionError = deletionError ?? error
                errorLock.unlock()
              }
              deletionGroup.leave()
            }
          }

          deletionGroup.notify(queue: .main) {
            errorLock.lock()
            let error = deletionError
            errorLock.unlock()
            if let error {
              self.rejectStorageError(error, reject: reject)
            } else {
              resolve(true)
            }
          }
        }
      }
    } else {
      CookieStoreAccess.loadAll(from: .foundation) { result in
        switch result {
        case let .failure(error):
          self.rejectStorageError(error, reject: reject)
        case let .success(cookies):
          let matchingCookies = cookies.filter { cookie in
            if cookie.name == name,
               let host = parsedUrl.host,
               CookieDomainLogic.isMatchingDomain(originDomain: host, cookieDomain: cookie.domain) {
              return true
            }
            return false
          }
          matchingCookies.forEach { cookie in
            CookieStoreAccess.delete(cookie, from: .foundation) { _ in }
          }
          resolve(!matchingCookies.isEmpty)
        }
      }
    }
  }

  @objc(clearCookies:filter:useWebKit:profile:resolve:reject:)
  public func clearCookies(
    url: NSString,
    filter: NSDictionary,
    useWebKit: Bool,
    profile: String?,
    resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    guard
      let parsedUrl = URL(string: url as String),
      parsedUrl.host?.isEmpty == false
    else {
      reject(CookieManagerErrorCode.invalidURL.rawValue, Self.invalidURLMissingHTTP, nil)
      return
    }

    let cookieFilter: CookieFilter
    do {
      cookieFilter = try makeCookieFilter(filter)
    } catch let error as CookieManagerInputError {
      reject(error.code.rawValue, error.localizedDescription, error)
      return
    } catch {
      reject(CookieManagerErrorCode.invalidCookie.rawValue, error.localizedDescription, error)
      return
    }

    if useWebKit {
      guard #available(iOS 11.0, *) else {
        reject(CookieManagerErrorCode.notSupported.rawValue, Self.notAvailableErrorMessage, nil)
        return
      }
      CookieStoreAccess.loadAll(from: .webKit) { result in
        self.deleteFilteredCookies(
          result: result,
          filter: cookieFilter,
          store: .webKit,
          resolve: resolve,
          reject: reject
        )
      }
    } else {
      CookieStoreAccess.loadAll(from: .foundation) { result in
        self.deleteFilteredCookies(
          result: result,
          filter: cookieFilter,
          store: .foundation,
          resolve: resolve,
          reject: reject
        )
      }
    }
  }

  @objc(getAll:filter:resolve:reject:)
  public func getAll(
    useWebKit: Bool,
    filter: NSDictionary?,
    resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    let cookieFilter: CookieFilter?
    do {
      cookieFilter = try makeOptionalCookieFilter(filter)
    } catch let error as CookieManagerInputError {
      reject(error.code.rawValue, error.localizedDescription, error)
      return
    } catch {
      reject(CookieManagerErrorCode.invalidCookie.rawValue, error.localizedDescription, error)
      return
    }

    loadAllCookies(useWebKit: useWebKit, reject: reject) { result in
      switch result {
      case let .success(cookies):
        let filteredCookies = cookieFilter.map { filter in cookies.filter(filter.matches) } ?? cookies
        resolve(self.createCookieList(filteredCookies))
      case let .failure(error):
        self.rejectStorageError(error, reject: reject)
      }
    }
  }

  @objc(getAllAsArray:filter:resolve:reject:)
  public func getAllAsArray(
    useWebKit: Bool,
    filter: NSDictionary?,
    resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    let cookieFilter: CookieFilter?
    do {
      cookieFilter = try makeOptionalCookieFilter(filter)
    } catch let error as CookieManagerInputError {
      reject(error.code.rawValue, error.localizedDescription, error)
      return
    } catch {
      reject(CookieManagerErrorCode.invalidCookie.rawValue, error.localizedDescription, error)
      return
    }

    loadAllCookies(useWebKit: useWebKit, reject: reject) { result in
      switch result {
      case let .success(cookies):
        let filteredCookies = cookieFilter.map { filter in cookies.filter(filter.matches) } ?? cookies
        resolve(self.createCookieArray(filteredCookies))
      case let .failure(error):
        self.rejectStorageError(error, reject: reject)
      }
    }
  }

  private func loadAllCookies(
    useWebKit: Bool,
    reject: @escaping RCTPromiseRejectBlock,
    completion: @escaping (Result<[HTTPCookie], Error>) -> Void
  ) {
    if useWebKit {
      guard #available(iOS 11.0, *) else {
        reject(CookieManagerErrorCode.notSupported.rawValue, Self.notAvailableErrorMessage, nil)
        return
      }
      CookieStoreAccess.loadAll(from: .webKit, completion: completion)
    } else {
      CookieStoreAccess.loadAll(from: .foundation, completion: completion)
    }
  }

  private func deleteFilteredCookies(
    result: Result<[HTTPCookie], Error>,
    filter: CookieFilter,
    store: CookieStoreKind,
    resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    switch result {
    case let .failure(error):
      rejectStorageError(error, reject: reject)
    case let .success(cookies):
      let matchingCookies = cookies.filter { filter.matches($0) }
      if matchingCookies.isEmpty {
        resolve(nil)
        return
      }

      let deletionGroup = DispatchGroup()
      let errorLock = NSLock()
      var deletionError: Error?

      for cookie in matchingCookies {
        deletionGroup.enter()
        CookieStoreAccess.delete(cookie, from: store) { result in
          if case let .failure(error) = result {
            errorLock.lock()
            deletionError = deletionError ?? error
            errorLock.unlock()
          }
          deletionGroup.leave()
        }
      }

      deletionGroup.notify(queue: .main) {
        errorLock.lock()
        let error = deletionError
        errorLock.unlock()
        if let error {
          self.rejectStorageError(error, reject: reject)
        } else {
          resolve(nil)
        }
      }
    }
  }

  @objc(flush:resolve:reject:)
  public func flush(
    profile: String?,
    resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    resolve(true)
  }

  private func clearFoundationCookies() {
    CookieStoreAccess.clearAll(from: .foundation) { _ in }
  }

  @available(iOS 11.0, *)
  private func clearWebKitCookies(
    completion: @escaping (Result<Void, Error>) -> Void
  ) {
    CookieStoreAccess.clearAll(from: .webKit, completion: completion)
  }

  @objc(removeSessionCookiesWithClearFoundation:clearWebKit:profile:resolve:reject:)
  public func removeSessionCookies(
    clearFoundation: Bool,
    clearWebKit: Bool,
    profile: String?,
    resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    var foundationCookies: [HTTPCookie] = []
    CookieStoreAccess.loadAll(from: .foundation) { result in
      if case let .success(cookies) = result {
        foundationCookies = cookies
      }
    }
    CookieSessionLogic.removeSessionCookies(
      foundationCookies: foundationCookies,
      clearFoundation: clearFoundation,
      clearWebKit: clearWebKit,
      deleteFoundation: { cookie in
        CookieStoreAccess.delete(cookie, from: .foundation) { _ in }
      },
      loadWebKitCookies: { completion in
        guard #available(iOS 11.0, *) else {
          completion(.success([]))
          return
        }
        CookieStoreAccess.loadAll(from: .webKit, completion: completion)
      },
      deleteWebKitCookie: { cookie, completion in
        guard #available(iOS 11.0, *) else {
          completion(.success(()))
          return
        }
        CookieStoreAccess.delete(cookie, from: .webKit, completion: completion)
      }
    ) { result in
      switch result {
      case let .success(removed):
        resolve(removed)
      case let .failure(error):
        self.rejectStorageError(error, reject: reject)
      }
    }
  }

  @objc(deleteProfile:resolve:reject:)
  public func deleteProfile(
    profile: String,
    resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    reject(
      CookieManagerErrorCode.notSupported.rawValue,
      "Named cookie profiles are only supported on Android",
      nil
    )
  }

  @objc(deleteAllProfilesWithResolve:reject:)
  public func deleteAllProfiles(
    resolve: @escaping RCTPromiseResolveBlock,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    reject(
      CookieManagerErrorCode.notSupported.rawValue,
      "Named cookie profiles are only supported on Android",
      nil
    )
  }

  private func loadCookies(
    url: NSString,
    useWebKit: Bool,
    matchURL: Bool,
    reject: @escaping RCTPromiseRejectBlock,
    completion: @escaping (Result<[HTTPCookie], Error>) -> Void
  ) {
    guard let parsedUrl = URL(string: url as String) else {
      reject(CookieManagerErrorCode.invalidURL.rawValue, Self.invalidURLMissingHTTP, nil)
      return
    }

    if useWebKit {
      guard #available(iOS 11.0, *) else {
        reject(CookieManagerErrorCode.notSupported.rawValue, Self.notAvailableErrorMessage, nil)
        return
      }

      guard parsedUrl.host?.isEmpty == false else {
        reject(CookieManagerErrorCode.invalidURL.rawValue, Self.invalidURLMissingHTTP, nil)
        return
      }

      CookieStoreAccess.load(
        for: parsedUrl,
        from: .webKit,
        domainMatches: CookieDomainLogic.isMatchingDomain,
        matchURL: matchURL,
        completion: completion
      )
    } else {
      CookieStoreAccess.load(
        for: parsedUrl,
        from: .foundation,
        domainMatches: CookieDomainLogic.isMatchingDomain,
        completion: completion
      )
    }
  }

  private func rejectStorageError(
    _ error: Error,
    reject: @escaping RCTPromiseRejectBlock
  ) {
    reject(
      CookieManagerErrorCode.storageError.rawValue,
      error.localizedDescription,
      error
    )
  }

  private func batchCookieInputError(
    index: Int,
    name: String?,
    error: Error
  ) -> CookieManagerInputError {
    let code = (error as? CookieManagerInputError)?.code ?? .invalidCookie
    return CookieManagerInputError(
      code: code,
      message: batchFailureMessage(index: index, name: name, detail: error.localizedDescription),
      underlyingError: error
    )
  }

  private func batchFailureMessage(index: Int, name: String?, detail: String?) -> String {
    let namePart = name.map { " name '\($0)'" } ?? ""
    let detailPart = detail.map { $0.isEmpty ? "" : ": \($0)" } ?? ""
    return "setMany failed at cookie index \(index)\(namePart); earlier cookies may already be stored\(detailPart)"
  }

  private func createCookieList(_ cookies: [HTTPCookie]) -> [String: Any] {
    CookieCollectionLogic.asDictionary(
      cookies,
      name: { $0.name },
      transform: createCookieData
    )
  }

  private func createCookieArray(_ cookies: [HTTPCookie]) -> [[String: Any]] {
    CookieCollectionLogic.asArray(cookies, transform: createCookieData)
  }

  private func makeHTTPCookie(
    url: URL,
    props: NSDictionary,
    validate: Bool
  ) throws -> HTTPCookie {
    guard let topLevelDomain = url.host, !topLevelDomain.isEmpty else {
      throw CookieManagerInputError(
        code: .invalidURL,
        message: Self.invalidURLMissingHTTP
      )
    }

    guard
      let name = props["name"] as? String,
      let value = props["value"] as? String
    else {
      throw CookieManagerInputError(
        code: .invalidCookie,
        message: "Missing name or value"
      )
    }

    let path = (props["path"] as? String).flatMap { $0.isEmpty ? nil : $0 } ?? "/"
    var domain = CookieDomainLogic.normalizedInputDomain(props["domain"] as? String)
    let version = props["version"] as? String
    let expires = props["expires"] as? String
    let sameSite = props["sameSite"] as? String
    let secure = props["secure"] as? Bool ?? false
    let httpOnly = props["httpOnly"] as? Bool ?? false

    do {
      try CookieValidationLogic.validateStructuredFieldTypes(props)
      try CookieValidationLogic.validateStructuredStrings(
        name: name,
        value: value,
        domain: domain,
        path: props["path"] as? String,
        version: version,
        expires: expires,
        sameSite: sameSite,
        validate: validate,
        parseDate: parseDate
      )
    } catch {
      throw CookieManagerInputError(
        code: .invalidCookie,
        message: error.localizedDescription,
        underlyingError: error
      )
    }

    if let rawDomain = domain {
      if !CookieDomainLogic.isMatchingDomain(originDomain: topLevelDomain, cookieDomain: rawDomain) {
        let reason = String(format: Self.invalidDomains, topLevelDomain, rawDomain)
        throw CookieManagerInputError(code: .domainMismatch, message: reason)
      }
      domain = rawDomain
    } else {
      domain = topLevelDomain
    }

    var cookieProperties: [HTTPCookiePropertyKey: Any] = [
      .name: name,
      .value: value,
      .path: path,
      .domain: domain ?? topLevelDomain,
    ]

    if let version {
      cookieProperties[.version] = version
    }
    do {
      try CookieAttributeLogic.apply(
        props: props,
        secure: secure,
        to: &cookieProperties,
        parseDate: parseDate
      )
    } catch {
      throw CookieManagerInputError(
        code: .invalidCookie,
        message: error.localizedDescription,
        underlyingError: error
      )
    }
    if secure {
      cookieProperties[.secure] = secure
    }
    if httpOnly {
      cookieProperties[HTTPCookiePropertyKey("HttpOnly")] = httpOnly
    }

    if let cookie = HTTPCookie(properties: cookieProperties) {
      return cookie
    }

    throw CookieManagerInputError(
      code: .invalidCookie,
      message: "Unable to create cookie"
    )
  }

  private func makeCookieFilter(_ props: NSDictionary) throws -> CookieFilter {
    let knownFields: Set<String> = ["name", "domain", "path", "secure", "hostOnly"]
    for key in props.allKeys {
      guard let key = key as? String, knownFields.contains(key) else {
        throw CookieManagerInputError(
          code: .invalidCookie,
          message: "Unknown cookie filter field: \(key)"
        )
      }
    }

    let name = try filterString(props, key: "name")
    let domain = try filterString(props, key: "domain")
    let path = try filterString(props, key: "path")
    func flag(_ key: String) throws -> Bool? {
      guard let value = props[key] else { return nil }
      guard let flag = value as? Bool else {
        throw CookieManagerInputError(
          code: .invalidCookie,
          message: "Cookie filter \(key) must be a boolean"
        )
      }
      return flag
    }
    let secure = try flag("secure")
    let hostOnly = try flag("hostOnly")

    if name == nil && domain == nil && path == nil && secure == nil && hostOnly == nil {
      throw CookieManagerInputError(
        code: .invalidCookie,
        message: "Cookie filter must contain at least one field"
      )
    }
    if name == "" {
      throw CookieManagerInputError(code: .invalidCookie, message: "Cookie filter name must not be empty")
    }
    if domain == "" {
      throw CookieManagerInputError(code: .invalidCookie, message: "Cookie filter domain must not be empty")
    }
    if let path, !path.hasPrefix("/") {
      throw CookieManagerInputError(
        code: .invalidCookie,
        message: "Cookie filter path must start with \"/\""
      )
    }

    return CookieFilter(name: name, domain: domain, path: path, secure: secure, hostOnly: hostOnly)
  }

  private func makeOptionalCookieFilter(_ props: NSDictionary?) throws -> CookieFilter? {
    guard let props else {
      return nil
    }
    if props.count == 0 {
      return nil
    }
    return try makeCookieFilter(props)
  }

  private func filterString(_ props: NSDictionary, key: String) throws -> String? {
    guard let value = props[key] else {
      return nil
    }
    guard let stringValue = value as? String else {
      throw CookieManagerInputError(
        code: .invalidCookie,
        message: "Cookie filter \(key) must be a string"
      )
    }
    return stringValue
  }

  private func createCookieData(_ cookie: HTTPCookie) -> [String: Any] {
    var cookieData: [String: Any] = [
      "name": cookie.name,
      "value": cookie.value,
      "path": cookie.path,
      "domain": cookie.domain,
      "version": "\(cookie.version)",
      "secure": cookie.isSecure,
      "httpOnly": cookie.isHTTPOnly,
    ]

    if let expiresDate = cookie.expiresDate {
      cookieData["expires"] = formatter.string(from: expiresDate)
    }
    if let sameSite = CookieAttributeLogic.sameSiteValue(from: cookie) {
      cookieData["sameSite"] = sameSite
    }

    return cookieData
  }

  private func parseDate(_ dateString: String) -> Date? {
    formatter.date(from: dateString)
  }

  private static let notAvailableErrorMessage =
    "WebKit/WebKit-Components are only available with iOS11 and higher!"
  private static let invalidURLMissingHTTP =
    "Invalid URL: It may be missing a protocol (ex. http:// or https://)."
  private static let invalidDomains =
    "Cookie URL host %@ and domain %@ mismatched. The cookie won't set correctly."
}

