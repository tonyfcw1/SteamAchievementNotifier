# SAN iCUE 第一阶段验证工具

独立 Windows x64 控制台程序。发布版已包含 .NET 运行时，不含海盗船 DLL、iCUE、服务或个人灯效。无需运行 SAN。只选一种控制方式，避免两个程序争用控制权。

## 在连接 K70 LUX RGB 的电脑上准备

1. 打开 iCUE，确认键盘正常、Game SDK 已启用。记下原有灯光和键位，退出其他正在接管灯光的游戏。先在 PowerShell 中进入解压后的目录，执行 `.\IcueProbe.exe check`。该命令只检查进程和默认配置文件，不检测键盘或判断 SDK 权限。
2. 在 iCUE 创建名为 `SAN_Rare` 的配置，设置容易识别的循环灯效，仅勾选 Lighting Effects 导出。名称要在导出前设好，单改文件名无效。导出后切回原来的配置，便于观察恢复。
3. 按 [社区目录说明](https://github.com/Legion2/open-cue-cli#profiles)，将 `SAN_Rare.cueprofile` 放入 `C:\ProgramData\Corsair\CUE5\GameSdkEffects\profiles`。iCUE 4 使用 CUE4。该目录可能需要管理员权限。在同目录的 `priorities.cfg` 中加入一行 `SAN_Rare=1`，已有优先级 1 时改用未占用的数字。保留其他条目。重启 iCUE，必要时重启服务。
4. 如果有来源可信、获准使用的 Game SDK DLL，执行下方 direct 命令，将示例路径换成实际绝对路径。普通 iCUE 设备 SDK DLL 不适用。没有该 DLL 时可跳过直连，按 [Open CUE Service](https://github.com/Legion2/open-cue-service) 说明单独启动服务，确认使用 profiles 目录和默认端口，再执行 service。工具不会安装或停止服务。

```powershell
.\IcueProbe.exe direct 'D:\GameSDK\CgSDK.x64_2015.dll'
# 或在本机服务已经启动的情况下
.\IcueProbe.exe service
```

## 观察与记录

按顺序播放 3 秒、8 秒、1 秒短播放，再连续播放两次 1.5 秒（间隔约 100 毫秒）。各组之间暂停 2 秒。另运行一次，在 8 秒播放期间按 Ctrl+C，确认能立即退出并恢复。不要直接强杀进程，强制终止无法保证清理。

记录 iCUE 版本、连接方式、控制台输出、每轮是否亮灯和停止、原动态灯效是否恢复、键位是否保持。服务状态和计时只能说明命令执行情况。若灯光未恢复，先关闭测试程序，在 iCUE 中关闭游戏集成再恢复原配置。请勿同时让其他程序操作 SAN_Rare。

直连错误码 1 可检查 iCUE 和游戏集成，2 检查控制权占用，5 或 7 检查目录和优先级。服务返回 404 时检查配置名称和目录。接口依据 [社区 Game SDK 封装](https://github.com/Legion2/open-cue-service/tree/main/src/CgSdk) 和 [服务控制器](https://github.com/Legion2/open-cue-service/tree/main/src/Controllers)，未确认所有版本兼容。

## 从源码构建与离线测试

在项目目录使用 .NET 10 SDK。模拟服务测试另需 Node.js 和空闲的本机 25555 端口。

```powershell
dotnet publish -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -o bin/portable
.\bin\portable\IcueProbe.exe simulate
node test-service.mjs
```

本次本机未检测到运行中的 iCUE、Corsair USB 设备或默认目录下的测试配置。实机验证待完成。模拟测试中的占用提示和 HTTP 500 是预期的失败场景。
