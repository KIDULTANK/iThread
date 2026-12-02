# iThread for macOS · Mac 预览版

需要 macOS 13 Ventura 或更高版本。在「关于本机」查看机型，Apple 芯片下载
`iThread-0.7.1-macOS-arm64.dmg`，Intel 芯片下载 `iThread-0.7.1-macOS-x64.dmg`。
打开磁盘映像，将 `iThread.app` 拖到「应用程序」。

预览包使用临时签名，尚未经过 Apple Developer ID 签名和公证。首次打开时，
如果 macOS 提示无法验证开发者，可在核对 `SHA256SUMS.txt` 后按
[Apple 的说明](https://support.apple.com/zh-cn/102445)为此应用处理。

在 Finder 用「打开方式 → iThread」打开 `.ithread`。在软件中按 `⌘O` 也可打开
`.itmz`、幕布或 FreeMind 的 `.mm` 和 Markdown，导入后按 `⌘S` 保存为 `.ithread`。
从另一台电脑迁移时，在 Mac 打开导出的 `.ithread` 文件。

## English

Requires macOS 13 Ventura or later. Choose the `arm64` disk image for Apple silicon or the
`x64` disk image for Intel. Open the DMG and drag iThread into Applications.

The preview uses ad hoc signing. It has not been signed with a Developer ID or notarized.
Verify the SHA-256 checksum before opening it. See [Apple's instructions](https://support.apple.com/en-us/102445)
if macOS shows an unidentified developer prompt.

Use Finder's **Open With → iThread** for an `.ithread` file, or press **⌘O** in iThread to import
`.itmz`, FreeMind `.mm` and Markdown. Save imported maps as `.ithread` with **⌘S**.

### Build from source on a Mac

```sh
pnpm install --frozen-lockfile
node node_modules/electron/install.js
pnpm desktop:mac
```

The DMG is written to `release/mac` for the build machine's architecture.
