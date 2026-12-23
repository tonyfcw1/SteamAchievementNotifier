# SAN.iCUE · Windows x64

C# 子进程直接调用 Game SDK，不启动 Open CUE Service、不监听端口。独立包已含 .NET 运行时。Windows 安装包包含助手，不包含 Corsair 的 DLL。

## SAN 设置

在 Corsair iCUE 区域点“选择 DLL”，导入自行合法取得的可信 CgSDK.x64_2015.dll。旧版用户升级前请先保留自己的原文件。当前支持 3.0.165.0（SHA-256 为 FFE5F7961EC0770D505283DE21ABAC0BC3D4B6442E6BDC7192DF710E25E6FE10）。通过校验后，SAN 将副本存放在 Electron 用户数据目录的 plugins/icue 下。启用灯效后助手通过 --dll 使用该副本。文件验证成功不代表设备已连接。

更换时会停止正在播放的灯效并重启已启用的助手。校验失败不会覆盖已有副本。关闭开关保留副本，“移除副本”同时关闭功能。升级支持版本时需同步更新 icueDll.ts 和 GameSdk.cs 的校验值。

## 三档试灯

1. 解压，退出 Open CUE Service 和旧验证工具，保持 iCUE 运行。将第一阶段 direct 测试通过的可信 `CgSDK.x64_2015.dll` 放在 `SAN.iCUE.exe` 旁边。也可用下方命令指定原路径。
2. 沿用原有的 GameSdkEffects\profiles 目录。在 iCUE 中按下表命名并仅导出 Lighting Effects。普通档可以在 iCUE 中设为白色。名称取自配置内部，单改文件名无效。
3. 保留 priorities.cfg 原有内容，补齐缺失的名称和唯一优先级，例如 `SAN_Normal=1`、`SAN_Rare=2`、`SAN_100=3`，每项一行。已占用的数字换成其他空闲值。重启 iCUE，切回日常灯效。
4. 双击 Test-Lights.cmd。依次观察三档各亮 3 秒、间隔约 1 秒，确认停止后恢复原灯光。只有 SAN_Rare 时，列表中未配置的两档预期跳过。ready 仅代表进程就绪，首次播放才连接 SDK。

|档位|SAN 通知类型|默认配置名|
|---|---|---|
|普通|main、semi|SAN_Normal|
|稀有|rare|SAN_Rare|
|白金|plat、set|SAN_100|

```powershell
.\SAN.iCUE.exe --test --dll 'D:\GameSDK\CgSDK.x64_2015.dll'
.\SAN.iCUE.exe --test --simulate
```

## 标准输入输出

正常启动省略 --test，保持 stdin 打开。每行一个 UTF-8 JSON 对象。stdout 只输出 JSON 行，stderr 输出诊断信息。按以下顺序逐行发送，播放编号每次递增。

```json
{"action":"list"}
{"action":"configure","profiles":{"main":"SAN_Normal","rare":"SAN_Rare","plat":"SAN_100"}}
{"action":"play","id":1,"type":"main","duration":5000}
{"action":"play","id":2,"type":"rare","duration":8000}
{"action":"stop","id":1}
{"action":"stop","id":2}
{"action":"quit"}
```

- list 读取默认 CUE5 或 CUE4 下 profiles 的 priorities.cfg。可用 --profiles 指定该目录以核对列表，此选项不会改变 SDK 的 profiles 分组。未定位目录时 available 为 null，交由 SDK 判断。列表只代表配置声明。
- configure 只更新当前进程指定的档位，null 或空串关闭该档。名称支持英文字母和下划线。正式配置由 SAN 保存并在启动后下发。
- duration 为正整数毫秒。新播放替换旧播放，过期 stop 返回 ignored。达到时长或收到对应 stop 时停止。正常关闭 stdin 或 quit 会停止并释放控制权，强杀无法保证清理。
- skipped 表示关闭或配置缺失。error 表示命令或 SDK 失败，下一次播放可重新握手。若 iCUE 重启后仍不可用，重启助手。退出前等待进程结束。
- 实机确认需观察灯光。模拟使用 --simulate，不加载 DLL。

## 开发

项目链接第一阶段 IcueProbe/GameSdk.cs，构建时保留两个源码目录。使用 .NET 10 SDK，在本目录执行以下命令。测试需要 Node.js。

```powershell
dotnet publish -c Release -r win-x64 --self-contained true -p:PublishSingleFile=true -o bin/portable
node test.mjs
```
