import AppKit
import WebKit

// Built only with -D SMOKE. Separate app identifier, ephemeral WebKit store,
// loopback-only multiplayer, no commands or test endpoints in release builds.
extension Game {
    private struct TestFailure: Error { let reason: String }

    func runSmoke() {
        let report = URL(fileURLWithPath: CommandLine.arguments.last!)
        var log = ""
        func note(_ line: String) {
            log += line + "\n"
            try? log.write(to: report, atomically: true, encoding: .utf8)
        }
        func require(_ ok: Bool, _ name: String) throws {
            guard ok else { throw TestFailure(reason: name) }
            note(name)
        }
        func wait(_ js: String) async throws {
            for _ in 0..<120 {
                if try await web.evaluateJavaScript("!!(" + js + ")") as? Bool == true { return }
                try await Task.sleep(for: .milliseconds(150))
            }
            throw TestFailure(reason: js)
        }
        func click(_ key: String) async throws {
            _ = try await web.evaluateJavaScript("document.querySelector('[data-do=\"\(key)\"]').click(); true")
        }
        func snapshot(_ name: String) async throws {
            let image = try await web.takeSnapshot(configuration: nil)
            guard let tiff = image.tiffRepresentation,
                  let png = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:])
            else { throw TestFailure(reason: name) }
            try png.write(to: report.deletingLastPathComponent().appendingPathComponent(name + ".png"))
        }
        func arrow(_ code: UInt16, _ key: NSEvent.SpecialKey, _ type: NSEvent.EventType, repeating: Bool = false) {
            let text = String(UnicodeScalar(key.rawValue)!)
            let event = NSEvent.keyEvent(with: type, location: .zero, modifierFlags: [.function, .numericPad],
                timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber, context: nil,
                characters: text, charactersIgnoringModifiers: text, isARepeat: repeating, keyCode: code)!
            window.sendEvent(event)
        }
        Task {
            do {
                try await wait("document.querySelector('#front nav') && document.documentElement.hasAttribute('data-immersive')")
                // WebKit can finish loading before Launch Services hands us focus.
                for _ in 0..<80 {
                    if window.isKeyWindow && NSApp.currentSystemPresentationOptions.contains(.hideMenuBar) { break }
                    try await Task.sleep(for: .milliseconds(100))
                }
                note("frame \(window.frame) screen \(String(describing: window.screen?.frame)) options \(NSApp.currentSystemPresentationOptions.rawValue)")
                try require(window.frame == window.screen?.frame && window.isKeyWindow, "Game covers the active display")
                try require(!window.styleMask.contains(.titled) && window.standardWindowButton(.closeButton) == nil, "No title bar or traffic lights")
                try require(NSApp.currentSystemPresentationOptions.contains([.hideDock, .hideMenuBar]), "Menu bar and Dock disabled")
                try await click("screen")
                try await wait("!document.documentElement.hasAttribute('data-immersive')")
                try require(window.styleMask.contains(.titled) && NSApp.presentationOptions.isEmpty, "Switch to normal window")
                _ = try await web.evaluateJavaScript("""
                    document.dispatchEvent(new KeyboardEvent('keydown', {code:'Enter',altKey:true,cancelable:true}))
                    """)
                try await wait("document.documentElement.hasAttribute('data-immersive')")
                try require(window.frame == window.screen?.frame && window.standardWindowButton(.closeButton) == nil,
                            "Option-Return restores immersive frame")
                let joined = try await web.callAsyncJavaScript("""
                    const send = (path, data, host='') => window.webkit.messageHandlers.venets.postMessage(
                        {action:'duel',path,host,body:JSON.stringify(data)});
                    const room = await send('create', {});
                    const first = JSON.parse(room.body);
                    try {
                        const second = JSON.parse((await send('join', {code:first.code}, room.address)).body);
                        const frame = JSON.parse((await send('sync', {...second,commands:[],sequence:1}, room.address)).body);
                        return first.team===0 && second.team===1 && first.code.length===6 && frame.camps.length===2;
                    } finally { await send('leave', first); }
                    """, arguments: [:], in: nil, contentWorld: .page)
                try require(joined as? Bool == true, "Bundled host, guest and game sync over loopback")
                try await click("controlLobby")
                try await click("rangeStart:control")
                try await wait("document.querySelector('#game.controlMode:not([hidden]) [data-do=\"muster:musketeer\"]') && document.querySelector('#veil').hidden")
                let top = try await web.evaluateJavaScript("document.querySelector('#resources').getBoundingClientRect().top") as? Double
                try require((top ?? -1) >= (window.screen?.safeAreaInsets.top ?? 0), "Resources clear the camera cutout")
                let pt = NSPoint(x: window.frame.width * 0.35, y: window.frame.height - 1)
                try require(window.contentView?.hitTest(pt) === web, "Top edge belongs to the game view")
                // Test the game's input handler without moving the user's global cursor.
                // Record the projected camera outline on the minimap while the game is paused.
                _ = try await web.evaluateJavaScript("""
                    const ctx = document.querySelector('#map').getContext('2d'), lineTo = ctx.lineTo;
                    ctx.lineTo = function(x,y) {
                        if (this.strokeStyle === '#fffae5') window.corner = [x,y];
                        return lineTo.call(this,x,y);
                    };
                    window.hover = y => {
                        const x = innerWidth * .35, el = document.elementFromPoint(x,y);
                        el.dispatchEvent(new PointerEvent('pointermove', {pointerType:'mouse', bubbles:true, clientX:x, clientY:y}));
                        return el.id;
                    };
                    window.hover(innerHeight/2)
                    """)
                try await wait("window.corner")
                let edge = try await web.evaluateJavaScript("window.before = window.corner; window.hover(1)") as? String
                try require(edge == "world", "Top pixel reaches the battlefield")
                try await Task.sleep(for: .milliseconds(900))
                let delta = try await web.evaluateJavaScript("""
                    window.hover(innerHeight/2);
                    Math.hypot(corner[0]-before[0], corner[1]-before[1])
                    """) as? Double
                try require((delta ?? 0) > 1, "Simulated edge hover pans the camera")
                try require(!NSMenu.menuBarVisible() && NSApp.currentSystemPresentationOptions.contains(.hideMenuBar),
                            "Menu remains disabled throughout play")
                _ = try await web.evaluateJavaScript("""
                    window.arrows = [];
                    window.addEventListener('keydown', e => {
                        if (e.code.startsWith('Arrow')) arrows.push([e.code,e.repeat,e.defaultPrevented]);
                    });
                    window.before = window.corner
                    """)
                window.unhandledArrows = 0
                let directions: [(UInt16, NSEvent.SpecialKey)] = [(126,.upArrow),(124,.rightArrow),(125,.downArrow),(123,.leftArrow)]
                for (code, key) in directions {
                    arrow(code, key, .keyDown)
                    arrow(code, key, .keyDown, repeating: true)
                    if key == .upArrow {
                        try await wait("Math.hypot(corner[0]-before[0],corner[1]-before[1])>1")
                    }
                    arrow(code, key, .keyUp)
                }
                try await wait("arrows.length === 8")
                try await Task.sleep(for: .milliseconds(150))
                note("Arrows left to the window: \(window.unhandledArrows)")
                let handled = try await web.evaluateJavaScript("""
                    new Set(arrows.map(a=>a[0])).size === 4 && arrows.filter(a=>a[1]).length === 4 && arrows.every(a=>a[2])
                    """) as? Bool
                try require(handled == true && window.unhandledArrows == 0, "Camera consumes arrows and repeats without system fallback")
                try await click("balloon")
                for (key, text) in [(UInt16(4), "р"), (UInt16(8), "с"), (UInt16(7), "ч")] {
                    for type in [NSEvent.EventType.keyDown, .keyUp] {
                        let event = NSEvent.keyEvent(with: type, location: .zero, modifierFlags: [],
                            timestamp: ProcessInfo.processInfo.systemUptime, windowNumber: window.windowNumber, context: nil,
                            characters: text, charactersIgnoringModifiers: text, isARepeat: false, keyCode: key)!
                        window.sendEvent(event)
                    }
                    if key == 8 {
                        try await wait("['hussar','reiter','cuirassier'].every(k=>document.querySelector('[data-do=\"muster:'+k+'\"]')?.getAttribute('aria-disabled')==='true')")
                        note("Physical C opens cavalry with all three jobs locked at match start")
                    }
                }
                try await wait("document.querySelector('[data-do=\"muster:evac\"]')")
                try await wait("document.querySelector('.company .supply') && document.querySelector('[data-do=\"muster:supply\"][data-grid=\"Z\"]')")
                note("Starting supply wagon and replacement on the support grid")
                note("Physical H and X keys with Cyrillic characters open HQ support")
                try await click("muster:evac")
                try await click("supportPage")
                try await click("muster:musketeer")
                try await click("pause")
                try await click("speed")
                try await click("speed")
                try await wait("document.querySelector('.company .evac') && document.querySelector('.company .musketeer')")
                note("Recruited an ambulance and a combat squad")
                try await snapshot("battle")
                try await click("menu")
                try await click("home")
                try await click("rangeStart:battle")
                try await wait("document.querySelector('#game.rangeMode:not(.controlMode):not([hidden]) [data-do=\"rangeSettings\"]') && document.querySelector('#veil').hidden")
                try await click("rangeSettings")
                try await click("rangeReview")
                try await click("rangeGrenadier")
                try await click("rangeTurn")
                // Step the drill clock for reproducible WebKit snapshots, even
                // when shader compilation takes longer than the flash itself.
                _ = try await web.evaluateJavaScript("""
                    (() => {
                        const request = window.requestAnimationFrame.bind(window);
                        let start;
                        window.elapsed = 0;
                        window.stopAt = 2470;
                        window.requestAnimationFrame = callback => request(ms => {
                            if (start === undefined) {
                                start = ms;
                                callback(start);
                                document.querySelector('[data-do="rangeReviewDrill"]').click();
                            } else {
                                window.elapsed = Math.min(window.stopAt,window.elapsed + 50);
                                callback(start + window.elapsed);
                            }
                        });
                    })()
                    """)
                for (label, ms) in [("flash", 2470), ("ramrod", 7010)] {
                    _ = try await web.evaluateJavaScript("window.stopAt = \(ms)")
                    try await wait("window.elapsed === \(ms)")
                    try await Task.sleep(for: .milliseconds(250))
                    try await snapshot(label)
                    note("Captured \(label)")
                }
                try await click("rangeReviewRun")
                _ = try await web.evaluateJavaScript("window.stopAt = 7800")
                try await wait("window.elapsed === 7800 && document.querySelector('[data-do=\"rangeReviewRun\"]').ariaPressed === 'true'")
                try await Task.sleep(for: .milliseconds(250))
                try await snapshot("run")
                note("Captured running grenadier")
                note("PASS")
            } catch { note("FAIL \(error)") }
            NSApp.terminate(nil)
        }
    }
}
