import Capacitor
import UIKit

@objc(IThreadFilesPlugin)
final class IThreadFilesPlugin: CAPPlugin, CAPBridgedPlugin, UIDocumentPickerDelegate {
    let identifier = "IThreadFilesPlugin"
    let jsName = "IThreadFiles"
    let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "saveFile", returnType: CAPPluginReturnPromise)
    ]
    private let maxBytes = 16 * 1024 * 1024
    private var pending: (call: CAPPluginCall, directory: URL)?

    @objc func saveFile(_ call: CAPPluginCall) {
        guard let filename = call.getString("filename"), !filename.isEmpty,
              filename.utf8.count <= 240, filename != ".", filename != "..",
              !filename.contains("/"), !filename.contains("\\"),
              filename.rangeOfCharacter(from: .controlCharacters) == nil,
              let base64 = call.getString("base64"), base64.utf8.count <= ((maxBytes + 2) / 3) * 4,
              let data = Data(base64Encoded: base64), data.count <= maxBytes else {
            call.reject("Invalid export or export larger than 16 MiB")
            return
        }
        DispatchQueue.main.async {
            guard self.pending == nil, let controller = self.bridge?.viewController,
                  controller.presentedViewController == nil, controller.viewIfLoaded?.window != nil else {
                call.reject("The iPad document picker is busy")
                return
            }
            let directory = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
            let file = directory.appendingPathComponent(filename)
            do {
                try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
                try data.write(to: file, options: .atomic)
            } catch {
                try? FileManager.default.removeItem(at: directory)
                call.reject("Could not prepare the export")
                return
            }
            let picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
            self.pending = (call, directory)
            picker.delegate = self
            controller.present(picker, animated: true)
        }
    }

    func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
        finish(saved: !urls.isEmpty)
    }

    func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
        finish(saved: false)
    }

    private func finish(saved: Bool) {
        guard let export = pending else { return }
        pending = nil
        try? FileManager.default.removeItem(at: export.directory)
        export.call.resolve(["saved": saved])
    }
}
