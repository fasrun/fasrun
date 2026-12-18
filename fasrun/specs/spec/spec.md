# spec

规格管理：分层规格、变更提案与规格增量、规格自检与归档、双向追溯与漂移检测（技术方案 2.1、2.4、2.11）。需求条目与场景的写法与规格增量相同（SF-1 D-12）。

## Requirements

### Requirement: R-spec-001 规格格式自检
`fasrun spec validate [目录]` 必须检查规格目录中现行规格与各变更目录的格式：需求条目、场景、用户场景、设计条目与任务的编号合规；每条需求至少一个场景；MODIFIED 中的条目写出完整内容（说明与至少一个场景），且指向现行规格中已有的条目；REMOVED 中的条目写明原因与迁移方式；需求层的「待澄清」为空。每个错误必须报出错误类别、文件与行号；有任何错误时以非零状态退出。「场景的 THEN 可以判定」不在本命令的检查范围内。
#### Scenario: R-spec-001.S1 单仓规格目录通过
- GIVEN 单仓的 fasrun/ 目录
- WHEN 执行 `fasrun spec validate fasrun/`
- THEN 以 0 退出，没有错误
#### Scenario: R-spec-001.S2 编号不合规
- GIVEN 一个规格增量中有需求条目编号为 R-search-3
- WHEN 执行 `fasrun spec validate`
- THEN 报出编号格式错误，指明该文件与行号
#### Scenario: R-spec-001.S3 需求缺少场景
- GIVEN 一条 ADDED 需求下没有任何场景
- WHEN 执行 `fasrun spec validate`
- THEN 报出缺少场景的错误，指明该需求所在的文件与行号
#### Scenario: R-spec-001.S4 MODIFIED 没有写全
- GIVEN 一条 MODIFIED 需求只有说明、没有场景，或指向现行规格中不存在的条目
- WHEN 执行 `fasrun spec validate`
- THEN 报出 MODIFIED 不完整的错误，指明文件与行号
#### Scenario: R-spec-001.S5 REMOVED 没有写明原因
- GIVEN 一条 REMOVED 需求没有写原因或迁移方式
- WHEN 执行 `fasrun spec validate`
- THEN 报出 REMOVED 缺少原因的错误，指明文件与行号
#### Scenario: R-spec-001.S6 待澄清不为空
- GIVEN 一个变更目录的 requirements.md 中「待澄清」下有内容
- WHEN 执行 `fasrun spec validate`
- THEN 报出待澄清不为空的错误，指明文件与行号

### Requirement: R-spec-002 规格覆盖与依赖自检
`fasrun spec validate` 必须检查每个变更目录内的覆盖与依赖：每个用户场景至少指向一条需求条目，且指向的条目存在；每条设计条目都对应到至少一条需求条目；每条需求条目至少被一个任务覆盖，每个任务都对应到需求条目；任务依赖无环，且依赖的任务存在；任务的修改范围不超出项目配置中允许的路径。没有 design.md 或 tasks.md 的变更目录只检查已有的层。错误的报告方式同 R-spec-001。
#### Scenario: R-spec-002.S1 用户场景没有对应的需求
- GIVEN 一个用户场景没有列出实现它的需求条目，或列出的条目不存在
- WHEN 执行 `fasrun spec validate`
- THEN 报出用户场景覆盖错误，指明该用户场景
#### Scenario: R-spec-002.S2 设计条目没有对应的需求
- GIVEN design.md 中一条设计条目没有写对应需求
- WHEN 执行 `fasrun spec validate`
- THEN 报出设计对应错误，指明该设计条目
#### Scenario: R-spec-002.S3 需求没有任务覆盖
- GIVEN 规格增量中有一条需求条目，tasks.md 中没有任务对应它
- WHEN 执行 `fasrun spec validate`
- THEN 报出任务覆盖错误，指明该需求条目
#### Scenario: R-spec-002.S4 任务依赖有环
- GIVEN tasks.md 中 T002 依赖 T003，T003 依赖 T002
- WHEN 执行 `fasrun spec validate`
- THEN 报出依赖成环的错误，列出环上的任务
#### Scenario: R-spec-002.S5 修改范围超出允许的路径
- GIVEN 项目配置只允许 apps/、packages/、plugins/、tools/、deploy/、docs/、fasrun/ 与 .github/，一个任务的修改范围是 /etc/hosts
- WHEN 执行 `fasrun spec validate`
- THEN 报出修改范围越界的错误，指明该任务

### Requirement: R-spec-003 现行规格骨架
规格目录的 specs/ 下必须为 entry、identity、spec、knowledge、orchestration、environment、governance、insight、connect 九个能力域各建一个能力目录与 spec.md，另建 platform 能力存放工程与部署类需求；每个 spec.md 至少有标题与说明，可以暂无需求条目。`fasrun spec validate` 必须接受没有需求条目的现行规格。
#### Scenario: R-spec-003.S1 空的现行规格通过自检
- GIVEN specs/ 下十个能力的 spec.md 都只有标题与说明
- WHEN 执行 `fasrun spec validate`
- THEN 以 0 退出

### Requirement: R-spec-004 规格归档
`fasrun spec archive <变更目录>` 必须把变更目录中的规格增量合并进现行规格：ADDED 追加条目，MODIFIED 替换同编号的条目，REMOVED 删除条目，RENAMED 修改条目名称而保留编号；然后把变更目录移到 changes/archive/<日期>-<工作编号>-<简述>/。合并前先运行自检，自检不通过或增量与现行规格冲突（如 ADDED 的编号已存在、MODIFIED 或 REMOVED 的编号不存在）时不做任何修改并以非零状态退出。归档后的规格目录必须通过自检。
#### Scenario: R-spec-004.S1 归档合并增量
- GIVEN 一个变更目录含一条 ADDED、一条 MODIFIED、一条 REMOVED 与一条 RENAMED
- WHEN 执行 `fasrun spec archive` 于该目录
- THEN 现行规格中新增、替换、删除与改名都已生效；变更目录移入 changes/archive/ 且目录名以归档日期开头；`fasrun spec validate` 通过
#### Scenario: R-spec-004.S2 冲突时不做修改
- GIVEN 一个变更目录 ADDED 的条目编号已存在于现行规格
- WHEN 执行 `fasrun spec archive` 于该目录
- THEN 命令以非零状态退出，现行规格与变更目录都没有变化

### Requirement: R-spec-005 规格层、变更提案模型与可替换起草契约
`spec` 插件必须在 `spec` schema 中维护规格层（需求/设计/任务）、现行规格索引与变更提案记录（严格遵守表规范与 RLS），正文以不可变数据引用存储；必须定义可替换的澄清分级与规格起草 agent 步骤契约（输出受控结构化结果与规格增量引用），M1 验证环境支持接入可控桩完成工单到规格 PR 确认闭环，M2 沿用同一契约无缝接入真实执行器。
#### Scenario: R-spec-005.S1 起草契约产出规格层与变更提案数据引用
- GIVEN 一项经受理创建的工作与一个实现起草契约的可控桩
- WHEN 前段执行澄清分级与需求层起草步骤
- THEN `spec` schema 写入带数据引用的需求层规格与变更提案记录，输出仅保留契约声明字段

### Requirement: R-spec-006 规格自检、开规格 PR 与评审状态同步
`spec` 插件必须向 `orchestration` 登记「规格自检」与「开规格 PR」系统步骤：起草产出必须先通过 `@fasrun/plugin-spec-common` 的 `validateSpecs` 自检（待澄清为空且覆盖完整）才允许经 `connect` 开出规格 PR；规格层的确认状态必须只由对应规格 PR 的外部评审结果同步而来，任何接口或 agent 都不得绕过 PR 评审直接将规格标为已确认。
#### Scenario: R-spec-006.S1 自检通过开规格 PR 并由评审批准同步确认
- GIVEN 一份通过 `validateSpecs` 自检的需求层规格草稿
- WHEN 执行规格自检与开规格 PR 步骤，随后由需求评审人在该 PR 提交批准评审
- THEN 系统经 `connect` 创建规格 PR 并在批准前保持 `in_review`；收到需求评审人批准事件后规格层转为 `approved` 并唤醒人工关卡推进控制流
#### Scenario: R-spec-006.S2 自检失败阻断开 PR 且拒绝直接修改确认状态
- GIVEN 一份待澄清不为空的规格草稿，以及一次绕过 PR 直接将规格层改为已确认的请求
- WHEN 分别执行开规格 PR 步骤与直接修改请求
- THEN 自检失败阻止开出规格 PR 并返回具体错误；绕过 PR 评审的直接确认请求被拒绝

### Requirement: R-spec-007 Fasfile 基线读取与须事前确认领域评审路由
`spec` 插件必须按工作所基于的基线提交读取并校验仓库根目录的 `Fasfile`（主分支后续修改只对之后开始的工作生效）；若 `Fasfile` 声明放宽组织安全策略或环境模板，校验必须拒绝；当本次规格涉及 `Fasfile` 中声明的须事前确认领域（如模型调用与成本）时，开规格 PR 步骤必须自动将该领域的确认人加入评审人列表，并在其确认前不通过该规格关卡。
#### Scenario: R-spec-007.S1 涉及须事前确认领域时自动加入领域确认人评审
- GIVEN 仓库基线提交的 `Fasfile` 声明「模型调用与成本」领域须由指定确认人事前确认，且本次规格增量触及该领域
- WHEN 系统开出规格 PR 并收到普通需求评审人批准、随后收到该领域确认人批准
- THEN 领域确认人被自动加入规格 PR 评审人；仅普通需求评审人批准时关卡继续等待，待领域确认人一并批准后才确认通过
#### Scenario: R-spec-007.S2 放宽组织安全策略的 Fasfile 被拒绝且基线版本隔离
- GIVEN 一份试图放宽组织内容排除策略的 `Fasfile`，以及一项已开始的工作在主分支更新 `Fasfile` 后继续运行
- WHEN 分别校验该 `Fasfile` 与读取进行中工作的 `Fasfile`
- THEN 放宽策略的 `Fasfile` 校验失败；进行中工作仍读取其启动基线提交时的 `Fasfile`

### Requirement: R-spec-008 执行期 Fasfile 约束说明注入与代码 PR 执行范围核对
`spec` 插件必须在编码步骤启动前基于工作基线提交的 `Fasfile` 生成结构化约束说明并随任务传入执行器；在代码 PR 检查阶段必须运行系统步骤「执行范围核对」：比对 PR 实际改动文件与对应任务声明的修改范围及 `fasrun.yaml` 允许的公共文件（如锁文件、变更说明与根 `tsconfig.json`），拦截任何越界改动或触及 `Fasfile` 声明禁止修改路径的改动，并核验任务中列出的测试用例编号全部出现在该 PR 的测试代码中；任一项不通过即判检查失败并交续修回路处理。
#### Scenario: R-spec-008.S1 执行输入包含基线 Fasfile 约束且合法范围改动（含公共文件）通过核对
- GIVEN 工作已绑定基线提交的 `Fasfile` 与 `fasrun.yaml` 公共文件白名单，且任务声明了修改范围与测试用例编号
- WHEN 派发编码执行，随后 PR 仅修改任务范围内的源码、公共文件并包含任务列出的全部用例编号
- THEN 执行器收到的上下文明确包含基线 `Fasfile` 约束说明，且执行范围核对系统步骤判定通过
#### Scenario: R-spec-008.S2 越界文件、禁止修改路径或缺失任务用例编号被范围核对拒绝
- GIVEN 一条代码 PR 修改了任务范围之外的文件、触及 `Fasfile` 声明的禁止修改路径，或遗漏任务声明的测试用例编号
- WHEN 检查阶段运行执行范围核对系统步骤
- THEN 核对返回不通过并列出确切的越界文件、禁止路径或缺失用例编号，触发续修回路而不放行评审

### Requirement: R-spec-009 现行规格浏览、追溯视图与三类来源漂移检测
`spec` 插件必须提供现行规格目录树浏览、需求条目与场景详情、测试覆盖追溯状态视图（支撑 B8），以及覆盖 2.11 全部三类来源的规格漂移检测引擎：（1）追溯漂移：主干上现行规格的场景缺少通过的对应用例编号；（2）绕过规格漂移：合并进主干、但不属于任何变更目录的代码修改落入某能力现行规格声明的路径范围内；（3）定期核对漂移：每周由 `漂移核对` agent 步骤抽查本周有改动的能力，对照现行规格与代码列出不一致项。三类来源均必须产出结构化漂移提示（含来源类别、能力域、关联条目、证据与「发起工作修正」入口）；漂移提示必须经人确认后才能转为工作，agent 核对结论绝不自动修改规格或代码；在完全合规且无越界改动的干净仓库上必须保证零误报。
#### Scenario: R-spec-009.S1 三类来源各注入一处漂移均被检出且干净仓库零误报
- GIVEN 仓库存在声明覆盖路径的现行规格及完整用例追溯，在干净状态下执行检测后，再分别注入缺失对应用例、绕过变更目录直改能力路径文件、以及定期核对发现实现与规格不一致三类漂移
- WHEN 运行漂移检测引擎并查询 B8 漂移提示列表
- THEN 干净仓库产出零条漂移提示；注入后三类漂移全部被准确检出并附带证据与「发起工作修正」入口，且未自动改动任何规格或代码文件
#### Scenario: R-spec-009.S2 漂移提示经人确认后发起修正工作
- GIVEN B8 存在一条已检出的漂移提示
- WHEN 具备 `work.create` 权限的成员点击「发起工作修正」并确认
- THEN 系统基于该漂移证据创建新工作并关联对应能力规格，未确认的漂移提示不会自动创建工作

### Requirement: R-spec-010 归档设计按能力域索引与规划阶段历史设计参考读取
`spec` 必须在 `fasrun spec archive` 与控制平面归档步骤中为已归档的 `design.md` 按能力域建立持久化索引（2.11、3.10 `TC-KNW`）：索引记录归档变更编号、归档日期、归档路径、所涉能力域列表、设计条目（`D-*`）与关键决策摘要；当规划或起草同一能力域的新工作时，系统必须按能力域自动检索相关的已归档历史设计列表并以数据引用传入规划上下文；已归档历史设计经人确认过，标记为可信参考输入（仅作背景与决策理由参考，不构成强制约束）。
#### Scenario: R-spec-010.S1 归档变更自动写入能力域设计索引且规划同能力新工作时可读取历史设计
- GIVEN 某变更目录包含涉及 `connect` 与 `orchestration` 两个能力域的已批准 `design.md`
- WHEN 执行 `fasrun spec archive`（或平台归档步骤）完成归档，随后为 `connect` 能力域发起一项新工作的规划阶段
- THEN 归档后能力域设计索引中准确写入该变更的 `design.md` 记录并同时关联 `connect` 与 `orchestration`；新工作规划上下文自动检索并加载 `connect` 历史设计条目，标记为经人确认的可信只读参考输入而不强制锁死新设计
