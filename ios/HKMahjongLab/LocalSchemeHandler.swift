import Foundation
import WebKit

/// Serves bundled offline `WebDist/` assets (HTML, ES modules, Web Worker, Rust WASM)
/// over `hkmahjong://appassets.local/...` with zero external network access.
final class LocalSchemeHandler: NSObject, WKURLSchemeHandler {
    static let scheme = "hkmahjong"
    static let host = "appassets.local"

    func webView(_ webView: WKWebView, start urlSchemeTask: WKURLSchemeTask) {
        guard let url = urlSchemeTask.request.url, url.host == Self.host else {
            urlSchemeTask.didFailWithError(URLError(.badURL))
            return
        }

        var relPath = url.path
        if relPath.isEmpty || relPath == "/" {
            relPath = "index.html"
        } else if relPath.hasPrefix("/") {
            relPath.removeFirst()
        }

        if relPath.contains("..") || relPath.contains("\\") {
            urlSchemeTask.didFailWithError(URLError(.noPermissionsToReadFile))
            return
        }

        guard let rootDir = Bundle.main.resourceURL?.appendingPathComponent("WebDist", isDirectory: true) else {
            urlSchemeTask.didFailWithError(URLError(.fileDoesNotExist))
            return
        }
        let rootPath = rootDir.standardizedFileURL.path
        let fileURL = rootDir.appendingPathComponent(relPath).standardizedFileURL
        guard fileURL.path.hasPrefix(rootPath + "/") else {
            urlSchemeTask.didFailWithError(URLError(.noPermissionsToReadFile))
            return
        }

        guard let data = try? Data(contentsOf: fileURL) else {
            let resp = HTTPURLResponse(url: url, statusCode: 404, httpVersion: "HTTP/1.1", headerFields: nil)!
            urlSchemeTask.didReceive(resp)
            urlSchemeTask.didFinish()
            return
        }

        let mime = Self.mimeType(for: relPath)
        var headers: [String: String] = [
            "Content-Type": mime,
            "Content-Length": "\(data.count)",
            "Access-Control-Allow-Origin": "\(Self.scheme)://\(Self.host)",
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff"
        ]
        if mime.hasPrefix("text/html") {
            headers["Content-Security-Policy"] =
                "default-src 'self'; "
                + "script-src 'self' 'wasm-unsafe-eval'; "
                + "style-src 'self' 'unsafe-inline'; "
                + "img-src 'self' data: blob:; "
                + "connect-src 'self' wss://ngodukzi-mj.cloud.run wss://*.cloud.run wss://*.run.app https://ngodukzi-mj.cloud.run https://*.googleapis.com https://*.firebaseapp.com; "
                + "worker-src 'self' blob:; "
                + "object-src 'none'; base-uri 'self'"
        }
        let response = HTTPURLResponse(url: url, statusCode: 200, httpVersion: "HTTP/1.1", headerFields: headers)!
        urlSchemeTask.didReceive(response)
        urlSchemeTask.didReceive(data)
        urlSchemeTask.didFinish()
    }

    func webView(_ webView: WKWebView, stop urlSchemeTask: WKURLSchemeTask) {}

    private static func mimeType(for path: String) -> String {
        if path.hasSuffix(".html") { return "text/html; charset=utf-8" }
        if path.hasSuffix(".js") || path.hasSuffix(".mjs") { return "text/javascript; charset=utf-8" }
        if path.hasSuffix(".css") { return "text/css; charset=utf-8" }
        if path.hasSuffix(".wasm") { return "application/wasm" }
        if path.hasSuffix(".svg") { return "image/svg+xml" }
        if path.hasSuffix(".json") || path.hasSuffix(".webmanifest") { return "application/json; charset=utf-8" }
        if path.hasSuffix(".png") { return "image/png" }
        if path.hasSuffix(".jpg") || path.hasSuffix(".jpeg") { return "image/jpeg" }
        if path.hasSuffix(".webp") { return "image/webp" }
        if path.hasSuffix(".ico") { return "image/x-icon" }
        if path.hasSuffix(".mp3") { return "audio/mpeg" }
        return "application/octet-stream"
    }
}
