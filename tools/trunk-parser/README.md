# 主干代码地图解析器

Core 镜像在构建阶段通过 Cargo 锁文件编译解析器。直接运行 Core 时，在仓库根目录执行以下命令。

```sh
cargo build --locked --manifest-path tools/trunk-parser/Cargo.toml
cargo test --locked --manifest-path tools/trunk-parser/Cargo.toml
```

本机默认使用 `tools/trunk-parser/target/debug/fasrun-trunk-parser`。可用 `FASRUN_TRUNK_PARSER` 指定已构建的可执行文件绝对路径。设置该变量后，仓库接入集成测试也会运行实际的解析器。

更新地图时，连接器只从已绑定仓库默认分支读取受限快照，按组织与 Fasfile 规则排除文件。分支或提交发生变化时须先同步仓库。Core 按文件内容摘要复用未变更的导出符号，通过标准输入发送变更文件，解析器按路径输出符号名与行号。支持 TypeScript、TSX、JavaScript、JSX、Java、Go、Python 和 Rust。构建配置和测试引用由 Core 确定性提取。

解析器不执行仓库命令，不调用模型。缺少解析器或解析失败时，地图更新报错并保留原缓存。
