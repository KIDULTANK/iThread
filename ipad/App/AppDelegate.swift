import Capacitor
import UIKit
import WebKit

@main
final class AppDelegate: UIResponder, UIApplicationDelegate {}

final class SceneDelegate: UIResponder, UIWindowSceneDelegate {
    var window: UIWindow?

    func scene(_ scene: UIScene, willConnectTo session: UISceneSession,
               options connectionOptions: UIScene.ConnectionOptions) {
        guard let windowScene = scene as? UIWindowScene else { return }
        let window = UIWindow(windowScene: windowScene)
        window.rootViewController = EditorViewController()
        self.window = window
        window.makeKeyAndVisible()
    }
}

final class EditorViewController: CAPBridgeViewController {
    #if targetEnvironment(simulator)
    private var smokeStarted = false
    #endif
    override func capacitorDidLoad() {
        bridge?.registerPluginInstance(IThreadFilesPlugin())
    }

    #if targetEnvironment(simulator)
    override func webViewConfiguration(for instanceConfiguration: InstanceConfiguration) -> WKWebViewConfiguration {
        let configuration = super.webViewConfiguration(for: instanceConfiguration)
        if ProcessInfo.processInfo.arguments.contains("--ithread-smoke") {
            configuration.userContentController.addUserScript(makeEditorSmokeDiagnostics())
        }
        return configuration
    }

    override func viewDidAppear(_ animated: Bool) {
        super.viewDidAppear(animated)
        if !smokeStarted && ProcessInfo.processInfo.arguments.contains("--ithread-smoke") {
            smokeStarted = true
            runEditorSmokeTest()
        }
    }
    #endif
}
