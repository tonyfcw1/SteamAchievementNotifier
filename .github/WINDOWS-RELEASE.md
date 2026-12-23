# Windows 自定义版发布

推送 custom 会运行 Windows 测试。Fork 需要先在 Actions 页面启用工作流。
待测试通过，从已推送的 custom 提交创建标签。基础版本须匹配 package.json，
序号从 1 开始递增，已发布标签不要复用。

- v2.0.2-custom.1 发布正式版。
- v2.0.2-custom.2-beta.1 发布预览版。
- 官方标签不触发发布。手动运行只生成保留一天的构建产物，网页入口要求默认分支包含该工作流。

工作流使用标准 Windows runner 和 .NET 10、Node 24。构建不签名，
只在发布任务中使用 GitHub 自动提供的令牌将安装包和 SHA256SUMS.txt 上传到当前仓库。
不上传 latest.yml，不改应用内版本或更新源。安装包保留 SAN.iCUE 助手，Corsair DLL 由用户导入。
用 Get-FileHash -Algorithm SHA256 检查下载的安装包。
