/**
 * Department prompts: the selected department's rules must register as one
 * literal system-prompt section, the packaged toolbox must publish its scripts
 * without exposing their location to the model, the bundled 公文 and
 * 模板源码抓取 skills must publish where the model's interpreter can read them
 * and reach only the modes that mount this row, and neither rule set may carry
 * the source documents' own mechanism vocabulary.
 */

import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@deepseek-ai/cordis'
import SkillRegistry from '@deepseek-ai/dsh-skill'
import SystemPrompt, { renderPrompt } from '@deepseek-ai/dsh-system-prompt'
import * as ShellEnv from '@deepseek-ai/dsh-shell-env'
import * as plugin from '@tianma/dsh-department-prompts'

const PERSONA = 'You are the deployment assistant.'
const ASSET_ROOT = fileURLToPath(new URL('../assets/business/', import.meta.url))
const TECH_ASSET_ROOT = fileURLToPath(new URL('../assets/tech/', import.meta.url))
const SKILL_ASSET_ROOT = fileURLToPath(new URL('../skills/official-doc/', import.meta.url))
const temporaryDirectories: string[] = []

/** The contributor shape a stubbed shell-env registry captures from the plugin. */
interface CapturedContribution {
  name: string
  variables: Record<string, { description: string }>
  resolve: () => Record<string, string>
}

/** A directory this spec owns and removes after each case. */
function temporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), 'department-prompts-'))
  temporaryDirectories.push(directory)
  return directory
}

/** Mount the prompt registry, an optional shell-env registry, and the row. */
async function setup(
  department: plugin.Department,
  options: { withShellEnv?: boolean; assetRoot?: string; toolsDir?: string } = {},
): Promise<Context> {
  const ctx = new Context()
  await ctx.plugin(SystemPrompt, { personaPrefix: PERSONA })
  if (options.withShellEnv === true) await ctx.plugin(ShellEnv, {})
  await ctx.plugin(plugin, {
    department,
    ...options.assetRoot === undefined ? {} : { assetRoot: options.assetRoot },
    ...options.toolsDir === undefined ? {} : { toolsDir: options.toolsDir },
  })
  return ctx
}

afterEach(() => {
  for (const directory of temporaryDirectories.splice(0)) rmSync(directory, { recursive: true, force: true })
})

describe('@tianma/dsh-department-prompts', () => {
  it.each(plugin.DEPARTMENTS)('registers the %s rules as one named section', async (department) => {
    const ctx = await setup(department)
    const assembly = await ctx.systemPrompt.assemble()
    const section = assembly.sections.find(candidate => candidate.name === plugin.SECTION_NAME)
    expect(section).toBeDefined()
    expect(section?.text).toBe(plugin.departmentPrompt(department))
  })

  it('lands after the deployment persona prefix in the rendered prompt', async () => {
    const ctx = await setup('tech')
    const rendered = renderPrompt(await ctx.systemPrompt.assemble())
    expect(rendered.indexOf(PERSONA)).toBeGreaterThanOrEqual(0)
    expect(rendered.indexOf('# 技术部工作规范')).toBeGreaterThan(rendered.indexOf(PERSONA))
  })

  it('carries the 商务部 JSON examples literally', async () => {
    const ctx = await setup('business')
    const rendered = renderPrompt(await ctx.systemPrompt.assemble())
    expect(rendered).toContain('"system_name": "必填：系统名"')
    expect(rendered).toContain('"actor": "客户", "action": "选择规格与数量", "rule": "库存不足时禁止下单"')
    expect(rendered).toContain(plugin.BUSINESS_TOOLS_VARIABLE)
  })

  it('requires complete business workflows as text beside the generated diagram', () => {
    const text = plugin.departmentPrompt('business')
    expect(text).toContain('### 业务工作流规范（图文并存，必须完整）')
    expect(text).toContain('步骤表（序号｜执行角色｜操作内容｜业务规则与输出）')
    expect(text).toContain('**不得只给图不给文**')
    expect(text).toContain('**空列自动隐藏**')
  })

  it('ships a same-content Markdown copy for the 技术部 handoff', () => {
    const text = plugin.departmentPrompt('business')
    expect(text).toContain('需求文档-<系统名>.md')
    expect(text).toContain('不是技术方案文档')
    // The quotation stays Word + PDF only.
    expect(text).toContain('报价单不出 Markdown')
  })

  it('turns customer requests into a 改动任务工单 workbook with the six fixed columns', () => {
    const text = plugin.departmentPrompt('business')
    // The template's columns, in the order the business asked for.
    expect(text).toContain('**时间｜任务明细｜当前现象｜期望改动后｜证明截图｜状态**')
    // The generator runs from the toolbox variable, never a filesystem path.
    expect(text).toContain('gen_workorder.py content.json')
    expect(text).toContain('改动任务工单-<客户名>.xlsx')
    // Screenshots are embedded from files on disk; a missing file fails the build.
    expect(text).toContain('脚本只能嵌入磁盘上的图片文件')
    expect(text).toContain('文件不存在脚本直接报错退出')
    // The status vocabulary is closed and nothing is declared done for the customer.
    expect(text).toContain('待处理、处理中、已完成、已验收、已驳回、已取消')
    expect(text).toContain('不宣布"已完成"')
    // The work order leaves Excel only; the toolbox PDF path stays Word-only.
    expect(text).toContain('工单只出 Excel 一种格式')
  })

  it('ships the work-order generator with the same six-column header', () => {
    const script = readFileSync(join(ASSET_ROOT, 'gen_workorder.py'), 'utf8')
    const headers = ['("时间"', '("任务明细"', '("当前现象"', '("期望改动后"', '("证明截图"', '("状态"']
    for (const header of headers) expect(script).toContain(header)
    // Every validation failure is reported together instead of stopping at the first.
    expect(script).toContain('content.json 校验未通过')
    expect(script).toContain('python -m pip install openpyxl Pillow')
  })

  it('makes the 技术部 turn a work order into a disposition table', () => {
    const text = plugin.departmentPrompt('tech')
    // The loop the mode exists for: read, research in parallel, report, confirm, implement, dispose.
    expect(text).toContain('# 工单处置（接单 → 并行调研 → 汇报确认 → 派工实施 → 处置表）')
    // Every item's research answers the same three questions, with evidence.
    expect(text).toContain('**系统当前逻辑**')
    expect(text).toContain('**客户期望改动后的逻辑**')
    expect(text).toContain('**改动面**')
    // No code changes before the user confirms the research report.
    expect(text).toContain('没有得到明确确认前不进入第 4 步，不改任何代码')
    expect(text).toContain('read_workorder.py')
    expect(text).toContain('build_disposition.py')
    expect(text).toContain('改动任务处置表-<客户名>.xlsx')
    // Parallel dispatch needs the user's consent; shared resources serialize.
    expect(text).toContain('不得未经询问就开并行')
    // Every work-order item must end up with its own row.
    expect(text).toContain('**逐项对上**')
    // The table is the customer's confirmation sheet: result and verification in their words.
    expect(text).toContain('## 客户页写法（这张表是给客户签字确认的）')
    expect(text).toContain('不写函数名、文件名、表名、接口路径')
    expect(text).toContain('技术位置只进「内部记录」页')
    // The status vocabulary is closed, customer-facing, and never flattered.
    expect(text).toContain('`已完成`、`部分完成`、`未完成`、`无法复现`、`不在本次范围`、`待客户确认`')
    expect(text).toContain('**不许美化状态**')
    // Screenshots are before/after comparisons from files on disk.
    expect(text).toContain('「改前｜改后」并排对比图')
    expect(text).toContain('**不留空、不造假、不拿别的项目截图顶替**')
  })

  it('ships the disposition scripts with their fixed contracts', () => {
    const reader = readFileSync(join(TECH_ASSET_ROOT, 'read_workorder.py'), 'utf8')
    expect(reader).toContain('任务明细')
    expect(reader).toContain('python -m pip install openpyxl Pillow')
    const builder = readFileSync(join(TECH_ASSET_ROOT, 'build_disposition.py'), 'utf8')
    for (const header of ['("任务明细"', '("处理结果"', '("验证情况"', '("证明截图"', '("状态"']) {
      expect(builder).toContain(header)
    }
    // The client sheet keeps results; file positions move to the internal sheet.
    expect(builder).toContain('create_sheet("内部记录")')
    expect(builder).toContain('DEFAULT_STATUS = "已完成"')
    expect(builder).toContain('STATUS_ALIASES = {"已修复": "已完成"')
    expect(builder).toContain('缺少必填字段 verify')
    // The one-to-one check belongs to the script, not to the model's good intentions.
    expect(builder).toContain('处置表缺第')
    expect(builder).toContain('item %d 重复出现')
  })

  it('publishes and advertises the 技术部 disposition toolbox', async () => {
    const home = temporaryDirectory()
    const previous = process.env.DSH_HOME
    process.env.DSH_HOME = home
    const toolsDir = join(temporaryDirectory(), 'tech-tools')
    try {
      expect(plugin.materializeTechTools({ assetRoot: TECH_ASSET_ROOT, toolsDir })).toBe(toolsDir)
      expect(readdirSync(toolsDir).sort()).toEqual([...plugin.TECH_TOOL_FILES].sort())
      for (const filename of plugin.TECH_TOOL_FILES) {
        expect(readFileSync(join(toolsDir, filename), 'utf8'))
          .toBe(readFileSync(join(TECH_ASSET_ROOT, filename), 'utf8'))
      }
      const ctx = await setup('tech', { withShellEnv: true, assetRoot: TECH_ASSET_ROOT, toolsDir })
      const declared = ctx.shellEnv.list().find(variable => variable.key === plugin.TECH_TOOLS_VARIABLE)
      expect(declared?.contributor).toBe(plugin.TECH_TOOLS_CONTRIBUTOR_NAME)
    } finally {
      if (previous === undefined) delete process.env.DSH_HOME
      else process.env.DSH_HOME = previous
    }
  })

  it('publishes no 技术部 toolbox when the composition mounts no shell environment', () => {
    const toolsDir = join(temporaryDirectory(), 'tech-tools')
    expect(plugin.installTechToolbox(new Context(), { assetRoot: TECH_ASSET_ROOT, toolsDir })).toBe(false)
    expect(existsSync(toolsDir)).toBe(false)
  })

  it('publishes every packaged script without naming where the model reads it', () => {
    const toolsDir = join(temporaryDirectory(), 'tools')
    expect(plugin.materializeBusinessTools({ assetRoot: ASSET_ROOT, toolsDir })).toBe(toolsDir)
    expect(readdirSync(toolsDir).sort()).toEqual([...plugin.BUSINESS_TOOL_FILES].sort())
    for (const filename of plugin.BUSINESS_TOOL_FILES) {
      expect(readFileSync(join(toolsDir, filename), 'utf8'))
        .toBe(readFileSync(join(ASSET_ROOT, filename), 'utf8'))
    }
    // A repeated mount keeps the published bytes and reports the same directory.
    expect(plugin.materializeBusinessTools({ assetRoot: ASSET_ROOT, toolsDir })).toBe(toolsDir)
    // A published script that drifted from the packaged copy is rewritten.
    const drifted = join(toolsDir, 'to_pdf.py')
    writeFileSync(drifted, 'print("stale")\n')
    plugin.materializeBusinessTools({ assetRoot: ASSET_ROOT, toolsDir })
    expect(readFileSync(drifted, 'utf8')).toBe(readFileSync(join(ASSET_ROOT, 'to_pdf.py'), 'utf8'))
  })

  it('reads its own packaged scripts when no asset directory is configured', () => {
    const toolsDir = join(temporaryDirectory(), 'tools')
    plugin.materializeBusinessTools({ toolsDir })
    expect(readdirSync(toolsDir).sort())
      .toEqual(['add_watermark.py', 'gen_doc.py', 'gen_quote.py', 'gen_workorder.py', 'open_folder.py', 'to_pdf.py'])
  })

  it('publishes under the harness home when no directory is configured', () => {
    const home = temporaryDirectory()
    const previous = process.env.DSH_HOME
    process.env.DSH_HOME = home
    try {
      const published = plugin.materializeBusinessTools()
      expect(published).toBe(join(home, 'department', 'business-tools'))
      expect(readdirSync(published).sort()).toEqual([...plugin.BUSINESS_TOOL_FILES].sort())
    } finally {
      if (previous === undefined) delete process.env.DSH_HOME
      else process.env.DSH_HOME = previous
    }
  })

  it('skips the toolbox when the composition mounts no shell environment', () => {
    const toolsDir = join(temporaryDirectory(), 'tools')
    expect(plugin.installBusinessToolbox(new Context(), { assetRoot: ASSET_ROOT, toolsDir })).toBe(false)
    expect(existsSync(toolsDir)).toBe(false)
  })

  it('advertises the toolbox directory as a managed shell variable', async () => {
    const toolsDir = join(temporaryDirectory(), 'tools')
    const ctx = await setup('business', { withShellEnv: true, assetRoot: ASSET_ROOT, toolsDir })
    const declared = ctx.shellEnv.list().find(variable => variable.key === plugin.BUSINESS_TOOLS_VARIABLE)
    expect(declared?.contributor).toBe(plugin.BUSINESS_TOOLS_CONTRIBUTOR_NAME)
    expect(declared?.description.length).toBeGreaterThan(0)
  })

  it('keeps both department toolboxes registered side by side', async () => {
    // Every shipped preset mounts eagerly into one host, so both departments
    // reach the SAME host-plane shellEnv registry. A shared variable or
    // contributor name rejected the second mount, and a preset that fails to
    // mount disappears from the mode picker.
    const businessDir = join(temporaryDirectory(), 'business-tools')
    const techDir = join(temporaryDirectory(), 'tech-tools')
    const ctx = new Context()
    await ctx.plugin(SystemPrompt, { personaPrefix: PERSONA })
    await ctx.plugin(ShellEnv, {})
    const tech = ctx.extend({})
    await tech.plugin(plugin, { department: 'tech', assetRoot: TECH_ASSET_ROOT, toolsDir: techDir })
    const business = ctx.extend({})
    await business.plugin(plugin, { department: 'business', assetRoot: ASSET_ROOT, toolsDir: businessDir })
    const declared = ctx.shellEnv.list()
    expect(declared.find(variable => variable.key === plugin.TECH_TOOLS_VARIABLE)?.contributor)
      .toBe(plugin.TECH_TOOLS_CONTRIBUTOR_NAME)
    expect(declared.find(variable => variable.key === plugin.BUSINESS_TOOLS_VARIABLE)?.contributor)
      .toBe(plugin.BUSINESS_TOOLS_CONTRIBUTOR_NAME)
    expect(plugin.TECH_TOOLS_CONTRIBUTOR_NAME).not.toBe(plugin.BUSINESS_TOOLS_CONTRIBUTOR_NAME)
    expect(plugin.TECH_TOOLS_VARIABLE).not.toBe(plugin.BUSINESS_TOOLS_VARIABLE)
    expect(readdirSync(techDir).sort()).toEqual([...plugin.TECH_TOOL_FILES].sort())
    expect(readdirSync(businessDir).sort()).toEqual([...plugin.BUSINESS_TOOL_FILES].sort())
  })

  it('resolves the toolbox variable to the directory it published', () => {
    const toolsDir = join(temporaryDirectory(), 'tools')
    const captured: CapturedContribution[] = []
    const ctx = new Context()
    ctx.provide('shellEnv', {
      register: (contribution: CapturedContribution) => {
        captured.push(contribution)
        return () => {}
      },
    } as never)
    expect(plugin.installBusinessToolbox(ctx, { assetRoot: ASSET_ROOT, toolsDir })).toBe(true)
    expect(captured[0]?.name).toBe(plugin.BUSINESS_TOOLS_CONTRIBUTOR_NAME)
    expect(captured[0]?.variables).toHaveProperty(plugin.BUSINESS_TOOLS_VARIABLE)
    expect(captured[0]?.resolve()).toEqual({ [plugin.BUSINESS_TOOLS_VARIABLE]: toolsDir })
  })

  it.each(plugin.DEPARTMENTS)('keeps %s free of the source documents mechanism vocabulary', (department) => {
    const text = plugin.departmentPrompt(department)
    for (const forbidden of ['SKILL.md', '<本技能目录>', 'zcode-file-citation', '::zcode', 'document-skills',
      'browser-use', 'modao.cc', 'department-prompts', 'assets/business', 'DSH_HOME']) {
      expect(text).not.toContain(forbidden)
    }
    expect(text).not.toMatch(/[A-Za-z]:\\/u)
  })

  /** The opening heading each department's rule set carries. */
  const PROMPT_HEADINGS: Readonly<Record<plugin.Department, string>> = {
    tech: '# 技术部工作规范',
    business: '# 商务部工作规范',
    bid: '# 招投标专员工作规范',
    tester: '# 测试员工作规范',
  }

  it.each(plugin.DEPARTMENTS)('states the department the model is acting for', (department) => {
    expect(plugin.departmentPrompt(department)).toContain(PROMPT_HEADINGS[department])
  })

  it('makes the 招投标专员 produce an implementation plan through the proposal-doc skill', () => {
    const text = plugin.departmentPrompt('bid')
    expect(text).toContain('proposal-doc')
    expect(text).toContain('实施方案')
    expect(text).toContain('NUMBERS')
    expect(text).toContain('缺料')
    expect(text).not.toContain('五张清单')
    expect(text).not.toContain('拆评分')
  })

  it('makes the 测试员 verify with scripts and name file-level fixes', () => {
    const text = plugin.departmentPrompt('tester')
    // The one rule the mode exists for, stated verbatim.
    expect(text).toContain('任何无脚本验证的断言均不可信')
    // Both deliverables keep fixed names so a handoff can find them.
    expect(text).toContain('测试调研报告.md')
    expect(text).toContain('修改方案.md')
    // The three findings the mode must look for, and the evidence standard.
    expect(text).toContain('mock 占位')
    expect(text).toContain('前后端未接入')
    expect(text).toContain('功能预留')
    expect(text).toContain('文件路径:行号')
    expect(text).toContain('未验证')
    // Independent test units run through parallel subagents; shared resources serialize.
    expect(text).toContain('## 三、并行测试（默认开子 Agent）')
    expect(text).toContain('拆成并行子 Agent 同时跑')
    expect(text).toContain('任一项共享即串行')
    expect(text).toContain('主 Agent 复核')
    // Verification only; fixing business code needs an explicit request.
    expect(text).toContain('默认只新增测试与文档')
    // The 实施方案 skill belongs to the 商务部 and 招投标专员 rows alone.
    expect(text).not.toContain('proposal-doc')
  })

  it('adds defect, vulnerability, and backdoor auditing to the 测试员 pass', () => {
    const text = plugin.departmentPrompt('tester')
    expect(text).toContain('代码审计：缺陷、Bug、漏洞、后门')
    expect(text).toContain('安全漏洞清单')
    expect(text).toContain('后门与可疑代码台账')
    expect(text).toContain('PoC')
    // A backdoor needs a trigger path before the report calls it one.
    expect(text).toContain('疑似')
    expect(text).toContain('脱敏')
  })

  it('puts the verdict first and refuses optimization advice', () => {
    const text = plugin.departmentPrompt('tester')
    expect(text).toContain('结论必须前置')
    expect(text).toContain('阻塞性 Bug')
    expect(text).toContain('严重漏洞')
    expect(text).toContain('能否交付')
    expect(text).toContain('固定顺序：结论、')
    // Scope is function and defects only; performance and refactoring are out.
    expect(text).toContain('只对两件事负责')
    expect(text).toContain('任何「优化建议」「建议改为」「可以考虑」类内容')
    expect(text).toContain('修改方案里只有缺陷修复')
    expect(text).toContain('性能、并发容量、压测与调优')
  })

  it('keeps acceptance user-directed after lightweight delivery checks', () => {
    const text = plugin.departmentPrompt('tech')
    expect(text).toContain('交付前只做少量、直接相关的基础检查')
    expect(text).toContain('在询问验收方式前不启动应用')
    expect(text).toContain('询问用户由 Agent 执行端到端验证，还是由用户自行验证')
    expect(text).toContain('用户选择自行验证时，启动项目并提供可访问的入口')
    expect(text).toContain('前端改动的基础检查不要求默认截图')
    expect(text).toContain('截图用于视觉判读，不做像素基线回归')
    expect(text).toContain('验证关注项（只有用户选择 Agent 端到端验收时才用 Agent 浏览器逐档实测）')
    expect(text).not.toContain('验证方式（交付前逐页执行）')
    expect(text).not.toContain('端到端验证已由独立子 Agent 并行跑过')
    expect(text).not.toContain('前端初步验收已做过：无头浏览器按')
    expect(text).toContain('用户选择 Agent 验证后')
    expect(text).toContain('交付前只完成少量、与当前改动直接相关的基础检查')
    expect(text).toContain('若用户选择自行验证：项目已启动并提供入口、必要操作前提及停止方式')
    expect(text).toContain('并行执行规则：多个 Agent 并行构建或操作同一 Chrome 实例')
  })

  it('drives Agent-led end-to-end verification through the Agent browser', () => {
    const text = plugin.departmentPrompt('tech')
    expect(text).toContain('Agent 浏览器（`browser_*` 工具族）')
    expect(text).toContain('用户选择 Agent 验证后，用 Agent 浏览器驱动真实页面完成端到端测试与视觉验证')
    expect(text).toContain('用 Agent 浏览器按任务需要进行真实页面交互与截图核对')
    expect(text).toContain('用 Agent 浏览器核对真实页面交互')
    // The department rows ship no browser tools of their own, so both mentions stay conditional.
    expect(text).toContain('环境未提供该工具族时，改用真实入口的其他手段验证并在汇报中说明')
    expect(text).toContain('环境未提供 Agent 浏览器时先说明')
    expect(text).toContain('在询问验收方式前不启动应用、也不打开 Agent 浏览器')
  })

  it('verifies cross-platform mini-programs through an H5 build in the Agent browser', () => {
    const text = plugin.departmentPrompt('tech')
    expect(text).toContain('跨端框架（uni-app / Taro）工程先编译 H5 构建')
    expect(text).toContain('不调用微信开发者工具')
    // The H5 path cannot exercise platform-only capabilities, so they stay explicitly unverified.
    expect(text).toContain('须如实标为未验证并交用户真机预览复核')
  })

  it('publishes the bundled 公文 skill byte for byte where the interpreter reads it', () => {
    const skillDir = join(temporaryDirectory(), 'skill')
    expect(plugin.materializeDepartmentSkill({ assetRoot: SKILL_ASSET_ROOT, skillDir })).toBe(skillDir)
    for (const relativePath of plugin.SKILL_ASSET_FILES) {
      expect(readFileSync(join(skillDir, relativePath))).toEqual(readFileSync(join(SKILL_ASSET_ROOT, relativePath)))
    }
    // A repeated mount keeps the published bytes and reports the same directory.
    expect(plugin.materializeDepartmentSkill({ assetRoot: SKILL_ASSET_ROOT, skillDir })).toBe(skillDir)
    // A published script that drifted from the packaged copy is rewritten.
    const drifted = join(skillDir, 'scripts', 'gen_doc.py')
    writeFileSync(drifted, 'print("stale")\n')
    plugin.materializeDepartmentSkill({ assetRoot: SKILL_ASSET_ROOT, skillDir })
    expect(readFileSync(drifted)).toEqual(readFileSync(join(SKILL_ASSET_ROOT, 'scripts', 'gen_doc.py')))
  })

  it('publishes the skill under the harness home when no directory is configured', () => {
    const home = temporaryDirectory()
    const previous = process.env.DSH_HOME
    process.env.DSH_HOME = home
    try {
      const published = plugin.materializeDepartmentSkill()
      expect(published).toBe(join(home, 'department', 'skills', plugin.SKILL_NAME))
      expect(readdirSync(join(published, 'scripts'))).toEqual(['gen_doc.py'])
    } finally {
      if (previous === undefined) delete process.env.DSH_HOME
      else process.env.DSH_HOME = previous
    }
  })

  it('fails loud when the packaged skill is incomplete', () => {
    expect(() => plugin.materializeDepartmentSkill({
      assetRoot: temporaryDirectory(), skillDir: join(temporaryDirectory(), 'skill'),
    })).toThrow(/missing SKILL\.md/u)
  })

  it('registers the bundled skill against the directory it published', async () => {
    const skillDir = join(temporaryDirectory(), 'skill')
    const ctx = new Context()
    await ctx.plugin(SkillRegistry)
    try {
      expect(plugin.installDepartmentSkill(ctx, { assetRoot: SKILL_ASSET_ROOT, skillDir })).toBe(true)
      const catalog = await ctx.skills.list()
      expect(catalog.map(skill => skill.name)).toEqual([plugin.SKILL_NAME])
      expect(catalog[0]).toMatchObject({
        source: 'bundled',
        provider: plugin.SKILL_PROVIDER_NAME,
        invocation: { modelInvocable: true, userInvocable: true },
        resourceBase: { kind: 'directory', path: skillDir },
      })
      expect(catalog[0]?.description.length).toBeLessThanOrEqual(500)
      const loaded = await ctx.skills.get(plugin.SKILL_NAME)
      expect(loaded?.path).toBe(join(skillDir, 'SKILL.md'))
      expect(loaded?.content).toContain('宜春天码信息集团')
      expect(loaded?.content.startsWith('# 企业公文生成')).toBe(true)
    } finally {
      await ctx.fiber.dispose()
    }
  })

  it.each(plugin.DEPARTMENTS)('gives the %s mode its skills and drops them with the row', async (department) => {
    const home = temporaryDirectory()
    const previous = process.env.DSH_HOME
    process.env.DSH_HOME = home
    const ctx = new Context()
    await ctx.plugin(SystemPrompt, { personaPrefix: PERSONA })
    await ctx.plugin(SkillRegistry)
    try {
      const fiber = await ctx.plugin(plugin, {
        department, skillAssetRoot: SKILL_ASSET_ROOT, skillDir: join(temporaryDirectory(), 'skill'),
      })
      const expected = department === 'tech'
        ? [plugin.TEMPLATE_FETCH_SKILL_NAME, plugin.DEMO_VIDEO_SKILL_NAME, plugin.IMAGE_ASSETS_SKILL_NAME,
          plugin.SKILL_NAME, plugin.UI_CONFIRMATION_DOC_SKILL_NAME]
        : department === 'business' || department === 'bid'
          ? [plugin.TEMPLATE_FETCH_SKILL_NAME, plugin.SKILL_NAME, plugin.PROPOSAL_DOC_SKILL_NAME]
          : [plugin.TEMPLATE_FETCH_SKILL_NAME, plugin.SKILL_NAME]
      expect((await ctx.skills.list()).map(skill => skill.name)).toEqual(expected)
      await fiber.dispose()
      expect(await ctx.skills.list()).toEqual([])
    } finally {
      await ctx.fiber.dispose()
      if (previous === undefined) delete process.env.DSH_HOME
      else process.env.DSH_HOME = previous
    }
  })

  it('skips the skill when the composition mounts no skill registry', () => {
    const skillDir = join(temporaryDirectory(), 'skill')
    expect(plugin.installDepartmentSkill(new Context(), { assetRoot: SKILL_ASSET_ROOT, skillDir })).toBe(false)
    expect(existsSync(skillDir)).toBe(false)
  })

  it('ships a skill body free of foreign harness syntax and host paths', () => {
    const raw = readFileSync(join(SKILL_ASSET_ROOT, 'SKILL.md'), 'utf8')
    expect(raw.startsWith('---\nname: official-doc\n')).toBe(true)
    for (const forbidden of ['zcode-file-citation', '::zcode', 'document-skills', '<本技能目录>',
      plugin.BUSINESS_TOOLS_VARIABLE, plugin.TECH_TOOLS_VARIABLE, 'assets/business']) {
      expect(raw).not.toContain(forbidden)
    }
    expect(raw).not.toMatch(/[A-Za-z]:\\/u)
    expect(raw).toContain('scripts/gen_doc.py')
    expect(raw).toContain('present')
  })
})
