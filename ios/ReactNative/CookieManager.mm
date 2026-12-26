#import "CookieManager.h"

// SwiftPM exposes the implementation as its own module, while CocoaPods
// generates the header under the pod target's module name.
#if defined(SWIFT_PACKAGE)
// SwiftPM does not expose the generated Swift compatibility header to a
// dependent Objective-C++ target when C++ modules are disabled. Declare the
// stable Objective-C surface exported by CookieManagerImpl instead.
@interface CookieManagerImpl : NSObject
- (void)startCookieChangeObserving:(void (^)(NSString *store))handler;
- (void)stopCookieChangeObserving;
- (void)set:(NSString *)url
         cookie:(NSDictionary *)cookie
      useWebKit:(BOOL)useWebKit
        validate:(BOOL)validate
         profile:(NSString *)profile
        resolve:(RCTPromiseResolveBlock)resolve
         reject:(RCTPromiseRejectBlock)reject;
- (void)copyCookies:(NSString *)url
             source:(NSString *)source
        destination:(NSString *)destination
             filter:(NSDictionary *)filter
            resolve:(RCTPromiseResolveBlock)resolve
             reject:(RCTPromiseRejectBlock)reject;
- (void)setMany:(NSString *)url
        cookies:(NSArray *)cookies
      useWebKit:(BOOL)useWebKit
        validate:(BOOL)validate
         profile:(NSString *)profile
        resolve:(RCTPromiseResolveBlock)resolve
         reject:(RCTPromiseRejectBlock)reject;
- (void)setFromResponse:(NSString *)url
                 cookie:(NSString *)cookie
                profile:(NSString *)profile
                resolve:(RCTPromiseResolveBlock)resolve
                 reject:(RCTPromiseRejectBlock)reject;
- (void)getFromResponse:(NSString *)url
                profile:(NSString *)profile
                resolve:(RCTPromiseResolveBlock)resolve
                 reject:(RCTPromiseRejectBlock)reject;
- (void)get:(NSString *)url
       useWebKit:(BOOL)useWebKit
     matchURL:(BOOL)matchURL
      profile:(NSString *)profile
        filter:(NSDictionary *)filter
         resolve:(RCTPromiseResolveBlock)resolve
          reject:(RCTPromiseRejectBlock)reject;
- (void)getAsArray:(NSString *)url
          useWebKit:(BOOL)useWebKit
        matchURL:(BOOL)matchURL
        profile:(NSString *)profile
          filter:(NSDictionary *)filter
            resolve:(RCTPromiseResolveBlock)resolve
             reject:(RCTPromiseRejectBlock)reject;
- (void)getCookieHeader:(NSString *)url
               useWebKit:(BOOL)useWebKit
                 profile:(NSString *)profile
                  filter:(NSDictionary *)filter
                 resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject;
- (void)clearAll:(BOOL)useWebKit
         profile:(NSString *)profile
         resolve:(RCTPromiseResolveBlock)resolve
          reject:(RCTPromiseRejectBlock)reject;
- (void)clearAllStoresWithResolve:(RCTPromiseResolveBlock)resolve
                           reject:(RCTPromiseRejectBlock)reject;
- (void)clearByName:(NSString *)url
               name:(NSString *)name
          useWebKit:(BOOL)useWebKit
           profile:(NSString *)profile
            resolve:(RCTPromiseResolveBlock)resolve
             reject:(RCTPromiseRejectBlock)reject;
- (void)clearCookies:(NSString *)url
              filter:(NSDictionary *)filter
           useWebKit:(BOOL)useWebKit
            profile:(NSString *)profile
             resolve:(RCTPromiseResolveBlock)resolve
              reject:(RCTPromiseRejectBlock)reject;
- (void)getAll:(BOOL)useWebKit
        filter:(NSDictionary *)filter
       resolve:(RCTPromiseResolveBlock)resolve
        reject:(RCTPromiseRejectBlock)reject;
- (void)getAllAsArray:(BOOL)useWebKit
              filter:(NSDictionary *)filter
              resolve:(RCTPromiseResolveBlock)resolve
               reject:(RCTPromiseRejectBlock)reject;
- (void)flush:(NSString *)profile
       resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject;
- (void)removeSessionCookiesWithClearFoundation:(BOOL)clearFoundation
                                     clearWebKit:(BOOL)clearWebKit
                                         profile:(NSString *)profile
                                         resolve:(RCTPromiseResolveBlock)resolve
                                          reject:(RCTPromiseRejectBlock)reject;
- (void)deleteProfile:(NSString *)profile
              resolve:(RCTPromiseResolveBlock)resolve
               reject:(RCTPromiseRejectBlock)reject;
- (void)deleteAllProfilesWithResolve:(RCTPromiseResolveBlock)resolve
                              reject:(RCTPromiseRejectBlock)reject;
@end
#elif __has_include(<CookieManager/CookieManager-Swift.h>)
#import <CookieManager/CookieManager-Swift.h>
#elif __has_include("CookieManager-Swift.h")
#import "CookieManager-Swift.h"
#else
#error "CookieManager Swift module not found; ensure CocoaPods or SwiftPM is configured"
#endif

@interface CookieManager ()
@property(nonatomic, strong) CookieManagerImpl *impl;
@end

@implementation CookieManager {
  CookieManagerImpl *_impl;
}

+ (NSString *)moduleName
{
  return @"CookieManager";
}

- (instancetype)init
{
  if (self = [super init]) {
    _impl = [CookieManagerImpl new];
  }
  return self;
}

- (void)invalidate
{
  [_impl stopCookieChangeObserving];
}

- (void)startCookieChangeObserving
{
  __weak CookieManager *weakSelf = self;
  [_impl startCookieChangeObserving:^(NSString *store) {
    CookieManager *strongSelf = weakSelf;
    if (strongSelf == nil) {
      return;
    }
    [strongSelf emitOnCookieChange:@{ @"iosCookieStore" : store }];
  }];
}

- (void)stopCookieChangeObserving
{
  [_impl stopCookieChangeObserving];
}

#pragma mark - Shared helpers

- (void)handleSetWithUrlString:(NSString *)url
                        props:(NSDictionary *)props
                     useWebKit:(BOOL)useWebKit
                       validate:(BOOL)validate
                        profile:(NSString *)profile
                       resolve:(RCTPromiseResolveBlock)resolve
                        reject:(RCTPromiseRejectBlock)reject
{
  [_impl set:url
       cookie:props
     useWebKit:useWebKit
       validate:validate
        profile:profile
       resolve:resolve
        reject:reject];
}

- (void)handleSetFromResponse:(NSString *)url
                       cookie:(NSString *)cookie
                       profile:(NSString *)profile
                      resolve:(RCTPromiseResolveBlock)resolve
                       reject:(RCTPromiseRejectBlock)reject
{
  [_impl setFromResponse:url cookie:cookie profile:profile resolve:resolve reject:reject];
}

- (void)handleGetFromResponse:(NSString *)url
                      profile:(NSString *)profile
                      resolve:(RCTPromiseResolveBlock)resolve
                       reject:(RCTPromiseRejectBlock)reject
{
  [_impl getFromResponse:url profile:profile resolve:resolve reject:reject];
}

- (void)handleGet:(NSString *)url
         useWebKit:(BOOL)useWebKit
       matchURL:(BOOL)matchURL
       profile:(NSString *)profile
         filter:(NSDictionary *)filter
           resolve:(RCTPromiseResolveBlock)resolve
            reject:(RCTPromiseRejectBlock)reject
{
  [_impl get:url
       useWebKit:useWebKit
       matchURL:matchURL
       profile:profile
        filter:filter
      resolve:resolve
       reject:reject];
}

- (void)handleGetAsArray:(NSString *)url
               useWebKit:(BOOL)useWebKit
             matchURL:(BOOL)matchURL
             profile:(NSString *)profile
              filter:(NSDictionary *)filter
                 resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject
{
  [_impl getAsArray:url
          useWebKit:useWebKit
        matchURL:matchURL
            profile:profile
             filter:filter
           resolve:resolve
            reject:reject];
}

- (void)handleGetCookieHeader:(NSString *)url
                    useWebKit:(BOOL)useWebKit
                      profile:(NSString *)profile
                       filter:(NSDictionary *)filter
                      resolve:(RCTPromiseResolveBlock)resolve
                       reject:(RCTPromiseRejectBlock)reject
{
  [_impl getCookieHeader:url
               useWebKit:useWebKit
                profile:profile
                 filter:filter
                resolve:resolve
                 reject:reject];
}

- (void)handleClearAll:(NSNumber *)useWebKit
               profile:(NSString *)profile
               resolve:(RCTPromiseResolveBlock)resolve
                reject:(RCTPromiseRejectBlock)reject
{
  [_impl clearAll:[useWebKit boolValue]
          profile:profile
          resolve:resolve
           reject:reject];
}

- (void)handleClearAllStores:(RCTPromiseResolveBlock)resolve
                      reject:(RCTPromiseRejectBlock)reject
{
  [_impl clearAllStoresWithResolve:resolve reject:reject];
}

- (void)handleClearByName:(NSString *)url
                     name:(NSString *)name
                useWebKit:(NSNumber *)useWebKit
                 profile:(NSString *)profile
                  resolve:(RCTPromiseResolveBlock)resolve
                   reject:(RCTPromiseRejectBlock)reject
{
  [_impl clearByName:url
                name:name
           useWebKit:[useWebKit boolValue]
            profile:profile
             resolve:resolve
              reject:reject];
}

- (void)handleClearCookies:(NSString *)url
                    filter:(NSDictionary *)filter
                 useWebKit:(NSNumber *)useWebKit
                   profile:(NSString *)profile
                   resolve:(RCTPromiseResolveBlock)resolve
                    reject:(RCTPromiseRejectBlock)reject
{
  [_impl clearCookies:url
               filter:filter
            useWebKit:[useWebKit boolValue]
             profile:profile
              resolve:resolve
               reject:reject];
}

- (void)handleGetAll:(BOOL)useWebKit
             filter:(NSDictionary *)filter
             resolve:(RCTPromiseResolveBlock)resolve
              reject:(RCTPromiseRejectBlock)reject
{
  [_impl getAll:useWebKit filter:filter resolve:resolve reject:reject];
}

- (void)handleGetAllAsArray:(BOOL)useWebKit
                    filter:(NSDictionary *)filter
                    resolve:(RCTPromiseResolveBlock)resolve
                     reject:(RCTPromiseRejectBlock)reject
{
  [_impl getAllAsArray:useWebKit filter:filter resolve:resolve reject:reject];
}

- (void)handleFlush:(NSString *)profile
            resolve:(RCTPromiseResolveBlock)resolve
                        reject:(RCTPromiseRejectBlock)reject
{
  [_impl flush:profile resolve:resolve reject:reject];
}

- (void)handleRemoveSessionCookies:(BOOL)clearFoundation
                       clearWebKit:(BOOL)clearWebKit
                           profile:(NSString *)profile
                           resolve:(RCTPromiseResolveBlock)resolve
                            reject:(RCTPromiseRejectBlock)reject
{
  [_impl removeSessionCookiesWithClearFoundation:clearFoundation
                                     clearWebKit:clearWebKit
                                         profile:profile
                                        resolve:resolve
                                         reject:reject];
}

static NSDictionary *_Nonnull CookieManagerPropsFromSpecCookie(JS::NativeCookieManager::Cookie &cookie) {
  NSMutableDictionary *dict = [NSMutableDictionary new];
  if (cookie.name() != nil) {
    dict[@"name"] = cookie.name();
  }
  if (cookie.value() != nil) {
    dict[@"value"] = cookie.value();
  }
  if (cookie.path() != nil) {
    dict[@"path"] = cookie.path();
  }
  if (cookie.domain() != nil) {
    dict[@"domain"] = cookie.domain();
  }
  if (cookie.version() != nil) {
    dict[@"version"] = cookie.version();
  }
  if (cookie.expires() != nil) {
    dict[@"expires"] = cookie.expires();
  }
  if (cookie.secure().has_value()) {
    dict[@"secure"] = @(cookie.secure().value());
  }
  if (cookie.httpOnly().has_value()) {
    dict[@"httpOnly"] = @(cookie.httpOnly().value());
  }
  if (cookie.sameSite() != nil) {
    dict[@"sameSite"] = cookie.sameSite();
  }
  if (cookie.maxAge().has_value()) {
    dict[@"maxAge"] = @(cookie.maxAge().value());
  }
  return dict;
}

static NSDictionary *_Nonnull CookieManagerPropsFromSpecFilter(JS::NativeCookieManager::CookieFilter &filter) {
  NSMutableDictionary *dict = [NSMutableDictionary new];
  if (filter.name() != nil) {
    dict[@"name"] = filter.name();
  }
  if (filter.domain() != nil) {
    dict[@"domain"] = filter.domain();
  }
  if (filter.path() != nil) {
    dict[@"path"] = filter.path();
  }
  if (filter.hostOnly().has_value()) {
    dict[@"hostOnly"] = @(filter.hostOnly().value());
  }
  if (filter.secure().has_value()) {
    dict[@"secure"] = @(filter.secure().value());
  }
  return dict;
}

- (void)setCookie:(NSString *)url
           cookie:(JS::NativeCookieManager::Cookie &)cookie
        useWebKit:(BOOL)useWebKit
          validate:(BOOL)validate
           profile:(NSString *)profile
          resolve:(RCTPromiseResolveBlock)resolve
           reject:(RCTPromiseRejectBlock)reject
{
  NSDictionary *props = CookieManagerPropsFromSpecCookie(cookie);
  [self handleSetWithUrlString:url
                         props:props
                      useWebKit:useWebKit
                        validate:validate
                    profile:profile
                         resolve:resolve
                          reject:reject];
}

- (void)setMany:(NSString *)url
        cookies:(NSArray *)cookies
      useWebKit:(BOOL)useWebKit
        validate:(BOOL)validate
         profile:(NSString *)profile
        resolve:(RCTPromiseResolveBlock)resolve
         reject:(RCTPromiseRejectBlock)reject
{
  [_impl setMany:url
         cookies:cookies
       useWebKit:useWebKit
         validate:validate
          profile:profile
         resolve:resolve
          reject:reject];
}

- (void)setFromResponse:(NSString *)url
                 cookie:(NSString *)cookie
                profile:(NSString *)profile
                resolve:(RCTPromiseResolveBlock)resolve
                 reject:(RCTPromiseRejectBlock)reject
{
  [self handleSetFromResponse:url
                       cookie:cookie
                      profile:profile
                      resolve:resolve
                       reject:reject];
}

- (void)getFromResponse:(NSString *)url
                profile:(NSString *)profile
                resolve:(RCTPromiseResolveBlock)resolve
                 reject:(RCTPromiseRejectBlock)reject
{
  [self handleGetFromResponse:url
                      profile:profile
                      resolve:resolve
                       reject:reject];
}

- (void)copyCookies:(NSString *)url
             source:(NSString *)source
        destination:(NSString *)destination
             filter:(JS::NativeCookieManager::CookieFilter &)filter
            resolve:(RCTPromiseResolveBlock)resolve
             reject:(RCTPromiseRejectBlock)reject
{
  [_impl copyCookies:url
              source:source
         destination:destination
              filter:CookieManagerPropsFromSpecFilter(filter)
             resolve:resolve
              reject:reject];
}

- (void)getCookies:(NSString *)url
         useWebKit:(BOOL)useWebKit
       matchURL:(BOOL)matchURL
       profile:(NSString *)profile
        filter:(JS::NativeCookieManager::CookieFilter &)filter
           resolve:(RCTPromiseResolveBlock)resolve
            reject:(RCTPromiseRejectBlock)reject
{
  [self handleGet:url
       useWebKit:useWebKit
       matchURL:matchURL
       profile:profile
        filter:CookieManagerPropsFromSpecFilter(filter)
          resolve:resolve
           reject:reject];
}

- (void)getAsArray:(NSString *)url
         useWebKit:(BOOL)useWebKit
       matchURL:(BOOL)matchURL
       profile:(NSString *)profile
        filter:(JS::NativeCookieManager::CookieFilter &)filter
           resolve:(RCTPromiseResolveBlock)resolve
            reject:(RCTPromiseRejectBlock)reject
{
  [self handleGetAsArray:url
              useWebKit:useWebKit
            matchURL:matchURL
            profile:profile
             filter:CookieManagerPropsFromSpecFilter(filter)
                resolve:resolve
                 reject:reject];
}

- (void)getCookieHeader:(NSString *)url
              useWebKit:(BOOL)useWebKit
               profile:(NSString *)profile
                filter:(JS::NativeCookieManager::CookieFilter &)filter
                resolve:(RCTPromiseResolveBlock)resolve
                 reject:(RCTPromiseRejectBlock)reject
{
  [self handleGetCookieHeader:url
                    useWebKit:useWebKit
                     profile:profile
                      filter:CookieManagerPropsFromSpecFilter(filter)
                     resolve:resolve
                      reject:reject];
}

- (void)clearAll:(NSNumber *)useWebKit
         profile:(NSString *)profile
         resolve:(RCTPromiseResolveBlock)resolve
          reject:(RCTPromiseRejectBlock)reject
{
  [self handleClearAll:useWebKit
               profile:profile
               resolve:resolve
                reject:reject];
}

- (void)clearAllStores:(RCTPromiseResolveBlock)resolve reject:(RCTPromiseRejectBlock)reject
{
  [self handleClearAllStores:resolve reject:reject];
}

- (void)clearByName:(NSString *)url
               name:(NSString *)name
          useWebKit:(NSNumber *)useWebKit
           profile:(NSString *)profile
            resolve:(RCTPromiseResolveBlock)resolve
             reject:(RCTPromiseRejectBlock)reject
{
  [self handleClearByName:url
                     name:name
                useWebKit:useWebKit
                 profile:profile
                  resolve:resolve
                   reject:reject];
}

- (void)clearCookies:(NSString *)url
              filter:(JS::NativeCookieManager::CookieFilter &)filter
           useWebKit:(BOOL)useWebKit
            profile:(NSString *)profile
             resolve:(RCTPromiseResolveBlock)resolve
              reject:(RCTPromiseRejectBlock)reject
{
  [self handleClearCookies:url
                    filter:CookieManagerPropsFromSpecFilter(filter)
                 useWebKit:@(useWebKit)
                   profile:profile
                   resolve:resolve
                    reject:reject];
}

- (void)getAll:(BOOL)useWebKit
       filter:(JS::NativeCookieManager::CookieFilter &)filter
       resolve:(RCTPromiseResolveBlock)resolve
        reject:(RCTPromiseRejectBlock)reject
{
  [self handleGetAll:useWebKit
             filter:CookieManagerPropsFromSpecFilter(filter)
            resolve:resolve
             reject:reject];
}

- (void)getAllAsArray:(BOOL)useWebKit
              filter:(JS::NativeCookieManager::CookieFilter &)filter
              resolve:(RCTPromiseResolveBlock)resolve
               reject:(RCTPromiseRejectBlock)reject
{
  [self handleGetAllAsArray:useWebKit
                    filter:CookieManagerPropsFromSpecFilter(filter)
                   resolve:resolve
                    reject:reject];
}

- (void)flush:(NSString *)profile
       resolve:(RCTPromiseResolveBlock)resolve
        reject:(RCTPromiseRejectBlock)reject
{
  [self handleFlush:profile resolve:resolve reject:reject];
}

- (void)removeSessionCookies:(BOOL)iosClearFoundation
           iosClearWebKit:(BOOL)iosClearWebKit
                  profile:(NSString *)profile
                  resolve:(RCTPromiseResolveBlock)resolve
                   reject:(RCTPromiseRejectBlock)reject
{
  [self handleRemoveSessionCookies:iosClearFoundation
                        clearWebKit:iosClearWebKit
                           profile:profile
                            resolve:resolve
                             reject:reject];
}

- (void)deleteProfile:(NSString *)profile
              resolve:(RCTPromiseResolveBlock)resolve
               reject:(RCTPromiseRejectBlock)reject
{
  [_impl deleteProfile:profile resolve:resolve reject:reject];
}

- (void)deleteAllProfiles:(RCTPromiseResolveBlock)resolve
                   reject:(RCTPromiseRejectBlock)reject
{
  [_impl deleteAllProfilesWithResolve:resolve reject:reject];
}

- (std::shared_ptr<facebook::react::TurboModule>)getTurboModule:
    (const facebook::react::ObjCTurboModule::InitParams &)params
{
    return std::make_shared<facebook::react::NativeCookieManagerSpecJSI>(params);
}

@end
