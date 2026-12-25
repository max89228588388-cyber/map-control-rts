import AppKit
import WebKit

// Only compiled into the isolated BOT_ONLY + SMOKE client.
extension Game {
    struct MatchError: Error { let info: String }
    // If a locked desktop suspends WebKit's display link, use the test
    // window's own clock to pump only the pending frame callbacks.
    func configureSmoke(_ config: WKWebViewConfiguration) {
        let script = WKUserScript(source: """
            const request = window.requestAnimationFrame.bind(window);
            const waiting = new Map();
            window.requestAnimationFrame = fn => {
              const id = request(now => { if (waiting.delete(id)) fn(now) });
              waiting.set(id, fn);
              return id;
            };
            window.smokeFrames=0;
            window.pump = () => {
              if (!document.hidden) return;
              for(const [id,fn] of Array.from(waiting)){
                cancelAnimationFrame(id);
                waiting.delete(id);
                window.smokeFrames++;
                fn(performance.now());
              }
            };
            """, injectionTime: .atDocumentStart, forMainFrameOnly: true)
        config.userContentController.addUserScript(script)
    }
    func runSmoke() {
        let report = URL(fileURLWithPath: CommandLine.arguments.last!)
        var log = ""
        func note(_ s: String) {
            log += s + "\n"
            try? log.write(to: report, atomically: true, encoding: .utf8)
        }
        func waitFor(_ s: String) async throws {
            for _ in 0..<350 {
                if try await web.evaluateJavaScript("window.pump(); Boolean(" + s + ")") as? Bool == true {return}
                if try await web.evaluateJavaScript("Boolean(document.querySelector('#modal.error'))") as? Bool == true {
                    throw MatchError(info: "Error in scene setup")
                }
                try await Task.sleep(for:.milliseconds(80))
            }
            throw MatchError(info:"Timeout waiting for " + s)
        }
        func click(_ s: String) async throws {
            _ = try await web.evaluateJavaScript("document.querySelector('[data-do=\"\(s)\"]').click(); true")
        }
        Task { @MainActor in
            do {
                note("Loaded local HTML")
                try await waitFor("document.querySelector('[data-do=\"rangeStart:control\"]') && document.querySelector('[data-do=\"quitApp\"]')")
                note("Bot match and quit controls present")
                try await click("help")
                try await waitFor("document.querySelector('#modal.help')")
                try await click("back")
                note("Page visibility " + ((try? await web.evaluateJavaScript("document.visibilityState")) as? String ?? "unknown"))
                try await click("rangeStart:control")
                note("Starting battle")
                try await waitFor("document.querySelector('#game.controlMode:not([hidden]) [data-do=\"muster:musketeer\"]') && document.querySelector('#veil').hidden")
                note("HQ and battle map ready")
                try await click("muster:musketeer")
                try await click("pause")
                try await click("speed")
                try await click("speed")
                try await waitFor("document.querySelector('#shortcuts .company .musketeer')")
                try await click("pause")
                note("Musketeers recruited in a running match")
                let image = try await web.takeSnapshot(configuration: nil)
                guard let tiff=image.tiffRepresentation, let png=NSBitmapImageRep(data:tiff)?.representation(using:.png, properties:[:]) else {
                    throw MatchError(info:"Cannot capture game")
                }
                try png.write(to:report.deletingLastPathComponent().appendingPathComponent("webkit-battle.png"))
                try await click("menu")
                try await click("home")
                try await waitFor("document.querySelector('#game').hidden && !document.querySelector('#menu').hidden && document.querySelector('[data-do=\"quitApp\"]')")
                note("Returned to menu")
                note("Frames driven by test clock " + String(describing: try await web.evaluateJavaScript("window.smokeFrames")))
                note("PASS")
            }catch{
                let info = try? await web.evaluateJavaScript("document.body.innerText.slice(0,300)")
                note("FAIL \(error) \(String(describing: info))")
            }
            NSApp.terminate(nil)
        }
    }
}
