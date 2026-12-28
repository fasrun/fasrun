# platform

平台工程：单仓结构与构建、持续集成、命令行、仓库配置与统一命名。需求条目与场景的写法与规格增量相同（SF-1 D-12）。

## Requirements

### Requirement: R-platform-017 仓库配置与 Fasfile
单仓根目录必须有 fasrun.yaml 与 Fasfile，并在 .gitignore 中忽略 fasrun.local.yaml。fasrun.yaml 必须声明 version 与规格根目录 fasrun/。Fasfile 必须使用 YAML，顶层声明 version: 1，并写明单仓现行的约束：Node.js 24、pnpm 12、TypeScript 6.0、ESLint 10.13、Vitest 4.1.12；质量门槛与测试方案 3.1 一致（合并前必须通过的检查；application 层行覆盖率不低于 80%；校验器、条件表达式、权限规则与可信度传递的分支覆盖率不低于 90%）；高风险路径为 .github/、fasrun/specs/、数据库迁移与依赖清单。`protected_paths`（如 `fasrun/changes/archive/`）指已归档内容不可人工或编码阶段修改，系统归档步骤（`fasrun spec archive` 与平台归档流程）不受限制。仓库脚本层的 `Fasfile` 校验规则（`tools/scripts/src/repo-config.ts`）必须与 `@fasrun/plugin-spec-common` 的 `Fasfile` 顶层字段对齐，支持 `version`、`principles`、`stack`、`quality_gates`、`protected_paths`、`high_risk_paths`、`agent`、`review_rules`（专门评审规则）、`pre_confirm_domains`（须事前确认的领域与确认人）、`forbidden_paths`、`security_overrides`、`spec_first`、`spec_validate`、`autoRepairOnCiFailure`、`maxCiRepairAttempts`、`commitPolicy`；并对 `review_rules`（数组，每项须含非空 `domain` 与非空 `instructions`）和 `pre_confirm_domains`（数组，每项须含非空 `domain` 与至少一名非空确认人的 `confirmers` 数组）实施基础结构校验；version 不为 1 或出现未知顶层字段时校验不通过。
#### Scenario: R-platform-017.S1 单仓的两份文件通过最小 schema
- GIVEN 单仓根目录的 fasrun.yaml 与 Fasfile
- WHEN 按本阶段的 schema 校验两份文件
- THEN 都通过；fasrun.yaml 的规格根目录为 fasrun/；Fasfile 的高风险路径包含 .github/ 与 fasrun/specs/
#### Scenario: R-platform-017.S2 未知顶层字段与错误版本被拒绝
- GIVEN 一份含未知顶层字段的 Fasfile，以及一份 version 为 2 的 Fasfile
- WHEN 按本阶段的 schema 校验
- THEN 两份都不通过，错误中指明字段名或版本
#### Scenario: R-platform-017.S3 本地覆盖文件不进仓库
- GIVEN 根目录有一份 fasrun.local.yaml
- WHEN 查看 git 的忽略规则
- THEN 该文件被忽略
#### Scenario: R-platform-017.S4 合法扩展顶层字段通过校验且明确 protected_paths 归档例外
- GIVEN 一份声明 `version: 1`、包含合法 `review_rules`（每项含非空 `domain` 与 `instructions`）、合法 `pre_confirm_domains`（每项含非空 `domain` 与至少一名非空 `confirmers`）以及 `forbidden_paths`、`security_overrides`、`spec_first`、`spec_validate`、`autoRepairOnCiFailure`、`maxCiRepairAttempts`、`commitPolicy` 与 `protected_paths` 的 Fasfile
- WHEN 运行 `tools/scripts/src/repo-config.ts` 的 `validateRepoConfig` 校验
- THEN 校验通过且无错误；规格口径明确 `protected_paths` 仅禁止人工或编码阶段修改已归档内容，系统归档步骤不受限制
#### Scenario: R-platform-017.S5 非法 review_rules 或 pre_confirm_domains 结构被拒绝
- GIVEN 包含非法 `review_rules`（非数组、缺少或为空的 `domain` / `instructions`）或非法 `pre_confirm_domains`（非数组、缺少或为空的 `domain`、`confirmers` 缺失或为空数组或含空字符串）的 Fasfile
- WHEN 运行 `tools/scripts/src/repo-config.ts` 的 `validateRepoConfig` 校验
- THEN 校验失败，错误中指明具体字段与违规原因

### Requirement: R-platform-018 统一命名与品牌文档
单仓中的目录、包、命令、环境变量、设计令牌、链路与日志属性、数据库会话变量、镜像、命名空间、Kubernetes 标签与文档必须按技术方案 2.1「命名规范」使用 fasrun：规格根目录 fasrun/；根包名 fasrun，工作区包为 @fasrun/*；宿主目录 apps/fasrun-*；组件写作 FASRUN-<组件>-<类型>；命令行 fasrun（别名 fas）；环境变量前缀 FASRUN_；设计令牌 --fasrun-；属性与会话变量 fasrun.*；Kubernetes 标签前缀 fasrun.dev/。仓库必须有 docs/brand-and-naming.md（品牌规范全文），CONTRIBUTING.md 必须引用它；README 首段必须使用固定的实体定义句，顶端链接到 https://fasrun.dev。全仓不得残留旧名；旧名清单只放在残留检查配置文件 tools/scripts/old-names.yaml 中，例外为该配置文件、GradoAI/sf-optio 与 SF-2 的归档目录 fasrun/changes/archive/<日期>-SF-2-rename-fasrun/。
#### Scenario: R-platform-018.S1 没有旧名残留
- GIVEN main 分支
- WHEN 按残留检查配置中的旧名清单搜索全部受版本控制的文件
- THEN 除该配置文件、GradoAI/sf-optio 与 SF-2 的归档目录外没有结果
#### Scenario: R-platform-018.S2 工作区包使用新名字
- GIVEN 单仓的全部 package.json
- WHEN 读取包名
- THEN 根包名为 fasrun，其余包名都以 @fasrun/ 开头
#### Scenario: R-platform-018.S3 品牌文档与 README
- GIVEN 单仓的 README.md 与 CONTRIBUTING.md
- WHEN 读取 README 的顶端与首段，以及 CONTRIBUTING.md
- THEN README 顶端链接到 https://fasrun.dev，首段是实体定义句；CONTRIBUTING.md 链接到 docs/brand-and-naming.md

### Requirement: R-platform-001 单仓结构与构建
单仓必须是一个 pnpm 工作区，目录结构为 apps/、packages/、plugins/、tools/、deploy/、docs/ 与 fasrun/；构建由 Turborepo 编排，TypeScript 以项目引用组织并全部开启严格模式，库包用 tsdown 打包，版本与变更记录由 Changesets 管理。pnpm 必须设置新版本的最短等待期，并默认不执行依赖的安装脚本。
#### Scenario: R-platform-001.S1 全新克隆后构建通过
- GIVEN 一份全新克隆的仓库
- WHEN 执行 `pnpm install --frozen-lockfile` 与 `pnpm build`
- THEN 所有包构建成功，`pnpm typecheck` 在严格模式下没有错误
#### Scenario: R-platform-001.S2 依赖安装脚本默认不执行
- GIVEN 一个声明了 postinstall 脚本、且不在允许清单中的依赖
- WHEN 执行 `pnpm install`
- THEN 该脚本没有被执行

### Requirement: R-platform-002 统一代码规范与依赖方向检查
ESLint、Prettier、TypeScript 基础配置与 commitlint 的统一配置必须放在 tools/ 中，由所有包共用。ESLint 必须按包角色检查依赖方向：插件之间只能依赖对方的 -common、-node、-react 包；-backend、-backend-module-*、-web、-web-module-* 包不能被其他包依赖；平台基础包不能依赖插件包。违规时报错，并指明文件、行与违反的规则。提交信息必须符合 Conventional Commits。
#### Scenario: R-platform-002.S1 引用其他插件的后端包被拦下
- GIVEN 一个插件包的源码导入了另一个插件的 -backend 包
- WHEN 执行 `pnpm lint`
- THEN ESLint 报错，输出中包含该文件与行号，以及依赖方向规则的名称
#### Scenario: R-platform-002.S2 契约包依赖后端包被拦下
- GIVEN 一个 -common 包导入了任意 -backend 包
- WHEN 执行 `pnpm lint`
- THEN ESLint 报错
#### Scenario: R-platform-002.S3 允许的依赖不报错
- GIVEN 一个 -backend 包导入了另一个插件的 -common 包
- WHEN 执行 `pnpm lint`
- THEN 没有依赖方向的错误
#### Scenario: R-platform-002.S4 不合规范的提交信息被拒
- GIVEN 提交信息为「update stuff」
- WHEN commitlint 检查该提交信息
- THEN 检查失败

### Requirement: R-platform-003 仓库协作规则
仓库根目录必须有 CLAUDE.md，写明本仓库的开发纪律：先规格后代码、分支与提交规则、命名规范、发现缺项时的做法；只写规则，不写方案文档的内部细节。仓库必须有 CODEOWNERS：fasrun/changes/**/requirements.md 与 fasrun/specs/** 归需求评审人；.github/** 单独归 PontusAI，CI 配置的修改由人放行；其余路径至少有两名所有者，使每个 PR 都有作者之外的评审人。
#### Scenario: R-platform-003.S1 每条路径都有作者之外的所有者
- GIVEN 仓库中的 CODEOWNERS
- WHEN 对仓库中的任意文件路径求所有者
- THEN 结果非空；除单独归属一人的路径外，所有者不少于两人
#### Scenario: R-platform-003.S2 规格路径归需求评审人
- GIVEN 仓库中的 CODEOWNERS
- WHEN 对 fasrun/specs/platform/spec.md 与 fasrun/changes/SF-1-engineering-skeleton/requirements.md 求所有者
- THEN 所有者为需求评审人
#### Scenario: R-platform-003.S3 CI 配置单独归 PontusAI
- GIVEN 仓库中的 CODEOWNERS
- WHEN 对 .github/workflows/ci.yml 与 .github/CODEOWNERS 求所有者
- THEN 所有者只有 PontusAI

### Requirement: R-platform-004 服务宿主
apps/ 下必须有 fasrun-core-svc、fasrun-connect-svc、fasrun-node-svc、fasrun-portal-web、fasrun-dev-cli 五个宿主，都能启动。后端宿主（fasrun-core-svc、fasrun-connect-svc、fasrun-node-svc）必须用 Fastify 5 提供 HTTP，用 Awilix 为每个后端插件建立隔离的依赖注入容器并装配插件，用 pino 输出结构化日志，并提供 /healthz（进程存活）与 /readyz（依赖就绪）。只有 fasrun-core-svc 的 /readyz 检查数据库；fasrun-connect-svc 的 /readyz 检查能否连到 fasrun-core-svc，不直连数据库；fasrun-node-svc 没有数据库，/readyz 只检查进程内初始化完成。fasrun-portal-web 也必须提供 /healthz 与 /readyz。
#### Scenario: R-platform-004.S1 fasrun-core-svc 在数据库可用时就绪
- GIVEN fasrun-core-svc 已启动，配置的数据库可以连接
- WHEN 请求 GET /readyz
- THEN 返回 200
#### Scenario: R-platform-004.S2 fasrun-core-svc 在数据库不可用时 readyz 失败而 healthz 正常
- GIVEN fasrun-core-svc 已启动，配置的数据库无法连接
- WHEN 分别请求 GET /readyz 与 GET /healthz
- THEN /readyz 返回 503，/healthz 返回 200
#### Scenario: R-platform-004.S3 日志为结构化日志
- GIVEN 任一后端宿主已启动
- WHEN 它处理一次 HTTP 请求
- THEN 标准输出中对应的日志行是 JSON，包含级别、时间、消息与请求标识
#### Scenario: R-platform-004.S4 前端宿主与命令行可以启动
- GIVEN 已完成构建
- WHEN 启动 fasrun-portal-web 并请求首页与 /readyz，再执行 `fasrun --version`
- THEN fasrun-portal-web 返回首页，/readyz 返回 200；`fasrun --version` 输出版本号并以 0 退出
#### Scenario: R-platform-004.S5 fasrun-connect-svc 的就绪取决于 fasrun-core-svc
- GIVEN fasrun-connect-svc 已启动，没有配置任何数据库连接
- WHEN fasrun-core-svc 可以连接时请求 GET /readyz，再停止 fasrun-core-svc 后分别请求 GET /readyz 与 GET /healthz
- THEN 第一次 /readyz 返回 200；停止后 /readyz 返回 503，/healthz 返回 200
#### Scenario: R-platform-004.S6 fasrun-node-svc 在初始化完成后就绪
- GIVEN fasrun-node-svc 已启动，没有配置任何数据库连接
- WHEN 进程内初始化完成后分别请求 GET /readyz 与 GET /healthz
- THEN 两者都返回 200

### Requirement: R-platform-005 后端插件框架基础包
packages/ 下必须有 backend-plugin-api、backend-defaults、contracts-core、test-utils、cli-templates、frontend-plugin-api、frontend-app、ui 八个基础包。backend-plugin-api 必须能定义后端插件、插件模块、服务引用与扩展点，插件声明自己依赖的服务。backend-defaults 必须实现配置、日志、数据库三项默认服务，其余默认服务只定义接口。frontend-plugin-api、frontend-app、ui 只需建包并提供占位导出。
#### Scenario: R-platform-005.S1 插件拿到声明的默认服务
- GIVEN 一个声明依赖配置、日志与数据库服务的后端插件
- WHEN 宿主启动并装配它
- THEN 插件的初始化收到三项服务的实现，且每个插件的容器互相隔离
#### Scenario: R-platform-005.S2 依赖未实现的服务时启动失败
- GIVEN 一个声明依赖尚未实现的默认服务的后端插件
- WHEN 宿主启动
- THEN 宿主以非零状态退出，错误中包含错误码、插件名与服务名

### Requirement: R-platform-006 插件脚手架
`fasrun plugin new <插件> --role <角色>` 必须按插件包角色生成包：包名为 @fasrun/plugin-<插件>-<角色>；-backend 包按 starter、application、infrastructure、common 四层生成目录并带 migrations/；生成后自动在对应的宿主中注册。九个能力域插件（entry、identity、spec、knowledge、orchestration、environment、governance、insight、connect）的 -common 与 -backend 空骨架必须由它生成。脚手架只负责初始生成与注册：生成结果的回归必须在临时工作区运行实际命令，与受版本控制的独立预期夹具比较完整文件清单与内容，预期值不得在测试运行时由同一渲染器生成；已提交的插件按已批准的任务演进，不要求与模板一致，只检查宿主注册。
#### Scenario: R-platform-006.S1 生成并注册后端插件
- GIVEN 一个不存在的插件名
- WHEN 执行 `fasrun plugin new demo --role backend`
- THEN 生成 plugins/demo/demo-backend，含四层目录与 migrations/；fasrun-core-svc 的插件注册中包含它；构建、代码检查与测试通过
#### Scenario: R-platform-006.S2 角色不合法时不写入
- GIVEN 角色为 server
- WHEN 执行 `fasrun plugin new demo --role server`
- THEN 命令以非零状态退出并列出合法的角色，没有写入任何文件
#### Scenario: R-platform-006.S3 包已存在时拒绝覆盖
- GIVEN plugins/demo/demo-backend 已存在
- WHEN 再次执行 `fasrun plugin new demo --role backend`
- THEN 命令以非零状态退出，已有文件不变
#### Scenario: R-platform-006.S4 生成结果与独立夹具一致
- GIVEN 受版本控制的 backend 与 common 角色预期夹具
- WHEN 在临时工作区执行 `fasrun plugin new demo --role backend` 与 `fasrun plugin new demo --role common`
- THEN 生成文件的清单与内容和夹具完全一致；生成输出或夹具任一方被改动时检查失败；已提交的能力域插件新增或修改业务文件不影响该检查

### Requirement: R-platform-007 数据库表规范与样例表
每个后端插件必须使用一个以插件名命名的 PostgreSQL schema，表在插件的 infrastructure 层用 Drizzle 定义，迁移放在插件的 migrations/ 中。必须提供带类别前缀的 ULID 生成与校验工具，以及按表设计模板生成主键检查约束的写法。identity.organization 必须作为表设计模板的样例实现：标准列、命名、检查约束、注释齐全，行级安全同时启用 ENABLE 与 FORCE ROW LEVEL SECURITY；服务必须使用不拥有表的数据库角色连接。
#### Scenario: R-platform-007.S1 生成带前缀的标识
- GIVEN 类别前缀 org
- WHEN 调用标识生成工具
- THEN 结果匹配 ^org_[0-9A-HJKMNP-TV-Z]{26}$
#### Scenario: R-platform-007.S2 主键前缀错误被数据库拒绝
- GIVEN 已执行迁移的数据库
- WHEN 向 identity.organization 插入 id 为 wrk_ 开头的行
- THEN 插入因检查约束 ck_organization_id 失败
#### Scenario: R-platform-007.S3 行级安全按组织隔离
- GIVEN 以服务使用的非所有者角色连接，identity.organization 中有两个组织的行
- WHEN 在会话中设置 fasrun.org_id 为其中一个组织后查询
- THEN 只返回该组织的行

### Requirement: R-platform-008 迁移执行
`fasrun migrate` 必须先取得数据库的咨询锁，再逐个后端插件执行其 schema 的迁移；每个 schema 使用自己的迁移记录表；某个插件的迁移失败时立即停止并以非零状态退出，已完成的插件保持已迁移。迁移全部成功后，必须同步各插件以带版本的定义文件声明的基础数据：可以重复执行，只更新 Fasrun 自带的条目，不覆盖组织的定制。
#### Scenario: R-platform-008.S1 第二次执行没有变化
- GIVEN 一个空库
- WHEN 连续执行两次 `fasrun migrate`
- THEN 第一次执行全部迁移；第二次报告没有待执行的迁移，各迁移记录表与表结构不变
#### Scenario: R-platform-008.S2 两个进程同时执行只有一个迁移
- GIVEN 一个空库
- WHEN 两个 `fasrun migrate` 进程同时启动
- THEN 只有一个进程执行了迁移；另一个等待锁释放后报告没有待执行的迁移；每个迁移只记录一次
#### Scenario: R-platform-008.S3 迁移失败即停
- GIVEN 插件 B 的一个迁移包含错误的 SQL，插件按 A、B、C 的顺序执行
- WHEN 执行 `fasrun migrate`
- THEN 命令以非零状态退出；A 已迁移，B 的错误迁移未记录，C 未执行
#### Scenario: R-platform-008.S4 基础数据同步不覆盖定制
- GIVEN 示例的基础数据定义已同步过一次，组织修改了其中一条可定制条目
- WHEN 再次执行 `fasrun migrate`
- THEN Fasrun 自带的条目保持定义文件中的内容，被组织修改的条目保持修改后的值

### Requirement: R-platform-009 迁移检查
迁移检查必须：用 squawk 检查迁移 SQL，拦下会长时间锁表的操作；在空库上执行全部迁移后，结果与 Drizzle 的表定义一致；按数据库设计规范检查新增与修改的表，包括约束与索引的命名前缀（pk_、fk_、uq_、ix_、ck_）、标准列、timestamptz、不使用 varchar(n) 与浮点金额、行级安全与注释。任一项不通过时以非零状态退出，并指明迁移文件、表与违反的规则。
#### Scenario: R-platform-009.S1 不用 CONCURRENTLY 建索引被拦下
- GIVEN 一个迁移在已有表上执行不带 CONCURRENTLY 的 CREATE INDEX
- WHEN 运行迁移检查
- THEN 检查失败，输出中包含该迁移文件与 squawk 的规则名
#### Scenario: R-platform-009.S2 不合规范的新表被拦下
- GIVEN 一个迁移新建的表使用 varchar(100)、缺少 created_at 与注释、未启用行级安全
- WHEN 运行迁移检查
- THEN 检查失败，逐条列出违反的规则与表名
#### Scenario: R-platform-009.S3 迁移与表定义不一致被拦下
- GIVEN Drizzle 表定义中有一列在迁移中不存在
- WHEN 运行迁移检查
- THEN 检查失败，指明表与列
#### Scenario: R-platform-009.S4 合规的迁移通过
- GIVEN 样例表 identity.organization 的迁移
- WHEN 运行迁移检查
- THEN 检查通过

### Requirement: R-platform-010 测试工具
test-utils 必须提供测试宿主：在内存中装配后端插件，默认服务可以替换为模拟实现；集成测试必须能由 Testcontainers 启动 PostgreSQL，并为每个插件使用独立的 schema，测试之间互不影响。
#### Scenario: R-platform-010.S1 测试宿主使用模拟服务
- GIVEN 一个依赖日志服务的插件
- WHEN 在测试宿主中以模拟日志服务启动它，并调用它的接口
- THEN 模拟日志服务记录到该插件写出的日志
#### Scenario: R-platform-010.S2 集成测试使用独立的 schema
- GIVEN 两个插件的集成测试共用一个 Testcontainers 启动的 PostgreSQL
- WHEN 两组测试并行运行
- THEN 各自的表只出现在自己的 schema 中，两组测试都通过

### Requirement: R-platform-011 示例数据集「星河科技」
必须以带类型的定义文件描述「星河科技」数据集：组织、四个团队、成员与 14 个内置角色、机器、工作与执行（含 SF-1051 的三次执行）、预算、安全策略与插件，内容与原型一致。示例数据的标识必须带固定前缀，可以整体清除。`fasrun seed --dataset xinghe` 只写入当前已有表的部分，可以重复执行；当前环境为正式环境时必须拒绝执行且不写入任何数据。
#### Scenario: R-platform-011.S1 重复执行结果不变
- GIVEN 已执行迁移的数据库
- WHEN 连续执行两次 `fasrun seed --dataset xinghe`
- THEN 两次执行后各表的行数与内容相同
#### Scenario: R-platform-011.S2 正式环境拒绝执行
- GIVEN 环境被设置为正式环境
- WHEN 执行 `fasrun seed --dataset xinghe`
- THEN 命令以非零状态退出，数据库中没有新增或修改的行
#### Scenario: R-platform-011.S3 定义文件完整
- GIVEN 数据集的定义文件
- WHEN 运行数据集的校验测试
- THEN 组织 1 个、团队 4 个、内置角色 14 个、SF-1051 的执行 3 次，且所有标识都带示例前缀

### Requirement: R-platform-012 CI 合并门槛
每个 PR 必须在 GitHub Actions 中运行：类型检查；ESLint（含依赖方向）；Prettier 检查；commitlint；单元测试与集成测试，application 层行覆盖率不低于 80%；迁移检查；`fasrun spec validate fasrun/`；Changesets 检查；「先规格后代码」检查；gitleaks；Trivy 依赖与镜像漏洞扫描（严重漏洞阻断）与 SBOM 生成。CI 必须同时在合并队列（merge_group 事件）上运行，main 使用合并队列合并；只在 PR 上运行的检查（如 commitlint、「先规格后代码」）在合并队列中跳过。「先规格后代码」检查要求代码 PR 的标题引用一个任务编号（SF-<n> T<nnn>，变更目录含 tasks.md 的较大工作）或一个变更编号（SF-<n>，变更目录不含 tasks.md 的小改动）：引用任务编号时，main 上该工作的 tasks.md 中必须有该任务；只引用变更编号时，main 上该工作的变更目录必须不含 tasks.md；两种情况下该变更目录（fasrun/changes/SF-<n>-*/，归档目录不算）都必须已在 main 上。只修改 fasrun/、文档或 CI 配置的 PR 不受此限。每日运行一次完整集：在 k3d 中部署并运行冒烟测试。所有工作流的 GITHUB_TOKEN 默认只读，需要写权限的作业单独声明。
#### Scenario: R-platform-012.S1 未引用已有任务的代码 PR 被拦下
- GIVEN 一个修改了 packages/ 的 PR，标题为「SF-1 T999 示例」，main 的 tasks.md 中没有 T999
- WHEN 「先规格后代码」检查运行
- THEN 检查失败，并说明找不到的任务
#### Scenario: R-platform-012.S2 只改规格的 PR 不受限
- GIVEN 一个只修改 fasrun/ 下文件的 PR，标题不含任务编号
- WHEN 「先规格后代码」检查运行
- THEN 检查通过
#### Scenario: R-platform-012.S3 修改了包却没有变更说明被拦下
- GIVEN 一个修改了 packages/ 下某个包的源码、没有附带 changeset 的 PR
- WHEN Changesets 检查运行
- THEN 检查失败
#### Scenario: R-platform-012.S4 工作流令牌默认只读
- GIVEN 仓库中的全部工作流文件
- WHEN 检查其权限声明
- THEN 每个工作流在顶层声明只读权限，写权限只出现在单独声明的作业中
#### Scenario: R-platform-012.S5 引用小改动变更编号的代码 PR 通过
- GIVEN main 上有不含 tasks.md 的变更目录 fasrun/changes/SF-9-example/，以及一个修改了 packages/、标题为「SF-9 示例修复」的 PR
- WHEN 「先规格后代码」检查运行
- THEN 检查通过
#### Scenario: R-platform-012.S6 变更编号无效的代码 PR 被拦下
- GIVEN 两个修改了 packages/ 的 PR：一个标题为「SF-1 示例」，SF-1 的变更目录含 tasks.md；另一个标题为「SF-99 示例」，main 上没有 SF-99 的变更目录
- WHEN 「先规格后代码」检查运行
- THEN 两者都失败：前者要求引用任务编号，后者说明找不到变更目录
#### Scenario: R-platform-012.S7 CI 在合并队列上运行
- GIVEN 仓库的 .github/workflows/ci.yml
- WHEN 读取它的触发条件
- THEN 包含 pull_request、merge_group 与推送到 main

### Requirement: R-platform-013 容器镜像
fasrun-core-svc、fasrun-connect-svc、fasrun-portal-web 与 fasrun migrate 所用的命令行必须各有容器镜像，用多阶段构建，以非 root 用户运行。
#### Scenario: R-platform-013.S1 镜像以非 root 运行
- GIVEN 构建好的各服务镜像
- WHEN 检查镜像配置的运行用户并在容器中执行 id -u
- THEN 用户不是 root，id -u 的结果不为 0

### Requirement: R-platform-014 Helm 部署与 k3d 一键脚本
必须提供 Helm chart，部署 fasrun-core-svc、fasrun-connect-svc、fasrun-portal-web 与 CloudNativePG（运营者与一个单实例集群，本里程碑只建 Fasrun 数据库）；`fasrun migrate` 作为 Helm 的升级前任务运行，全部成功后才更新服务。Keycloak、可观测后端、TokenHub 与备份在 chart 中留有位置。deploy/k3d/ 中必须有一键脚本：在 k3d 集群 fasrun-dev 中构建并导入镜像、安装或升级 chart，可以重复执行；所有端口只绑定 127.0.0.1。
#### Scenario: R-platform-014.S1 一键部署成功
- GIVEN 一个空的 k3d 集群 fasrun-dev
- WHEN 执行一键部署脚本
- THEN 所有 Pod 就绪，迁移任务成功，fasrun-core-svc、fasrun-connect-svc 与 fasrun-portal-web 的 /readyz 返回 200
#### Scenario: R-platform-014.S2 重复执行结果不变
- GIVEN 已经部署成功的 fasrun-dev
- WHEN 再次执行一键部署脚本
- THEN 脚本成功；迁移任务报告没有待执行的迁移；所有 Pod 就绪，镜像与配置与上一次相同
#### Scenario: R-platform-014.S3 迁移失败时服务不更新
- GIVEN 一个包含失败迁移的新版本
- WHEN 执行升级
- THEN 升级失败，各服务仍运行原版本

### Requirement: R-platform-015 fasrun 命令行骨架
FASRUN-DEV-CLI 必须基于 oclif 提供 `fasrun` 命令行，包的 bin 同时提供 fasrun 与别名 fas，至少包含 `spec validate`、`spec archive`、`migrate`、`seed`、`plugin new`、`init`、`check` 命令；每个命令有帮助说明，出错时以非零状态退出。`fasrun init` 必须在目标目录生成 fasrun.yaml、Fasfile 模板与规格目录（specs/ 与 changes/），已存在的文件不覆盖。`fasrun check` 必须依次运行 `fasrun spec validate` 与 Fasfile、fasrun.yaml 的 schema 校验（R-platform-017），任一失败即以非零状态退出。命令行读取的环境变量为 FASRUN_ENDPOINT、FASRUN_API_KEY、FASRUN_CONFIG、FASRUN_LOG_LEVEL，不带组件段。`fasrun init` 还必须在仓库没有 AGENTS.md 时生成一份执行器说明，并总是保证 CLAUDE.md 中有一行 `@AGENTS.md` 引用它：已有该引用时不重复添加；CLAUDE.md 存在但没有该引用时只追加这一行，不改动其他内容；CLAUDE.md 不存在时新建且只含这一行；已有的 AGENTS.md 不改动。命令结束时列出新建与修改的文件，`--json` 的结果中同样列出。`fasrun login` 必须以 OAuth 设备授权登录：显示验证地址与用户码，授权完成后把令牌写入本机配置目录（FASRUN_CONFIG 指定）的凭据文件，文件权限为 0600，令牌不写入日志与输出。所有命令必须支持 `--json`：标准输出只有一个 JSON 对象，成功时含结果，失败时含错误码与说明。退出码固定：0 成功，1 检查未通过，2 用法错误（参数无效或缺少必需输入），3 配置或认证错误（缺少配置、未登录、授权被拒绝或过期），4 无法连接服务，5 其他错误。所有命令都必须能非交互运行：标准输入不是终端时不等待任何输入提示，必需的输入只来自参数与环境变量，缺少时以退出码 2 退出并说明缺什么。
#### Scenario: R-platform-015.S1 列出命令
- GIVEN 已完成构建
- WHEN 执行 `fasrun --help`，再执行 `fas --help`
- THEN 两次输出相同，都包含 spec validate、spec archive、migrate、seed、plugin new、init 与 check
#### Scenario: R-platform-015.S2 init 生成仓库配置且不覆盖已有文件
- GIVEN 一个空目录，以及一个已有 Fasfile 的目录
- WHEN 分别执行 `fasrun init`
- THEN 空目录中生成 fasrun.yaml、Fasfile 与 fasrun/specs/、fasrun/changes/；已有的 Fasfile 内容不变
#### Scenario: R-platform-015.S3 check 依次运行规格自检与配置校验
- GIVEN 单仓根目录
- WHEN 执行 `fasrun check`
- THEN 先运行 `fasrun spec validate fasrun/`，再校验 Fasfile 与 fasrun.yaml，全部通过时以 0 退出；把 Fasfile 的 version 改为 2 后再执行，以非零状态退出并指明 Fasfile
#### Scenario: R-platform-015.S4 init 总是在 CLAUDE.md 中引用 AGENTS.md，且只加这一行
- GIVEN 三个目录：空目录；已有 AGENTS.md、CLAUDE.md 中没有 `@AGENTS.md` 的目录；已有 AGENTS.md、CLAUDE.md 中已有 `@AGENTS.md` 的目录
- WHEN 分别执行 `fasrun init`
- THEN 空目录中生成 AGENTS.md，并新建只含一行 `@AGENTS.md` 的 CLAUDE.md；第二个目录的 AGENTS.md 不变，CLAUDE.md 原有内容逐字保留，只在末尾多出一行 `@AGENTS.md`；第三个目录的 AGENTS.md 与 CLAUDE.md 都不变，不重复添加引用
#### Scenario: R-platform-015.S5 fasrun login 以设备授权登录
- GIVEN 一个提供设备授权端点与令牌端点的授权服务
- WHEN 非交互地执行 `fasrun login`，并在授权服务中完成授权；另一次在授权服务中拒绝
- THEN 第一次输出验证地址与用户码，令牌写入凭据文件（权限 0600），以 0 退出，输出中没有令牌；第二次以退出码 3 退出并说明授权被拒绝
#### Scenario: R-platform-015.S6 --json 与固定退出码
- GIVEN 已完成构建
- WHEN 分别以 `--json` 执行 `fasrun --version`、带无效选项的命令与缺少配置的 `fasrun login`
- THEN 标准输出各为一个 JSON 对象；退出码依次为 0、2、3，失败时 JSON 中含错误码与说明
#### Scenario: R-platform-015.S7 非交互运行
- GIVEN 标准输入不是终端
- WHEN 执行缺少必需输入的命令：未给插件名的 `fasrun plugin new`，以及未配置 FASRUN_ENDPOINT 的 `fasrun login`
- THEN 命令不等待输入，立即以说明缺什么的错误退出，退出码分别为 2 与 3
#### Scenario: R-platform-015.S8 init 结束时列出改动的文件
- GIVEN 一个已有 Fasfile、AGENTS.md 与不含 `@AGENTS.md` 的 CLAUDE.md 的目录
- WHEN 执行 `fasrun init`，再以 `--json` 对同一目录执行一次
- THEN 第一次的输出列出新建的文件（fasrun.yaml、fasrun/specs/、fasrun/changes/）与修改的文件（CLAUDE.md），不列出未改动的 Fasfile 与 AGENTS.md；第二次的 JSON 结果中新建与修改的列表都为空

### Requirement: R-platform-016 许可证与贡献签名
仓库根目录必须放 AGPL-3.0 的 LICENSE。供插件开发使用的包（backend-plugin-api、frontend-plugin-api、contracts-core、ui、test-utils、cli-templates，以及各插件的 -common、-node、-react 包）必须各自放 Apache-2.0 的 LICENSE，并在 package.json 中声明 Apache-2.0；其余包声明 AGPL-3.0-only。声明为 Apache-2.0 的包不能依赖声明为 AGPL-3.0-only 的工作区包。CI 必须检查许可声明的一致性；外部贡献者（不是组织成员或仓库协作者）提交的 PR 中，每个提交都必须带 DCO 签名（Signed-off-by），组织成员与本仓库 GitHub App 的提交不要求。
#### Scenario: R-platform-016.S1 许可声明与包角色一致
- GIVEN 仓库中全部工作区包
- WHEN 运行许可声明一致性检查
- THEN 根目录有 AGPL-3.0 的 LICENSE；插件开发用包都有 Apache-2.0 的 LICENSE 且 license 字段为 Apache-2.0；其余包的 license 字段为 AGPL-3.0-only；检查通过
#### Scenario: R-platform-016.S2 许可声明错误被拦下
- GIVEN 一个 -common 包的 license 字段为 AGPL-3.0-only，或缺少 LICENSE 文件
- WHEN 运行许可声明一致性检查
- THEN 检查失败，指明包名与问题
#### Scenario: R-platform-016.S3 Apache-2.0 的包依赖 AGPL 包被拦下
- GIVEN 一个声明为 Apache-2.0 的包依赖了 backend-defaults
- WHEN 运行许可声明一致性检查
- THEN 检查失败，指明两个包名
#### Scenario: R-platform-016.S4 外部贡献者缺少 DCO 签名被拦下
- GIVEN 一个外部贡献者的 PR，其中一个提交没有 Signed-off-by
- WHEN DCO 检查运行
- THEN 检查失败，并列出缺少签名的提交
#### Scenario: R-platform-016.S5 组织成员与 GitHub App 的提交不要求签名
- GIVEN 由本仓库 GitHub App 提交、或由组织成员提交的 PR，提交没有 Signed-off-by
- WHEN DCO 检查运行
- THEN 检查通过

### Requirement: R-platform-019 设计系统、前端插件框架与门户壳层
`@fasrun/ui` 必须提供基于 `--fasrun-*` CSS 变量的浅色/深色两套设计令牌、等宽数字（`tabular-nums` 及中文字体回退）、Lucide 图标与「需人处理」专用图标、15 种工作状态徽标与 6 种执行状态徽标、基础与业务通用组件及完整组件样张页；`@fasrun/frontend-plugin-api` 与 `@fasrun/frontend-app` 必须提供前端插件注册与壳层装配能力，支持插件新增页面、导航项、工作台卡片与详情页标签，严禁替换或修改自带页面与组件，导航项与页面可见性必须由服务端有效权限判定驱动，且内容安全策略（CSP）必须仅放行清单声明的外部来源。
#### Scenario: R-platform-019.S1 设计令牌、双层状态组件样张与浅色深色无障碍校验通过
- GIVEN `@fasrun/ui` 已导出全部 `--fasrun-*` 设计令牌与组件样张页
- WHEN 在浅色与深色两套主题下渲染全部 15 种工作状态徽标、6 种执行状态徽标及交互组件并执行无障碍检查
- THEN 失败、已取消、等待输入与需人处理四种状态具备互不相同的图标、语义色与主操作提示，等宽数字配置 `tabular-nums`，且无障碍检查无严重问题
#### Scenario: R-platform-019.S2 前端插件只能新增扩展点、按服务端权限可见并受 CSP 约束
- GIVEN `FASRUN-PORTAL-WEB` 加载一个合法第三方前端插件与一个试图覆盖自带组件或访问未声明外源的插件
- WHEN 框架执行插件装配、按不同角色的有效权限渲染导航并生成 CSP 响应头
- THEN 合法插件新增的页面、导航项、工作台卡片与详情页标签生效且按角色权限显隐；试图替换自带组件的注册被框架拒绝；未在清单声明的外部来源被 CSP 策略拦截

### Requirement: R-platform-020 自托管安装向导与成员机器接入向导
仓库必须提供面向编码 agent 执行的 `SETUP.md`（自托管部署 Fasrun）与 `JOIN.md`（接入一台成员执行机器）向导说明，并在 `apps/fasrun-dev-cli` 中提供对应的 `fasrun setup` 与 `fasrun node join` 命令；向导与命令必须遵循每次只提一个简短问题、汇总展示完整执行计划并经操作者确认后才执行、每一步支持幂等重跑与失败断点续做、完成后自动执行健康检查与端到端自检的规范，且产品遥测默认关闭。
#### Scenario: R-platform-020.S1 安装向导与命令行按确认计划幂等执行并完成自检
- GIVEN 操作者运行 `fasrun setup` 或依据 `SETUP.md` 引导部署
- WHEN 依次收集域名、身份系统地址、存储位置与产品遥测级别（默认关闭）后展示完整执行计划，并在确认前模拟中断与确认后重复执行某步骤
- THEN 确认前不会产生实际变更；确认后各步骤幂等执行、失败步骤可从断点继续；完成后输出服务健康检查与端到端冒烟自检结果
#### Scenario: R-platform-020.S2 机器接入向导与 `fasrun node join` 完成节点配置与连通性自检
- GIVEN 机器主人持有一次性接入令牌并运行 `fasrun node join`（或依据 `JOIN.md` 执行）
- WHEN 输入控制平面地址、机器归属与模型调用方式偏好并确认计划
- THEN 生成非敏感的节点配置与 mTLS 接入准备步骤，绝不将个人订阅凭据写入配置文件或上传控制平面，并完成节点版本兼容与连接自检

### Requirement: R-platform-021 TokenHub 模型网关（OpenRouter）部署装配与团队 API 全链路运行
平台必须在 `deploy/` 中提供 TokenHub（Apache-2.0，仅内网访问）接入 OpenRouter 作为首个模型供应商的容器编排与配置清单（开发/团队试点阶段在 `office-01` 以 Docker Compose + SQLite 运行，并预留 Helm 装配配置供后续迁移），同时在 `FASRUN-CONNECT-SVC` 与 `FASRUN-CORE-SVC` 跑通团队 API 全链路：执行或助手调用开始时按授权记录、执行环境模板与安全策略签发限定模型与过期时间的短时项目密钥，执行器/助手经内网 TokenHub 发起 OpenAI 兼容或 Anthropic Messages 调用，执行结束立即吊销项目密钥并回写精确 token 与美元成本到模型调用记录与分层预算（个人订阅不计金额）；自动化测试必须使用本地 `ModelGatewayHttpStub` 验证全链路而绝不触及真实付费接口，且仓库严禁提交任何真实 API Key。
#### Scenario: R-platform-021.S1 TokenHub + OpenRouter 部署清单校验通过且团队 API 密钥生命周期与预算记账闭环
- GIVEN 已部署 TokenHub 编排配置（OpenRouter 供应商模板）且启动本地 `ModelGatewayHttpStub` 与四宿主环境
- WHEN 发起一次使用团队 API 的工作执行与一次助手问答调用
- THEN 部署清单通过语法与配置校验且无明文密钥入库；执行前成功签发短时限定模型密钥，执行后自动吊销密钥并将 token 与成本精确记入模型调用记录与团队预算，吊销后密钥无法再次调用

### Requirement: R-platform-022 数据备份服务端加密（SSE-S3）与标准化备份恢复演练
平台必须在 `deploy/` 中提供面向 CloudNativePG Barman Cloud 插件（每日全量 + ≤ 5 分钟持续 WAL 归档，TLS 传输并显式开启 S3 服务端加密 `SSE-S3`）、SeaweedFS（Apache-2.0 S3 兼容备份存储，启用服务端加密）与 `restic` 对象存储增量备份的完整开源部署清单与运维恢复手册，并提供可重复执行的自动化备份恢复演练与服务端加密核验脚本：严格按 2.3 固定六步顺序验证（1. 恢复离线主密钥与证书 → 2. 恢复 PostgreSQL 至目标时刻 → 3. 恢复对象存储 → 4. 校验全部组织与平台审计哈希链完整 → 5. 启动服务由 DBOS 恢复进行中工作 → 6. 与外部系统对账补齐恢复窗口后事件且带幂等键不产生重复外部动作），同时核验备份对象的服务端加密元数据与 C18 备份状态告警指标联动。
#### Scenario: R-platform-022.S1 备份清单显式启用 SSE-S3 服务端加密且六步恢复演练全部通过
- GIVEN 部署配置已启用 Barman Cloud SSE-S3 加密选项与 SeaweedFS/restic 备份参数，且存在运行中工作、加密凭据与审计哈希链的测试环境
- WHEN 执行备份服务端加密核验与六步恢复演练脚本（含恢复后外部事件对账补漏）
- THEN Helm/Compose 备份配置校验通过且核验确认服务端加密已开启；恢复后离线主密钥可解密既有凭据，组织与平台审计哈希链校验全部通过，进行中工作恢复至正确状态，恢复后对账补齐遗漏事件且外部系统零重复写回

### Requirement: R-platform-023 第三方插件运行时、三类运行方式隔离与分发治理
平台必须提供完整的第三方插件运行时与治理体系（2.5、3.5），支持进程内（仅自有插件及平台管理员设为受信任发布者且经安全审查的插件）、WebAssembly 沙箱（默认第三方方式，由 Extism Node 宿主以 `runInWorker` 模式在每个插件专属的独立插件运行器容器中运行，由容器实施内存上限，超限仅终止并重启该插件运行器而不影响宿主与其他插件，不以 `maxPages` 作为内存限制手段）与独立容器进程（k3s 独立 Pod 经 gRPC 使用平台服务，不挂载数据库与密钥，网络策略仅允许连接宿主与出站代理）三种运行方式；三种运行方式向插件暴露同一套 11 项平台服务契约（配置、密钥仅引用名称由网关出站填入、脱敏日志、遥测、插件自有 schema 数据库且强制组织 RLS、插件隔离文件存储、数据引用、鉴权、只追加审计、事件发布订阅、受域名白名单与安全策略约束的出站代理），并在 `test-utils` 中提供完整测试宿主与 11 项模拟服务；实现统一能力注册/注销/调用模型、`install/uninstall`、`enable/disable`、`start/stop`、`upgrade` 生命周期钩子（含超时、失败停在原状态写审计、向后兼容迁移与任一步或健康检查失败自动回滚到原版本），以及面向 npm/OCI/签名离线包的安装申请、兼容检查、权限比对、新增权限须由非申请人的安全管理员审查（`plugin.security_review`）再由组织管理员批准（`plugin.approve`）、配置按组织→团队→项目逐级继承与自定义权限点授予流程；插件卸载不删除插件已产生的数据直至管理员显式清理。
#### Scenario: R-platform-023.S1 三种运行方式隔离、11 项平台服务与沙箱独立容器内存超限隔离成立
- GIVEN 已部署测试宿主、独立插件运行器容器模型与三类示例插件（进程内、WASM 沙箱、独立容器）
- WHEN 对三类插件执行同一组能力调用与 11 项平台服务正反用例，并触发沙箱插件访问未声明域名、尝试读取明文密钥、跨组织访问数据库与内存超限故障
- THEN 三种运行方式在合法调用下结果一致；沙箱与容器插件无法读取明文密钥（出站由网关填入），未声明域名与跨组织查询被阻断并记入审计；沙箱运行器内存超限时仅重启该插件运行器，宿主与其他插件运行不受影响
#### Scenario: R-platform-023.S2 插件审批职责分离、生命周期往返与升级失败自动回滚生效
- GIVEN 一份声明新增出站域名与权限点的第三方插件包及一份向后兼容升级包（分别注入各钩子失败、超时与启动后健康检查失败）
- WHEN 团队负责人提交安装申请、同一人尝试自审或未通过安全审查即尝试批准、独立安全管理员审查通过后组织管理员批准并执行完整生命周期往返与升级故障演练
- THEN 申请人自审与未经安全审查直接批准均被拒绝（403）；独立审查批准后生命周期 `install → enable → start → stop → disable → uninstall` 往返不留平台侧残留且保留插件业务数据；升级任一步或健康检查失败时自动回滚至原版本，旧版本在新向后兼容 schema 上继续正常运行，配置与权限仅作新增合并且全程写入审计

### Requirement: R-platform-024 第三方插件开发包、全流程脚手架工具链与契约兼容性保障
平台必须提供面向企业与第三方开发者的完整插件开发包与工具链（2.9、2.7、3.5）：发布 `@fasrun/plugin-sdk-wasm`（基于 Extism 宿主函数封装）、`@fasrun/plugin-sdk-container`（gRPC 契约与 TypeScript SDK）及 `npx @fasrun/create-plugin` 独立插件工程脚手架（支持选择插件角色与三种运行方式，生成目录、清单、示例代码、GitHub Actions / GitLab CI 模板以及供编码 agent 引导开发的 `DEVELOP.md` 与 `AGENTS.md`）；在 `FASRUN-DEV-CLI` 中提供 `fasrun plugin add <扩展点>`、`fasrun plugin dev`（含 `--attach <验证环境>` 远程调试，严禁接入正式环境且接入与断开写入审计）、`fasrun plugin test`（含契约测试报告供安装审查使用）、`fasrun plugin build`（按运行方式产出 npm/wasm/镜像制品与内容哈希，支持 `--offline` 生成签名离线包）与 `fasrun plugin publish`（由开发者本人持私钥签名发布）；建立接口、MCP 工具、事件、扩展点、步骤目录、宿主函数、gRPC 接口与清单格式的契约快照兼容校验（不兼容修改而主版本未变时拒绝合并）与单主版本过渡期适配机制（使用上一主版本契约的插件在新宿主正常运行并在管理控制台提示过渡期结束版本），并提供覆盖三种运行方式的三个官方示例插件（沙箱工单系统适配、容器自定义检查、前端工作台卡片）。
#### Scenario: R-platform-024.S1 脚手架生成回归、插件开发命令链与离线签名打包通过验证
- GIVEN 开发者在临时工作区运行 `create-plugin` 并依次执行 `fasrun plugin add`、`fasrun plugin test`、`fasrun plugin build --offline` 及 `fasrun plugin dev --attach`
- WHEN 对比生成文件清单与独立受版本控制的预期夹具，运行三个示例插件的契约测试，并分别尝试 `--attach` 接入验证环境与正式环境
- THEN 脚手架生成结果与预期夹具完全一致且包含 `DEVELOP.md` 与 CI 模板；三类示例插件契约测试全部通过；`--offline` 产出含制品、清单、依赖与内容哈希的离线包；`--attach` 允许验证环境并写入审计、拒绝正式环境
#### Scenario: R-platform-024.S2 契约快照拦截未升主版本破坏性变更且上一主版本插件过渡期可用
- GIVEN 仓库已记录接口、MCP、事件、扩展点、步骤目录、宿主函数、gRPC 与清单格式的契约快照，且存在一份声明上一主版本契约的示例插件
- WHEN 在主版本不变的情况下引入破坏性契约变更触发兼容校验，以及在新宿主上加载并调用上一主版本契约插件
- THEN 契约兼容校验明确识别破坏性变更并拒绝通过；声明上一主版本契约的插件经宿主过渡期适配器正常执行所有扩展点方法，且管理控制台接口返回明确的过渡期结束版本提示
