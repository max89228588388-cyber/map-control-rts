import Foundation

// Start the existing authoritative server only on “Создать сетевой бой”.
// No interpreter, local web server or network socket is needed for solo play.
@MainActor
final class Duel {
    private var server: Process?
    private let session = URLSession(configuration: .ephemeral, delegate: NoRedirects(), delegateQueue: nil)

    private struct Failure: LocalizedError {
        let message: String
        init(_ message: String) { self.message = message }
        var errorDescription: String? { message }
    }

    private final class NoRedirects: NSObject, URLSessionTaskDelegate {
        func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                        newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
            completionHandler(nil)
        }
    }

    private func start() async throws -> String {
        stop()
        let process = Process(), output = Pipe()
        process.executableURL = Bundle.main.url(forAuxiliaryExecutable: "node")
        process.arguments = [Bundle.main.url(forResource: "server", withExtension: "mjs")!.path]
        process.currentDirectoryURL = Bundle.main.resourceURL
        var env = ["VENETS_DESKTOP": "1", "PORT": "5180"]
        #if SMOKE
        env["HOST"] = "127.0.0.1"
        #endif
        process.environment = env
        process.standardInput = Pipe()
        process.standardOutput = output
        try process.run()
        server = process
        let reader = output.fileHandleForReading
        let data = await Task.detached { reader.availableData }.value
        guard let url = String(data: data, encoding: .utf8)?.trimmingCharacters(in: .whitespacesAndNewlines),
              url.hasPrefix("http://"), process.isRunning else {
            stop()
            throw Failure("Не удалось создать бой. Проверьте, свободен ли порт 5180.")
        }
        return url
    }

    func stop() {
        if let server, server.isRunning { server.terminate() }
        server = nil
    }

    private func lanIP(_ input: String) throws -> String {
        let address = input.lowercased().replacingOccurrences(of: "^http://|(:5180)?/$|:5180$", with: "", options: .regularExpression)
        let fields = address.components(separatedBy: ".").compactMap { UInt8($0) }
        guard fields.count == 4, fields.map({ String($0) }).joined(separator: ".") == address,
              address == "127.0.0.1" || fields[0] == 10 ||
              (fields[0] == 172 && (16...31).contains(fields[1])) ||
              (fields[0] == 192 && fields[1] == 168) ||
              (fields[0] == 169 && fields[1] == 254) else {
            throw Failure("Введите адрес сервера в локальной сети, например 192.168.1.10")
        }
        return address
    }

    func send(_ data: [String: Any]) async throws -> [String: String] {
        guard let path = data["path"] as? String, ["create","join","sync","leave"].contains(path),
              let host = data["host"] as? String, let body = data["body"] as? String, body.utf8.count <= 48000 else {
            throw Failure("Неверная команда сетевой игры")
        }
        let local = host.isEmpty
        if (path == "create" && !local) || (path == "join" && local) { throw Failure("Проверьте адрес сервера") }
        let ip = local ? "127.0.0.1" : try lanIP(host)
        var result = [String: String]()
        if path == "create" { result["address"] = try await start() }
        defer { if local && path == "leave" { stop() } }
        var req = URLRequest(url: URL(string: "http://\(ip):5180/duel/\(path)")!, timeoutInterval: 5)
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = Data(body.utf8)
        do {
            let (bytes, response) = try await session.data(for: req)
            guard response.mimeType == "application/json", let reply = String(data: bytes, encoding: .utf8) else {
                throw Failure("Не удалось получить ответ сервера")
            }
            result["body"] = reply
            return result
        } catch {
            if path == "create" { stop() }
            throw Failure("Сервер боя недоступен. Проверьте адрес и доступ к локальной сети.")
        }
    }
}
