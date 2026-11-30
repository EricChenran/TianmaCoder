---
description: "TianmaCoder 桌面端部门模式的作业规则：每个模式一条字面系统提示词节，外加商务部文档工具箱与随包技能，从运行时归档中发布。"
kind: "package-reference"
---

# @tianma/dsh-department-prompts

[English](README.md) | 中文

## 概述

`dsh-department-prompts` 把一条 preset 行变成一种部门模式。`apply` 把所选部门的规则注册为一条字面系统提示词节——`tianma:department`，排在 Tianma 行为规范之后、计划策略之前；为每种部门模式发布随包的公文技能与模板源码抓取技能、为技术部额外发布随包的演示视频技能与 UI 界面确认单技能、为商务部与招投标专员发布随包的实施方案技能，并把随包的文档生成脚本与工单处置脚本以 `DSH_DEPARTMENT_<部门>_TOOLS` 暴露给模型。规则不经过技能系统加载、不会解析成模型可读的文件，而是以编译进插件的文本形式到达模型；技能是另一项贡献，只有部门模式携带它们，其中技术部专属的技能只到技术部。

## 目录

- [使用本包](#use-this-package)
- [理解实现](#understand-the-implementation)
- [延伸阅读](#further-exploration)
- [模型体验](#model-experience)
- [已知限制与后续工作](#known-limitations-and-deferred-work)
- [开发注记](#dev-note)

-----

<a id="use-this-package"></a>
## 使用本包

随发行版交付的 `tech`（技术部）、`business`（商务部）、`bid`（招投标专员）与 `tester`（测试员）四个预设各挂载一行：

```yaml
- id: tianma-department
  name: '@tianma/dsh-department-prompts'
  config:
    department: business
```

| 字段 | 默认值 | 含义 |
|---|---|---|
| `department` | 必填 | 本行贡献的规则集：`tech`、`business`、`bid` 或 `tester` |
| `assetRoot` | 包内 `assets/<部门>/` | 脚本来源目录，供自行携带副本的部署使用 |
| `toolsDir` | `<harness home>/department/business-tools` | 脚本发布到的目录 |
| `skillAssetRoot` | 包内 `skills/official-doc/` | 技能来源目录，供自行携带副本的部署使用 |
| `skillDir` | `<harness home>/department/skills/official-doc` | 技能发布到的目录 |

四种模式都会注册并发布公文技能与模板源码抓取技能，技术部还会注册并发布演示视频技能（小程序与 Web 同一条目）与 UI 界面确认单技能，商务部与招投标专员会注册并发布实施方案技能；`business` 在组合挂载了 `ctx.shellEnv` 时还会发布工具箱。缺少技能注册表的组合只得到规则、没有技能；缺少 `ctx.shellEnv` 的组合只得到规则、没有工具箱。

<a id="understand-the-implementation"></a>
## 理解实现

<details>
<summary>实现内部——点击展开</summary>

`apply` 注入 `systemPrompt` 并注册一条 `interpolate: false` 的节，因此规则里引用的 JSON 示例中的花括号会保持字面量，不会被当作提示词变量。节序 `150` 位于 `tianma:behavioral-guidelines`（100）之后、`PLAN_POLICY`（500）之前。

两个部门各有一个工具箱目录：商务部是 `<harness home>/department/business-tools`，技术部是 `<harness home>/department/tech-tools`。工具箱通过拷贝随包脚本发布，拷贝前先做字节比对，因此重复挂载不会重写任何文件；注册本身走 `ctx.effect`，变量随插件 fiber 一同回退。目录只以 `DSH_DEPARTMENT_<部门>_TOOLS` 变量形式到达模型——规则文本、日志与 shell 命令中都不出现该路径。每个随包预设都在同一宿主里被立即挂载，而 `ctx.shellEnv` 是唯一的宿主平面注册表，重复的贡献者名或变量键会被拒绝；按部门区分变量名与贡献者名，才能让四个模式同时可挂载。

公文技能以同样方式发布到 `<harness home>/department/skills/official-doc`，其提供方注册进调用方的上下文，因此这条目录项只存在于挂载本行的模式里。加载后的正文把该目录报告为资源基准，技能自身的相对路径都相对它解析。模板源码抓取技能通过自己的提供方发布到 `<harness home>/department/skills/bootstrapmb-template-fetch`，每个部门行都会注册它。演示视频技能同样发布到 `<harness home>/department/skills/demo-video`，但它只由技术部那一行注册，因此即便各预设共用本行，其他模式也拿不到它。UI 界面确认单技能通过自己的提供方发布到 `<harness home>/department/skills/ui-confirmation-doc`，只有技术部那一行注册它。实施方案技能通过自己的提供方发布到 `<harness home>/department/skills/proposal-doc`，只有商务部与招投标专员这两行注册它。

### 源码索引

| 文件 | 职责 |
|---|---|
| [`src/index.ts`](src/index.ts) | 插件入口：配置 schema、节注册、技能与工具箱接线 |
| [`src/prompts/tech.ts`](src/prompts/tech.ts) | 技术部规则，编译内置 |
| [`src/prompts/business.ts`](src/prompts/business.ts) | 商务部规则，编译内置 |
| [`src/prompts/bid.ts`](src/prompts/bid.ts) | 招投标专员规则，编译内置 |
| [`src/prompts/tester.ts`](src/prompts/tester.ts) | 测试员规则，编译内置 |
| [`src/toolbox.ts`](src/toolbox.ts) | 脚本发布与 `DSH_DEPARTMENT_<部门>_TOOLS` 贡献者 |
| [`src/skill.ts`](src/skill.ts) | 技能发布与随包 `official-doc`、`bootstrapmb-template-fetch`、`demo-video`、`ui-confirmation-doc`、`proposal-doc` 提供方 |
| [`assets/business/`](assets/business) | 随包交付的文档脚本：`gen_doc.py`、`gen_quote.py`、`gen_workorder.py`、`add_watermark.py`、`to_pdf.py`、`open_folder.py` |
| [`assets/tech/`](assets/tech) | 随包交付的工单处置脚本：`read_workorder.py`（读工单成 JSON）、`build_disposition.py`（出逐项对上的客户确认表——处理结果与验证情况用客户语言，改动位置另起「内部记录」页——并把改前/改后截图合成对比图） |
| [`skills/official-doc/`](skills/official-doc) | 随包交付的公文技能：`SKILL.md`、`scripts/gen_doc.py`、`assets/logo_light.png` |
| [`skills/bootstrapmb-template-fetch/`](skills/bootstrapmb-template-fetch) | 随包交付的模板源码抓取技能（两部门共有）：`SKILL.md`、`scripts/download-bootstrapmb.ps1`、`references/*` |
| [`skills/demo-video/`](skills/demo-video) | 随包交付的演示视频技能（仅技术部）：`SKILL.md` 按录制对象分流，Web 半边 `web/scripts/webdemo.mjs` 与 `web/scripts/core/*.mjs`、`web/references/*`，小程序半边 `miniprogram/scripts/*`、`miniprogram/references/*` |
| [`skills/ui-confirmation-doc/`](skills/ui-confirmation-doc) | 随包交付的 UI 界面确认单技能（仅技术部）：`SKILL.md`、`scripts/web-capture.mjs`、`scripts/mp-capture.cjs`、`scripts/build_docx.py`、`scripts/cdp.mjs`、`references/*` |
| [`skills/proposal-doc/`](skills/proposal-doc) | 随包交付的实施方案技能（商务部与招投标专员）：`SKILL.md`、`scripts/docbuild.py` 与绘图、实施方案模板、`references/*`、`assets/*` |
| [`tests/department-prompts.spec.ts`](tests/department-prompts.spec.ts) | 节注册、字面渲染、工具箱与技能发布、目录作用域、用词守卫 |
| [`tests/template-fetch-skill.spec.ts`](tests/template-fetch-skill.spec.ts) | 模板源码抓取技能的字节级发布、提供方元数据、描述上限与两部门作用域 |
| [`tests/demo-video-skill.spec.ts`](tests/demo-video-skill.spec.ts) | 演示视频技能的字节级发布、提供方元数据与仅技术部作用域 |
| [`tests/ui-confirmation-doc-skill.spec.ts`](tests/ui-confirmation-doc-skill.spec.ts) | UI 界面确认单技能的字节级发布、提供方元数据、描述上限与仅技术部作用域 |
| [`tests/proposal-doc-skill.spec.ts`](tests/proposal-doc-skill.spec.ts) | 实施方案技能的字节级发布、提供方元数据、描述上限与两种模式的作用域 |
| — | 不发布运行时不变式伴生入口；本插件只拥有一条静态节与两个派生目录，均由测试断言，也没有可供伴生入口独立观察的关系。 |

</details>

<a id="further-exploration"></a>
## 延伸阅读

- [system-prompt 装配](../../core/system-prompt/README.zh.md)——本节点注册进的能力边界
- [shell-env](../../shell/shell-env/README.zh.md)——工具箱变量加入的受管 `DSH_*` 环境
- [技能注册表](../../skill/skill/README.zh.md)——随包提供方注册进的能力边界
- [agent-preset](../../preset/agent-preset/README.zh.md)——按模式携带本行的声明
- [web-app 组合包预设](../../bundle/web-app/README.zh.md)——随发行版交付的两个部门预设所在处

-----

<a id="model-experience"></a>
## 模型体验

### 部门规则

#### 模型看到什么

一条字面系统提示词节 `tianma:department`，承载所选部门的完整规则：技术部覆盖后端、前端、运维三类纪律与交付自检。交付前只做少量且与改动直接相关的基础检查，提问验收方式前不启动应用，也不默认执行完整端到端测试或截图验收；基础检查后询问用户由 Agent 执行端到端验证，还是由用户自行验收。用户选择 Agent 验证后用 Agent 浏览器驱动真实页面完成端到端测试与视觉验证，再按真实入口检查相关路径（环境未提供该能力时先说明、改用其他真实入口手段）；小程序端若是跨端框架（uni-app / Taro）工程，先编译 H5 构建再在 Agent 浏览器上验证，不调用微信开发者工具，平台专有能力、包体积与提审合规仍交用户真机复核；自行验收时启动项目并提供入口和必要操作前提。前端截图与响应式实测仅在 Agent 验收确有需要时进行。用户选择 Agent 验收后，再按真实入口检查相关路径，并在并行前确认工作区、构建产物、服务端口、浏览器用户数据目录和调试端口隔离；无法隔离的共享资源操作串行执行。用户选择自行验收时，启动项目并提供可访问入口与必要操作前提，由用户亲自验证。相互独立且不共享工作区与外部资源的任务仍可并行；具体失败归因须由日志和复现证据确认，不以单张截图断定根因。技术部接工单时按「读工单 → 逐项并行只读调研 → 汇报现状/目标/改动面并等用户确认 → 派子 Agent 实施 → 逐项验收 → 处置表」闭环，产出一张与工单逐项对上的处置表，每项带改前/改后对比截图或注明缺图原因。商务部覆盖需求文档、报价单、案例检索、改动任务工单与共通的商务红线，其中需求文档必须以结构化正文承载完整的业务工作流并与脚本生成的流程图并存，同时写出同内容的 Markdown 副本供转交技术部；改动任务工单固定六列——时间、任务明细、当前现象、期望改动后、证明截图、状态——截图只从磁盘文件嵌入，路径不存在时脚本直接判失败，且不代客户宣布已完成。招投标专员覆盖读招标文件、提炼技术需求，固定使用实施方案技能出稿。测试员覆盖以脚本证据为准的验收：记录现有测试基线，补后端单元与接口测试，真实启动前后端做联调，用真实浏览器跑端到端并判读截图；互不共享端口、数据库与浏览器目录的测试单元默认拆给并行子 Agent 同时跑，共享资源的仍串行；另按缺陷、Bug、漏洞、后门四类审计代码，只有触发路径或 PoC 能复现的才写「已证实」，并按文件与行号列出 mock 占位、前后端未接入与预留实现。报告结论前置，第一屏直接给有无阻塞性 Bug、有无严重漏洞、能否交付；只对功能实现与缺陷负责，不写优化建议，也不评性能与架构。调研报告只保留命令或页面操作能复现的结论，修改方案只列缺陷修复并逐条点名文件、位置与验收命令。文本与 `departmentPrompt(department)` 逐字节一致，且该节不替换任何内容——它与 persona、工作区指令、行为规范并列组合。

#### Token 影响

按 4 字符/token 的启发式估计，技术部约 7,800 token、商务部约 4,200 token、招投标专员约 300 token、测试员约 880 token，作为系统提示词的一部分每请求一次、跨轮不变。用户未选择的模式不产生任何开销。

#### KV 缓存影响

静态文本位于稳定的系统提示词前缀内：它构成可复用前缀，且不会使既有条目失效。在部门模式之间切换，改变前缀的方式与在任意两个预设之间切换相同。

### 随包公文技能

#### 模型看到什么

处于任一部门模式的会话多出一条目录项 `official-doc`，描述为生成宜春天码信息集团公文（DOCX 与 PDF 双格式）。加载后返回工作流——固化的 GB/T 9704 版式、`content.json` schema、各文种起草要点——以及生成脚本与集团 LOGO 被发布到的资源基准。模型执行 `python <基准>/scripts/gen_doc.py`，并用 `present` 交付两个文件。其他模式没有这条目录项。

#### Token 影响

这两种模式下每请求一条目录行（描述上限 500 字符），加上真正加载它的步骤所产生的正文开销（数千字符）。其他模式零开销。

#### KV 缓存影响

目录行位于部门会话的稳定前缀内；加载正文只是追加一条工具结果。

### 随包演示视频技能（仅技术部，小程序与 Web）

#### 模型看到什么

处于技术部模式的会话多出一条目录项 `demo-video`，描述为按录制对象分流：微信小程序走开发者工具自带的 `wechatide` CLI（缺则 `miniprogram-automator`），ffmpeg 抓屏、Python 合成；Web 应用走无头 Chromium + CDP，逐帧抓屏、ffmpeg 出片，字幕必出、旁白可选。加载后返回分流表与两套引擎的输入、验收门禁、踩坑清单，以及脚本被发布到的资源基准；模型对 Web 执行 `node <基准>/web/scripts/webdemo.mjs doctor|probe|record|build`，对小程序依次执行 `<基准>/miniprogram/scripts` 下的 `doctor.mjs`、`record.cjs`、`compose.py`。商务部模式与其他模式没有这条目录项。

#### Token 影响

技术部模式下每请求一条目录行（描述 398 字符，上限 500），加上真正加载它的步骤所产生的正文开销（约 13.9 KB）。商务部模式与其他模式零开销。

#### KV 缓存影响

目录行位于技术部会话的稳定前缀内；加载正文只是追加一条工具结果。

### 随包模板源码抓取技能

#### 模型看到什么

处于任一部门模式的会话再多出一条目录项 `bootstrapmb-template-fetch`，描述为按项目 ID 从 bootstrapmb.com 抓回完整前端源码树——解析隐藏的真实源码地址、补齐站点文件树漏掉的依赖、剥离演示版注入的防调试与水印脚本并按原编码写回。加载后返回作业流程：三个未鉴权接口、八个流水线步骤、五个必读的坑，以及 `scripts/download-bootstrapmb.ps1` 被发布到的资源基准。其他模式没有这条目录项。

#### Token 影响

这两种模式下每请求一条目录行（描述 382 字符，未触及 500 字符上限），加上真正加载它的步骤所产生的正文开销（约 9 KB）与读者按需拉取的参考页。其他模式零开销。

#### KV 缓存影响

目录行位于部门会话的稳定前缀内；加载正文只是追加一条工具结果。

### 随包实施方案技能（商务部与招投标专员）

#### 模型看到什么

处于商务部或招投标专员模式的会话再多出一条目录项 `proposal-doc`，描述为按固化的 GB/T 9704 版式编制中文《实施方案》（DOCX 与 PDF 双格式）。本技能只出一种文档，七章骨架固定；加载后返回需求三问、缺料降级口径、七章骨架与 `NUMBERS` 数字台账规则，以及 `scripts/docbuild.py`、绘图组件与实施方案模板被发布到的资源基准。模型写一份 `content.py`，执行 `python <基准>/scripts/docbuild.py`；正文数字未在台账登记时脚本直接报错退出。技术部模式与其他模式都没有这条目录项。

#### Token 影响

商务部模式每次请求多一条目录行（描述未超过 500 字符上限），加载正文时再加上约 9 KB，以及读者另外打开的参考页。其他模式不付费。

#### KV 缓存影响

目录行位于商务部会话的稳定前缀内；加载正文追加一条工具结果。

### 随包 UI 界面确认单技能（仅技术部）

#### 模型看到什么

处于技术部模式的会话再多出一条目录项 `ui-confirmation-doc`，描述为把 Web 管理后台与微信小程序的逐屏截图套进甲方模板，编成可签字的《UI 界面确认单》（DOCX 与 PDF 双格式）。加载后返回完整作业流程——三条铁律（不改模板、只拍一级页面加每端 5 张以内核心二级页、交付 DOCX 与 PDF）、从路由与 `app.json` 摸出的页面清单、Web 与小程序两份截图计划及其动作词表、文档清单、克隆模板段落的生成脚本、交付前自检——以及脚本被发布到的资源基准。模型执行 `node <基准>/scripts/web-capture.mjs`、`node <基准>/scripts/mp-capture.cjs`、`python <基准>/scripts/build_docx.py`，先渲染目检，再用 `present` 交付两个文件。商务部模式与其他模式都没有这条目录项。

#### Token 影响

技术部模式下每请求一条目录行（描述 196 字符，未触及 500 字符上限），加上真正加载它的步骤所产生的正文开销（约 9 KB）与读者按需拉取的参考页。其他模式零开销。

#### KV 缓存影响

目录行位于技术部会话的稳定前缀内；加载正文只是追加一条工具结果。

## 已知限制与后续工作

<a id="known-limitations-and-deferred-work"></a>

以下边界说明本行在哪些场景不合适。它们是当前包的约束，不是任务清单。

- **规则编译内置，不是配置**——调整某个部门意味着改包。这是有意为之：配置字符串会把规则重新变成可读文件，而技能会把它们放到磁盘上供任何会话引用。
- **仅中文**——两套规则都没有本地化版本。
- **工具箱面向 Windows**——`to_pdf.py` 通过 COM 驱动 Word，`open_folder.py` 调起桌面外壳；本机无 Word 时规则要求模型改用 harness 的 Office 转换。
- **脚本原样发布**——随包副本保留其自身的注释与依赖（`python-docx`、`matplotlib`）；本包不维护它们。
- **改动任务工单与处置表都需要带 `openpyxl` 与 `Pillow` 的解释器**——两个生成脚本缺任一依赖就报错退出并打印安装命令；工单与处置表只出 xlsx，工具箱的 `to_pdf.py` 只转 Word 文档，客户要 PDF 时规则要求模型如实说明，不承诺转档。
- **公文技能需要带 `reportlab` 的解释器**——随包运行时载荷带 `python-docx` 与 `Pillow`，但不带 `reportlab`，因此机器上的 `python` 缺它时只能得到 DOCX、没有 PDF。技能正文要求模型交付 DOCX 并说明原因，而不是静默丢掉 PDF。
- **模板源码抓取技能抓的是第三方站点**——它驱动 bootstrapmb.com 的未鉴权接口并改写下载到的文件；随包脚本把 `-OutRoot` 默认为当前工作目录，且不带任何站点凭证。其行为依赖该站点的页面结构，本包不维护它。
- **技术部与测试员规则点名的 Agent 浏览器能力不随该模式交付**——`browser_*` 工具族来自可选的浏览器自动化插件包，与部门无关；未启用时规则要求模型先说明，再改用其他真实入口手段验证，不谎称做过浏览器验证。
- **每个 harness home 的工具箱目录与技能目录按名字共用**——商务部会话共用 `department/business-tools`、技术部会话共用 `department/tech-tools`，所有部门共用 `department/skills/official-doc` 与 `department/skills/bootstrapmb-template-fetch`，商务部会话另加 `department/skills/proposal-doc`，技术部会话另加 `department/skills/demo-video` 与 `department/skills/ui-confirmation-doc`。
- **UI 界面确认单技能的小程序半边需要已登录的微信开发者工具**——截图脚本要驱动 IDE 的自动化端口，该端口须先在 IDE 的安全设置里打开，且脚本从发布目录导入 `miniprogram-automator`、不随包携带。这两项不具备时，Web 半边照常可用，小程序半边拍不了。
- **演示视频技能的小程序半边需要已登录的微信开发者工具与真实 AppID**——该引擎通过开发者工具自带的 `wechatide` CLI 驱动 IDE（CLI 缺失时退回 `miniprogram-automator`），用 ffmpeg 抓桌面、用 Pillow 合成；`touristappid` 这类占位 appid 会被 CLI 拒绝。缺这些时 Web 半边照常可用，小程序半边录不出来。

<a id="dev-note"></a>
### 开发备注

<details>
<summary>为什么规则是提示词节而不是技能</summary>

技能是被发现、被列出、按需读取的：它的文本放在会话可以打开、引用、复制的 `SKILL.md` 里。部门模式需要的恰恰相反——规则要成为该模式本身的一部分：该模式总是带着它，其他模式完全没有它，并且它不能被当作一份文档来寻址。每个部门一条 `@deepseek-ai/dsh-agent-preset` 行正好提供这一点；工具箱则通过把脚本发布到变量背后的私有目录，让脚本不进入提示词路径。

</details>

<details>
<summary>为什么随包技能是发布出来而不是直接指向</summary>

本行是各部门预设唯一共用的东西，因此在这里注册提供方就能限定技能的作用域，无需改动任何一个预设声明。演示视频技能只在技术部那一行注册，所以共用这一行不会把它带给其他模式。技能也不能直接放进被扫描的根目录：随包副本位于应用运行时归档内，只有 Host 进程能读，而模型的解释器是独立进程、打不开归档路径。把整棵树发布到 harness home 下，模型才拿到一个真实目录，而随正文一起报告的资源基准就是它找到生成脚本的依据。

</details>
