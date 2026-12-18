// Festive Faces for Mac: the host wall in its own window.
// It shows the live site, so game updates arrive without rebuilding the app.
import Cocoa
import WebKit

let home = URL(string: ProcessInfo.processInfo.environment["FF_URL"] ?? "https://erikotto86.github.io/festive-faces/gallery.html")!

final class AppDelegate: NSObject, NSApplicationDelegate, WKNavigationDelegate, WKUIDelegate {
    var window: NSWindow!
    var web: WKWebView!

    func applicationDidFinishLaunching(_ note: Notification) {
        let config = WKWebViewConfiguration()
        config.mediaTypesRequiringUserActionForPlayback = []   // sounds may play without a click first
        web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = self
        web.uiDelegate = self
        web.allowsMagnification = true

        window = NSWindow(contentRect: NSRect(x: 0, y: 0, width: 1280, height: 800),
                          styleMask: [.titled, .closable, .miniaturizable, .resizable],
                          backing: .buffered, defer: false)
        window.title = "Festive Faces"
        window.contentView = web
        window.collectionBehavior = [.fullScreenPrimary]
        window.setFrameAutosaveName("wall")
        if window.frame.origin == .zero { window.center() }
        window.makeKeyAndOrderFront(nil)

        NSApp.mainMenu = menu()
        NSApp.activate(ignoringOtherApps: true)
        goHome()
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ app: NSApplication) -> Bool { true }

    @objc func goHome() { web.load(URLRequest(url: home)) }
    @objc func reload() { web.reloadFromOrigin() }
    @objc func bigger() { web.pageZoom = min(3, web.pageZoom + 0.1) }
    @objc func smaller() { web.pageZoom = max(0.5, web.pageZoom - 0.1) }
    @objc func actualSize() { web.pageZoom = 1 }

    func menu() -> NSMenu {
        let bar = NSMenu()
        func add(_ title: String, _ items: [NSMenuItem]) {
            let top = NSMenuItem(); let m = NSMenu(title: title)
            items.forEach { m.addItem($0) }
            top.submenu = m; bar.addItem(top)
        }
        func item(_ title: String, _ action: Selector?, _ key: String, _ mods: NSEvent.ModifierFlags = .command) -> NSMenuItem {
            let i = NSMenuItem(title: title, action: action, keyEquivalent: key)
            i.keyEquivalentModifierMask = mods
            return i
        }
        add("Festive Faces", [
            item("About Festive Faces", #selector(NSApplication.orderFrontStandardAboutPanel(_:)), "", []),
            .separator(),
            item("Hide Festive Faces", #selector(NSApplication.hide(_:)), "h"),
            item("Quit Festive Faces", #selector(NSApplication.terminate(_:)), "q"),
        ])
        add("Edit", [
            item("Undo", Selector(("undo:")), "z"),
            item("Redo", Selector(("redo:")), "z", [.command, .shift]),
            .separator(),
            item("Cut", #selector(NSText.cut(_:)), "x"),
            item("Copy", #selector(NSText.copy(_:)), "c"),
            item("Paste", #selector(NSText.paste(_:)), "v"),
            item("Select All", #selector(NSText.selectAll(_:)), "a"),
        ])
        add("View", [
            item("Party Start Page", #selector(goHome), "n"),
            item("Reload", #selector(reload), "r"),
            .separator(),
            item("Bigger", #selector(bigger), "+"),
            item("Smaller", #selector(smaller), "-"),
            item("Actual Size", #selector(actualSize), "0"),
            .separator(),
            item("Enter Full Screen", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control]),
        ])
        add("Window", [
            item("Minimize", #selector(NSWindow.performMiniaturize(_:)), "m"),
            item("Close", #selector(NSWindow.performClose(_:)), "w"),
        ])
        return bar
    }

    // Links that open a new tab on the web (the join link, the photos page) open in the default browser.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url { NSWorkspace.shared.open(url) }
        return nil
    }

    // Anything that is not the game's own site also goes to the browser.
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        if action.targetFrame?.isMainFrame == true, let url = action.request.url,
           ["http", "https"].contains(url.scheme ?? ""), url.host != home.host {
            NSWorkspace.shared.open(url)
            return decisionHandler(.cancel)
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        window.title = webView.title?.isEmpty == false ? webView.title! : "Festive Faces"
        check()
    }

    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        let page = """
        <body style="font:18px -apple-system;background:#0b3d2e;color:#fff;text-align:center;padding-top:20vh">
        <h1>🎄 Can't reach Festive Faces</h1><p>\(error.localizedDescription)</p>
        <p>Check the internet connection, then press ⌘R.</p></body>
        """
        webView.loadHTMLString(page, baseURL: nil)
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let a = NSAlert(); a.messageText = message; a.runModal(); completionHandler()
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let a = NSAlert(); a.messageText = message
        a.addButton(withTitle: "OK"); a.addButton(withTitle: "Cancel")
        completionHandler(a.runModal() == .alertFirstButtonReturn)
    }

    // Build check only: FF_CHECK names a script to run in the page; its result is printed,
    // a picture of the window is saved to FF_SNAP, and the app quits.
    var checked = false
    func check() {
        let env = ProcessInfo.processInfo.environment
        guard !checked, let path = env["FF_CHECK"], let js = try? String(contentsOfFile: path, encoding: .utf8) else { return }
        checked = true
        web.callAsyncJavaScript(js, arguments: [:], in: nil, in: .page) { result in
            switch result {
            case .success(let v): print("RESULT: \(v)")
            case .failure(let e): print("ERROR: \(e)")
            }
            self.web.takeSnapshot(with: nil) { image, _ in
                if let out = env["FF_SNAP"], let tiff = image?.tiffRepresentation,
                   let png = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:]) {
                    try? png.write(to: URL(fileURLWithPath: out))
                }
                NSApp.terminate(nil)
            }
        }
    }
}

let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
