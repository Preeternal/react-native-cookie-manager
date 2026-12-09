// This module is absent from normal CocoaPods and SwiftPM builds.
#if COOKIE_MANAGER_BRIDGE_TESTS
#import <React/RCTBridgeModule.h>
#import <WebKit/WebKit.h>

@interface CookieManagerSmoke : NSObject <RCTBridgeModule, WKNavigationDelegate>
@property(nonatomic, strong) WKWebView *webView;
@property(nonatomic, copy) RCTPromiseResolveBlock requestResolve;
@property(nonatomic, copy) RCTPromiseRejectBlock requestReject;
@end

@implementation CookieManagerSmoke
RCT_EXPORT_MODULE();
+ (BOOL)requiresMainQueueSetup { return YES; }
- (dispatch_queue_t)methodQueue { return dispatch_get_main_queue(); }
- (NSDictionary *)constantsToExport {
  [NSUserDefaults.standardUserDefaults removeObjectForKey:@"CM_SMOKE_LATE_CALLBACK"];
  [NSUserDefaults.standardUserDefaults removeObjectForKey:@"CM_SMOKE_SETTLEMENTS"];
  NSDictionary *env = NSProcessInfo.processInfo.environment;
  return @{@"mode": env[@"CM_SMOKE_MODE"] ?: @"",
           @"value": env[@"CM_SMOKE_VALUE"] ?: @"",
           @"url": env[@"CM_SMOKE_URL"] ?: @""};
}

RCT_EXPORT_METHOD(request:(NSString *)url
                  resolve:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject) {
  self.requestResolve = resolve;
  self.requestReject = reject;
  WKWebViewConfiguration *config = [WKWebViewConfiguration new];
  config.websiteDataStore = WKWebsiteDataStore.defaultDataStore;
  self.webView = [[WKWebView alloc] initWithFrame:CGRectZero configuration:config];
  self.webView.navigationDelegate = self;
  [self.webView loadRequest:[NSURLRequest requestWithURL:[NSURL URLWithString:url]
                                          cachePolicy:NSURLRequestReloadIgnoringLocalCacheData
                                      timeoutInterval:15]];
}

- (void)webView:(WKWebView *)webView didFinishNavigation:(WKNavigation *)navigation {
  [webView evaluateJavaScript:@"document.body.innerText" completionHandler:^(id value, NSError *error) {
    if (error) { self.requestReject(@"request_failed", error.localizedDescription, error); }
    else { self.requestResolve(value); }
    self.requestResolve = nil;
    self.requestReject = nil;
    self.webView = nil;
  }];
}
- (void)webView:(WKWebView *)webView didFailProvisionalNavigation:(WKNavigation *)navigation
     withError:(NSError *)error {
  self.requestReject(@"request_failed", error.localizedDescription, error);
  self.requestResolve = nil;
  self.requestReject = nil;
  self.webView = nil;
}

RCT_EXPORT_METHOD(diagnostics:(RCTPromiseResolveBlock)resolve
                  reject:(RCTPromiseRejectBlock)reject) {
  resolve(@{@"lateCallbackDelivered": @([NSUserDefaults.standardUserDefaults boolForKey:@"CM_SMOKE_LATE_CALLBACK"]),
            @"settlements": @([NSUserDefaults.standardUserDefaults integerForKey:@"CM_SMOKE_SETTLEMENTS"])});
}

RCT_EXPORT_METHOD(report:(NSDictionary *)report) {
  NSURL *directory = [NSFileManager.defaultManager URLsForDirectory:NSDocumentDirectory
                                                         inDomains:NSUserDomainMask].firstObject;
  NSData *data = [NSJSONSerialization dataWithJSONObject:report options:0 error:nil];
  [data writeToURL:[directory URLByAppendingPathComponent:@"cookie-smoke-report.json"] atomically:YES];
}
@end
#endif
