#if targetEnvironment(simulator)
import UIKit
import WebKit

@MainActor
func makeEditorSmokeDiagnostics() -> WKUserScript {
    WKUserScript(source: """
    window.ithreadSmokeErrors = [];
    const recordSmokeError = (message) => {
      if (window.ithreadSmokeErrors.length < 6) {
        window.ithreadSmokeErrors.push(String(message).slice(0, 400));
      }
    };
    addEventListener('error', event => {
      recordSmokeError(event.message || event.target?.src || event.target?.href || 'resource error');
    }, true);
    addEventListener('unhandledrejection', event => recordSmokeError(event.reason));
    """, injectionTime: .atDocumentStart, forMainFrameOnly: true)
}

extension EditorViewController {
    func runEditorSmokeTest() {
        Task { @MainActor in
            let report: String
            do {
                try await waitFor("library startup", """
                    document.querySelector('.st-new') && typeof crypto.randomUUID === 'function'
                    """, attempts: 300)
                _ = try await webView?.evaluateJavaScript("document.querySelector('.st-new').click(); true")
                let input = "document.querySelector('input[type=file][accept*=\".itmz\"]')"
                try await waitFor("editor file input", input)
                _ = try await webView?.evaluateJavaScript("""
                    (() => {
                      const picker = \(input);
                      const data = new DataTransfer();
                      const xml = '<map version="1.0.1"><node TEXT="iPad smoke"><node TEXT="子主题"/></node></map>';
                      data.items.add(new File([xml], '幕布样例.mm'));
                      picker.files = data.files;
                      picker.dispatchEvent(new Event('change', { bubbles: true }));
                      return true;
                    })()
                    """)
                try await waitFor("imported branch", """
                    Array.from(document.querySelectorAll('.react-flow__node')).some(n => n.textContent.includes('子主题'))
                    """)
                try await waitFor("status bar clearance and visible toolbar", """
                    (() => {
                      const row = document.querySelector('.mm-topbar-row1');
                      return parseFloat(getComputedStyle(document.body).paddingTop) > 0
                        && row && row.scrollWidth <= row.clientWidth;
                    })()
                    """)
                _ = try await webView?.evaluateJavaScript("""
                    window.ithreadSmokeSaved = 'pending';
                    Capacitor.Plugins.IThreadFiles.saveFile({
                      filename: 'iPad-smoke.ithread',
                      mime: 'application/json',
                      base64: btoa('{"test":true}')
                    }).then(result => { window.ithreadSmokeSaved = result.saved; })
                      .catch(error => { window.ithreadSmokeSaved = String(error); });
                    true
                    """)
                var picker: UIDocumentPickerViewController?
                for _ in 0..<40 {
                    picker = presentedViewController as? UIDocumentPickerViewController
                    if picker != nil { break }
                    try await Task.sleep(for: .milliseconds(250))
                }
                guard let picker else { throw SmokeError(stage: "native Files export picker") }
                picker.delegate?.documentPickerWasCancelled?(picker)
                await picker.dismiss(animated: false)
                try await waitFor("cancelled native export", "window.ithreadSmokeSaved === false")
                report = "PASS: bundled editor launched, imported a Chinese FreeMind topic, fit the toolbar in the safe area, and presented the Files export picker."
            } catch {
                let detail = try? await webView?.evaluateJavaScript("""
                    JSON.stringify({
                      ready: document.readyState,
                      secureContext: isSecureContext,
                      uuid: typeof crypto.randomUUID,
                      rendered: document.querySelector('#root')?.childElementCount,
                      errors: window.ithreadSmokeErrors
                    })
                    """)
                report = "FAIL: \(error) on \(webView?.url?.absoluteString ?? "unknown page")\n"
                    + (detail as? String ?? "Web content diagnostics unavailable")
            }
            let caches = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
            try? report.write(to: caches.appendingPathComponent("ithread-smoke.txt"), atomically: true, encoding: .utf8)
        }
    }

    @MainActor
    private func waitFor(_ stage: String, _ expression: String, attempts: Int = 100) async throws {
        for _ in 0..<attempts {
            let result: Any? = try? await webView?.evaluateJavaScript("Boolean(\(expression))")
            if (result as? Bool) == true { return }
            try await Task.sleep(for: .milliseconds(200))
        }
        throw SmokeError(stage: stage)
    }
}

private struct SmokeError: Error, CustomStringConvertible {
    let stage: String
    var description: String { "Timed out waiting for \(stage)" }
}
#endif
