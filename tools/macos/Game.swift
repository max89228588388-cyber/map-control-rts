import AppKit
import WebKit
import UniformTypeIdentifiers

// A regular native fullscreen Space brings back the title bar at the top
// edge. Use a key borderless window in the current Space for play instead.
final class GameWindow: NSWindow {
    override var canBecomeKey: Bool { true }
    override var canBecomeMain: Bool { true }

    #if SMOKE
    var unhandledArrows = 0
    #endif

    // The web view gets first refusal, including its text fields and sliders.
    // Do not send leftover navigation keys to the system alert handler.
    override func keyDown(with event: NSEvent) {
        switch event.specialKey {
        case .upArrow, .downArrow, .leftArrow, .rightArrow:
            #if SMOKE
            unhandledArrows += 1
            #endif
            return
        default:
            super.keyDown(with: event)
        }
    }

    override func constrainFrameRect(_ rect: NSRect, to screen: NSScreen?) -> NSRect {
        if !styleMask.contains(.titled) { return rect }
        return super.constrainFrameRect(rect, to: screen)
    }

    override func zoom(_ sender: Any?) {
        (delegate as? Game)?.toggleDisplay()
    }
}

@main @MainActor
final class Game: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKScriptMessageHandlerWithReply {
    var window: GameWindow!
    var web: WKWebView!
    #if !BOT_ONLY
    let duel = Duel()
    #endif
    private var gameTitle: String { Bundle.main.object(forInfoDictionaryKey: "CFBundleName") as? String ?? "Пики и порох" }
    private let page = Bundle.main.url(forResource: "Контроль карты", withExtension: "html")!
    private var savedFrame: NSRect = .zero
    private(set) var immersive = true
    private var changingDisplay = false
    private var quitting = false
    private var displayCommand: NSMenuItem!

    static func main() {
        let application = NSApplication.shared
        let game = Game()
        application.setActivationPolicy(.regular)
        application.delegate = game
        withExtendedLifetime(game) { application.run() }
    }

    func applicationDidFinishLaunching(_ note: Notification) {
        installMenu()
        let config = WKWebViewConfiguration()
        config.mediaTypesRequiringUserActionForPlayback = []
        config.userContentController.addScriptMessageHandler(self, contentWorld: .page, name: "venets")
        #if SMOKE
        config.websiteDataStore = .nonPersistent()
        #if BOT_ONLY
        config.preferences.inactiveSchedulingPolicy = .none
        configureSmoke(config)
        #endif
        #endif

        let screen = NSScreen.main!
        window = GameWindow(contentRect: screen.frame, styleMask: .borderless, backing: .buffered, defer: false, screen: screen)
        window.title = gameTitle
        window.isReleasedWhenClosed = false
        window.isRestorable = false
        window.tabbingMode = .disallowed
        window.collectionBehavior = [.fullScreenNone]
        window.backgroundColor = NSColor(srgbRed: 0.04, green: 0.08, blue: 0.12, alpha: 1)
        window.acceptsMouseMovedEvents = true
        web = WKWebView(frame: window.contentView!.bounds, configuration: config)
        web.uiDelegate = self
        web.navigationDelegate = self
        web.allowsBackForwardNavigationGestures = false
        web.allowsMagnification = false
        window.contentView = web
        window.delegate = self
        applyDisplay(screen)
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(web)
        NSApp.activate()
        loadGame()
    }

    private func loadGame() {
        // Streaming the large inline voice bank makes WebKit repeatedly copy
        // the script as it grows. Keep the same file URL for profiles and saves.
        if let document = try? Data(contentsOf: page, options: .mappedIfSafe) {
            web.load(document, mimeType: "text/html", characterEncodingName: "utf-8", baseURL: page)
        } else {
            web.loadFileURL(page, allowingReadAccessTo: page)
        }
    }

    private func installMenu() {
        let row = NSMenu()
        func section(_ title: String) -> NSMenu {
            let item = NSMenuItem()
            row.addItem(item)
            let menu = NSMenu(title: title)
            item.submenu = menu
            return menu
        }
        let app = section(gameTitle)
        app.addItem(withTitle: "Скрыть игру", action: #selector(NSApplication.hide(_:)), keyEquivalent: "h")
        app.addItem(.separator())
        app.addItem(withTitle: "Выйти из игры", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "q")
        let edit = section("Правка")
        for (title, command, key) in [("Вырезать","cut:","x"), ("Скопировать","copy:","c"),
                                     ("Вставить","paste:","v"), ("Выбрать всё","selectAll:","a")] {
            edit.addItem(withTitle: title, action: Selector(command), keyEquivalent: key)
        }
        let view = section("Вид")
        displayCommand = view.addItem(withTitle: "На весь экран", action: #selector(toggleDisplay), keyEquivalent: "f")
        displayCommand.target = self
        displayCommand.keyEquivalentModifierMask = [.control, .command]
        let windows = section("Окно")
        windows.addItem(withTitle: "Свернуть", action: #selector(NSWindow.performMiniaturize(_:)), keyEquivalent: "m")
        windows.addItem(withTitle: "Закрыть", action: #selector(NSApplication.terminate(_:)), keyEquivalent: "w")
        NSApp.mainMenu = row
    }

    @objc func toggleDisplay() {
        guard !changingDisplay, let screen = window.screen ?? NSScreen.main else { return }
        if !immersive { savedFrame = window.frame }
        immersive.toggle()
        applyDisplay(screen)
        window.makeKeyAndOrderFront(nil)
        window.makeFirstResponder(web)
    }

    private func applyDisplay(_ screen: NSScreen) {
        changingDisplay = true
        defer { changingDisplay = false }
        // Do not disable application switching, Force Quit or system shortcuts.
        NSApp.presentationOptions = immersive ? [.hideMenuBar, .hideDock] : []
        if immersive {
            window.styleMask = .borderless
            window.hasShadow = false
            window.setFrame(screen.frame, display: true)
        } else {
            window.styleMask = [.titled, .resizable, .closable, .miniaturizable]
            window.title = gameTitle
            window.hasShadow = true
            window.contentMinSize = NSSize(width: 800, height: 520)
            let area = screen.visibleFrame
            let centered = area.insetBy(dx: area.width * 0.06, dy: area.height * 0.06)
            window.setFrame(area.contains(savedFrame) && !savedFrame.isEmpty ? savedFrame : centered, display: true)
        }
        displayCommand.title = immersive ? "В оконный режим" : "На весь экран"
        updatePage()
    }

    private func updatePage() {
        let inset = immersive ? window.screen?.safeAreaInsets.top ?? 0 : 0
        web.evaluateJavaScript("""
            document.documentElement.toggleAttribute('data-immersive', \(immersive));
            document.documentElement.style.setProperty('--mac-top', '\(Int(inset.rounded(.up)))px');
            document.dispatchEvent(new Event('fullscreenchange'));
            """, completionHandler: nil)
    }

    func applicationDidBecomeActive(_ note: Notification) {
        if immersive { NSApp.presentationOptions = [.hideMenuBar, .hideDock] }
    }

    func applicationDidChangeScreenParameters(_ note: Notification) {
        guard immersive, !changingDisplay, let screen = window?.screen ?? NSScreen.main, window != nil else { return }
        applyDisplay(screen)
    }

    func windowDidChangeScreen(_ note: Notification) {
        guard immersive, !changingDisplay, let screen = window.screen else { return }
        applyDisplay(screen)
    }

    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        updatePage()
        #if SMOKE
        runSmoke()
        #endif
    }

    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        let local = action.request.url?.standardizedFileURL == page.standardizedFileURL
        decisionHandler(local && action.targetFrame?.isMainFrame == true ? .allow : .cancel)
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        if !quitting { loadGame() }
    }

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.json]
        panel.allowsMultipleSelection = false
        panel.beginSheetModal(for: window) { result in
            completionHandler(result == .OK ? panel.urls : nil)
        }
    }

    private func exportSave(_ text: String, name: String) {
        let panel = NSSavePanel()
        panel.allowedContentTypes = [.json]
        panel.nameFieldStringValue = (name as NSString).lastPathComponent
        panel.beginSheetModal(for: window) { [weak self] result in
            guard result == .OK, let url = panel.url else { return }
            do { try text.write(to: url, atomically: true, encoding: .utf8) }
            catch { self?.window.presentError(error) }
        }
    }

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage,
                               replyHandler: @escaping (Any?, String?) -> Void) {
        guard message.frameInfo.isMainFrame, message.webView === web,
              web.url?.standardizedFileURL == page.standardizedFileURL,
              let data = message.body as? [String: Any] else {
            replyHandler(nil, "Команда недоступна")
            return
        }
        switch data["action"] as? String {
        case "screen":
            toggleDisplay()
        case "quit":
            NSApp.terminate(nil)
        case "export":
            if let text = data["text"] as? String, let name = data["name"] as? String {
                exportSave(text, name: name)
            }
        #if !BOT_ONLY
        case "duel":
            Task {
                do { replyHandler(try await duel.send(data), nil) }
                catch { replyHandler(nil, error.localizedDescription) }
            }
            return
        #endif
        default:
            replyHandler(nil, "Неизвестная команда")
            return
        }
        replyHandler(true, nil)
    }

    func windowShouldClose(_ sender: NSWindow) -> Bool {
        NSApp.terminate(nil)
        return false
    }

    func applicationShouldTerminate(_ sender: NSApplication) -> NSApplication.TerminateReply {
        guard let web else { return .terminateNow }
        if quitting { return .terminateLater }
        quitting = true
        // Let the page close its connection before the app exits.
        let finish: @MainActor @Sendable () -> Void = { [weak self] in
            guard let self, self.quitting else { return }
            self.quitting = false
            #if !BOT_ONLY
            self.duel.stop()
            #endif
            sender.reply(toApplicationShouldTerminate: true)
        }
        web.evaluateJavaScript("window.dispatchEvent(new Event('pagehide'))") { _,_ in finish() }
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.5) { finish() }
        return .terminateLater
    }
}
