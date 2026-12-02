# iThread iPad 预览

该版本面向 iPadOS 18 及以上。应用内置编辑器，可离线创建和修改导图。
在首页进入「导入」即可从系统文件选择器打开导图。导入支持 iThread 的
`.ithread`、iThoughts 的 `.itmz`、幕布／FreeMind 的 `.mm` 和 Markdown 等格式。
保存或导出时，在「文件」选择器里选取目标目录。预览版单次导出上限为 16 MiB。

## 在 Mac 上运行

使用 Xcode 及 iPad 模拟器。模拟器档案解压后得到 `iThreadPad.app`，可安装到已启动的模拟器：

```sh
xcrun simctl install booted iThreadPad.app
xcrun simctl launch booted com.ithread.ipad.preview
```

## 从源码安装到自己的 iPad

在 Mac 上安装 Xcode、XcodeGen、Node.js 22 与 pnpm，从仓库根目录执行：

```sh
pnpm install --frozen-lockfile
pnpm exec vite build --mode ipad --target safari18 --outDir ipad/public
sips -z 1024 1024 build/icon-master.png --out ipad/App/Assets.xcassets/AppIcon.appiconset/AppIcon.png
cd ipad
xcodegen generate
open iThreadPad.xcodeproj
```

在 Xcode 登录自己的 Apple 账户，为 `iThreadPad` 目标选择签名团队和自己可用的唯一 Bundle Identifier，
连接 iPad 并选择该设备运行。Personal Team 的设备配置文件有有效期。见
[Apple 的设备运行说明](https://developer.apple.com/documentation/xcode/running-your-app-on-simulated-or-physical-devices)。
