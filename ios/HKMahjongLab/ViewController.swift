import UIKit
import WebKit

final class ViewController: UIViewController, WKScriptMessageHandler, WKNavigationDelegate, WKUIDelegate, UIImagePickerControllerDelegate, UINavigationControllerDelegate {
    private var webView: WKWebView!
    private let scanner = TileScanner()
    private var pendingMode: String = "both"

    override var preferredStatusBarStyle: UIStatusBarStyle { .lightContent }

    override func viewDidLoad() {
        super.viewDidLoad()
        let bg = UIColor(red: 0x14 / 255.0, green: 0x3B / 255.0, blue: 0x2B / 255.0, alpha: 1.0)
        view.backgroundColor = bg

        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(LocalSchemeHandler(), forURLScheme: LocalSchemeHandler.scheme)
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        config.userContentController.add(self, name: "iosBridge")

        webView = WKWebView(frame: .zero, configuration: config)
        webView.navigationDelegate = self
        webView.uiDelegate = self
        webView.translatesAutoresizingMaskIntoConstraints = false
        webView.isOpaque = false
        webView.backgroundColor = bg
        webView.scrollView.backgroundColor = bg
        webView.scrollView.bounces = false

        view.addSubview(webView)
        NSLayoutConstraint.activate([
            webView.topAnchor.constraint(equalTo: view.safeAreaLayoutGuide.topAnchor),
            webView.bottomAnchor.constraint(equalTo: view.safeAreaLayoutGuide.bottomAnchor),
            webView.leadingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.leadingAnchor),
            webView.trailingAnchor.constraint(equalTo: view.safeAreaLayoutGuide.trailingAnchor)
        ])

        if let startURL = URL(string: "\(LocalSchemeHandler.scheme)://\(LocalSchemeHandler.host)/index.html") {
            webView.load(URLRequest(url: startURL))
        }
    }

    private static func isAllowedExternalHost(_ host: String?) -> Bool {
        guard let h = host?.lowercased() else { return false }
        return h == "ngodukzi-mj.cloud.run"
            || h == "tlwong19-hub.github.io"
            || h == "github.com"
            || h == "drive.usercontent.google.com"
            || h == "drive.google.com"
            || h == "accounts.google.com"
    }

    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url,
           url.scheme?.lowercased() == "https",
           Self.isAllowedExternalHost(url.host) {
            UIApplication.shared.open(url, options: [:], completionHandler: nil)
        }
        return nil
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let url = navigationAction.request.url else {
            decisionHandler(.cancel)
            return
        }
        // Only allow the bundled local origin inside WKWebView main frame so iosBridge is never exposed to external origins
        if url.scheme?.lowercased() == LocalSchemeHandler.scheme && url.host?.lowercased() == LocalSchemeHandler.host {
            decisionHandler(.allow)
            return
        }
        if url.scheme?.lowercased() == "https",
           navigationAction.navigationType == .linkActivated,
           Self.isAllowedExternalHost(url.host) {
            UIApplication.shared.open(url, options: [:], completionHandler: nil)
        }
        decisionHandler(.cancel)
    }

    func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
        // Verify script message originated strictly from the bundled local app origin
        let origin = message.frameInfo.securityOrigin
        guard origin.protocol.lowercased() == LocalSchemeHandler.scheme,
              origin.host.lowercased() == LocalSchemeHandler.host else {
            return
        }
        guard message.name == "iosBridge",
              let dict = message.body as? [String: Any] else { return }
        let action = (dict["action"] as? String) ?? "pick"
        if action == "openUrl",
           let raw = dict["url"] as? String,
           let url = URL(string: raw),
           url.scheme?.lowercased() == "https",
           Self.isAllowedExternalHost(url.host) {
            UIApplication.shared.open(url, options: [:], completionHandler: nil)
            return
        }
        pendingMode = (dict["mode"] as? String) ?? "both"

        let picker = UIImagePickerController()
        picker.delegate = self
        if action == "capture" && UIImagePickerController.isSourceTypeAvailable(.camera) {
            picker.sourceType = .camera
        } else {
            picker.sourceType = .photoLibrary
        }
        present(picker, animated: true)
    }

    func imagePickerControllerDidCancel(_ picker: UIImagePickerController) {
        picker.dismiss(animated: true)
        let js = "window.__onTileScanResult && window.__onTileScanResult(\(Self.jsQuote(pendingMode)), {\"ok\":false,\"cancelled\":true}, null);"
        webView.evaluateJavaScript(js, completionHandler: nil)
    }

    func imagePickerController(_ picker: UIImagePickerController, didFinishPickingMediaWithInfo info: [UIImagePickerController.InfoKey: Any]) {
        picker.dismiss(animated: true)
        guard let rawImage = info[.originalImage] as? UIImage else {
            deliverError("讀取相片失敗")
            return
        }
        let mode = pendingMode
        DispatchQueue.global(qos: .userInitiated).async { [weak self] in
            guard let self = self else { return }
            let norm = Self.normalizedImage(rawImage, maxSide: 1600)
            let detJson = self.scanner.detectJson(image: norm)
            let preview = Self.previewDataURL(norm, maxSide: 720)
            let js = "window.__onTileScanResult && window.__onTileScanResult(\(Self.jsQuote(mode)), \(detJson), \(Self.jsQuote(preview)));"
            DispatchQueue.main.async {
                self.webView.evaluateJavaScript(js, completionHandler: nil)
            }
        }
    }

    private func deliverError(_ msg: String) {
        let js = "window.__onTileScanResult && window.__onTileScanResult(\(Self.jsQuote(pendingMode)), {\"ok\":false,\"error\":\(Self.jsQuote(msg))}, null);"
        webView.evaluateJavaScript(js, completionHandler: nil)
    }

    private static func normalizedImage(_ img: UIImage, maxSide: CGFloat) -> UIImage {
        let w = img.size.width
        let h = img.size.height
        let scale = min(1.0, maxSide / max(w, h))
        let newSize = CGSize(width: max(1, (w * scale).rounded()), height: max(1, (h * scale).rounded()))
        let fmt = UIGraphicsImageRendererFormat()
        fmt.scale = 1.0
        return UIGraphicsImageRenderer(size: newSize, format: fmt).image { _ in
            img.draw(in: CGRect(origin: .zero, size: newSize))
        }
    }

    private static func previewDataURL(_ img: UIImage, maxSide: CGFloat) -> String {
        let resized = normalizedImage(img, maxSide: maxSide)
        guard let jpeg = resized.jpegData(compressionQuality: 0.78) else { return "" }
        return "data:image/jpeg;base64," + jpeg.base64EncodedString()
    }

    private static func jsQuote(_ s: String) -> String {
        if let data = try? JSONSerialization.data(withJSONObject: [s]),
           let arr = String(data: data, encoding: .utf8),
           arr.count >= 2 {
            return String(arr.dropFirst().dropLast())
        }
        return "\"\""
    }
}
