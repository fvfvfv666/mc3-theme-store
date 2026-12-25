#!/usr/bin/env node
/**
 * MC3 主题库本地与 CI 校验脚本
 * 校验 themes/index.json、每个主题包的字段白名单、材质令牌、stylekit 维度、对比度与文件引用。
 * 用法：node scripts/validate.mjs
 */
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'

const root = path.resolve(import.meta.dirname, '..')
const themesDir = path.join(root, 'themes')
const errors = []
const warnings = []

const BASE_COLOR_KEYS = [
  '--bg', '--paper', '--soft', '--card-2', '--ink', '--muted', '--line', '--accent', '--accent-2', '--ok', '--warn',
  '--hero-a', '--hero-b', '--hero-c'
]
const STYLE_COLOR_KEYS = [
  '--btn-bg', '--btn-bg-2', '--btn-ink', '--btn-border',
  '--primary-bg', '--primary-bg-2', '--primary-ink', '--primary-border',
  '--input-bg', '--input-border', '--sidebar-bg', '--sidebar-ink',
  '--code-bg', '--code-ink'
]
const COLOR_KEYS = new Set([...BASE_COLOR_KEYS, ...STYLE_COLOR_KEYS])
const RADIUS_KEYS = ['--radius-control', '--radius-card', '--radius-modal']
const MATERIAL_LIMITS = { '--glass-blur': 48, '--btn-border-width': 6, '--dock-radius': 48 }
const ENUM_TOKENS = {
  '--font-ui': ['system', 'tahoma', 'serif', 'mono'],
  '--shadow-level': ['none', 'soft', 'strong', 'raised'],
  '--brand-icon-shape': ['app', 'circle', 'square']
}
const STYLE_PRESETS = ['winxp', 'macos']
const STYLEKIT_DIMS = {
  window: ['none', 'traffic', 'classic'],
  button: ['flat', 'aqua', 'bevel'],
  card: ['solid', 'glass', 'outline'],
  icon: ['none', 'tile', 'app'],
  tabs: ['underline', 'pill', 'segmented'],
  switch: ['square', 'ios'],
  nav: ['dock', 'bar', 'classic']
}
const COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/
const LENGTH_RE = /^(?:0|[1-9]\d{0,1})(?:\.\d{1,2})?px$/
const OPACITY_RE = /^(?:0\.[2-9]\d?|1(?:\.0{1,2})?)$/
const ANGLE_RE = /^(?:0|[1-9]\d{0,2})deg$/

/** 记录错误信息 */
function fail(file, msg) { errors.push(`${file}: ${msg}`) }
/** 记录警告信息 */
function warn(file, msg) { warnings.push(`${file}: ${msg}`) }
/** 读取并解析 JSON 文件 */
function readJson(file) { return JSON.parse(fs.readFileSync(file, 'utf8')) }
/** 校验十六进制颜色 */
function isColor(v) { return typeof v === 'string' && COLOR_RE.test(v) }
/** 校验像素长度并限制最大值 */
function isLength(v, max = 48) {
  if (typeof v !== 'string' || !LENGTH_RE.test(v)) return false
  return Number(v.slice(0, -2)) <= max
}
/** 校验机器可读字符串字段 */
function text(v, max) { return typeof v === 'string' && v.trim().length > 0 && v.trim().length <= max }
/** 校验预览色对象 */
function checkPreview(file, p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) return fail(file, 'preview 必须是对象')
  for (const k of ['bg', 'paper', 'accent', 'ink']) if (!isColor(p[k])) fail(file, `preview.${k} 不是合法十六进制颜色`)
}
/** 校验目录条目可选携带的 stylekit 声明 */
function checkStylekit(file, kit) {
  if (kit === undefined) return
  if (!kit || typeof kit !== 'object' || Array.isArray(kit)) return fail(file, 'stylekit 必须是对象')
  for (const [dim, val] of Object.entries(kit)) {
    if (!STYLEKIT_DIMS[dim]) fail(file, `stylekit 未知维度：${dim}`)
    else if (typeof val !== 'string' || !STYLEKIT_DIMS[dim].includes(val)) fail(file, `stylekit.${dim} 取值非法：${val}`)
  }
}
/** 计算相对亮度，用于对比度检查 */
function luminance(hex) {
  let h = hex.replace('#', '')
  if (h.length === 3) h = h.split('').map(c => c + c).join('')
  if (h.length === 8) h = h.slice(0, 6)
  const rgb = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255)
  const f = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
  const [r, g, b] = rgb.map(f)
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** 计算两色对比度 */
function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

// 1. 读取主题目录
let catalog
try {
  catalog = readJson(path.join(themesDir, 'index.json'))
} catch (e) {
  fail('themes/index.json', `JSON 解析失败：${e.message}`)
  finish()
}
if (!catalog || typeof catalog !== 'object' || Array.isArray(catalog)) {
  fail('themes/index.json', '根节点必须是对象')
  finish()
}
if (catalog.schema !== 1) warn('themes/index.json', 'schema 建议为 1')
if (typeof catalog.updated !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(catalog.updated)) {
  fail('themes/index.json', 'updated 必须是 YYYY-MM-DD 日期')
}
if (!Array.isArray(catalog.themes)) {
  fail('themes/index.json', 'themes 必须是数组')
  finish()
}

// 2. 逐条校验主题
const seen = new Set()
const filesInThemes = new Set(fs.readdirSync(themesDir).filter(f => f.endsWith('.json')))
const referenced = new Set()
for (const [i, item] of catalog.themes.entries()) {
  const label = `themes/index.json themes[${i}]`
  if (!item || typeof item !== 'object' || Array.isArray(item)) { fail(label, '条目必须是对象'); continue }
  if (!text(item.id, 60)) { fail(label, 'id 不能为空'); continue }
  if (!/^[a-z0-9][a-z0-9-]*$/.test(item.id)) fail(label, `id 只能使用小写字母、数字与连字符：${item.id}`)
  if (seen.has(item.id)) fail(label, `重复的主题 id：${item.id}`)
  seen.add(item.id)
  if (!text(item.name, 40)) fail(label, 'name 不能为空且不超过 40 字符')
  if (!text(item.author, 40)) fail(label, 'author 不能为空且不超过 40 字符')
  if (item.description !== undefined && !text(item.description, 160)) fail(label, 'description 不超过 160 字符')
  if (!Number.isInteger(item.version) || item.version < 1 || item.version >= 100000) fail(label, 'version 必须是正整数')
  if (typeof item.dark !== 'boolean') fail(label, 'dark 必须是布尔值')
  if (item.style !== undefined && !STYLE_PRESETS.includes(item.style)) fail(label, `style 必须是以下之一：${STYLE_PRESETS.join(' / ')}`)
  checkStylekit(label, item.stylekit)
  checkPreview(label, item.preview)
  if (typeof item.file !== 'string' || item.file.includes('/') || item.file.includes('\\') || !item.file.endsWith('.json') || item.file === 'index.json') {
    fail(label, 'file 必须是 themes 目录下的 JSON 文件名'); continue
  }
  if (referenced.has(item.file)) fail(label, `file 被多个条目引用：${item.file}`)
  referenced.add(item.file)
  const pkgFile = path.join(themesDir, item.file)
  if (!fs.existsSync(pkgFile)) { fail(label, `主题文件不存在：themes/${item.file}`); continue }
  const rawText = fs.readFileSync(pkgFile, 'utf8')
  if (Buffer.byteLength(rawText, 'utf8') > 4096) warn(`themes/${item.file}`, '主题包超过 4KB，建议精简')
  let pkg
  try { pkg = JSON.parse(rawText) } catch (e) { fail(`themes/${item.file}`, `JSON 解析失败：${e.message}`); continue }
  if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) { fail(`themes/${item.file}`, '根节点必须是对象'); continue }
  if (pkg.id !== item.id) fail(`themes/${item.file}`, `id 与文件名/目录不一致：包内为 ${pkg.id}`)
  if (pkg.id !== item.file.replace(/\.json$/, '')) fail(`themes/${item.file}`, `文件名必须为 <id>.json`)
  if (!text(pkg.name, 40)) fail(`themes/${item.file}`, 'name 为空或超长')
  if (!text(pkg.author, 40)) fail(`themes/${item.file}`, 'author 为空或超长')
  if (pkg.description !== undefined && !text(pkg.description, 160)) fail(`themes/${item.file}`, 'description 超过 160 字符')
  if (!Number.isInteger(pkg.version) || pkg.version < 1 || pkg.version >= 100000) fail(`themes/${item.file}`, 'version 必须是正整数')
  if (pkg.version !== item.version) fail(`themes/${item.file}`, `version 与目录不一致：文件 ${pkg.version} / 目录 ${item.version}`)
  if (typeof pkg.dark !== 'boolean') fail(`themes/${item.file}`, 'dark 必须是布尔值')
  if (pkg.dark !== item.dark) fail(`themes/${item.file}`, 'dark 与目录不一致')
  if (pkg.schemaVersion !== undefined && (!Number.isInteger(pkg.schemaVersion) || pkg.schemaVersion < 1 || pkg.schemaVersion > 3)) {
    fail(`themes/${item.file}`, 'schemaVersion 只能是 1–3 的整数')
  }
  if (pkg.style !== undefined && !STYLE_PRESETS.includes(pkg.style)) fail(`themes/${item.file}`, `style 必须是以下之一：${STYLE_PRESETS.join(' / ')}`)
  if (pkg.style !== undefined && item.style !== pkg.style) fail(`themes/${item.file}`, 'style 与目录不一致')
  checkStylekit(`themes/${item.file}`, pkg.stylekit)
  if (item.stylekit !== undefined && pkg.stylekit !== undefined && JSON.stringify(item.stylekit) !== JSON.stringify(pkg.stylekit)) {
    warn(`themes/${item.file}`, 'stylekit 与目录不完全一致，实际生效以主题包为准')
  }
  if (!pkg.tokens || typeof pkg.tokens !== 'object' || Array.isArray(pkg.tokens)) { fail(`themes/${item.file}`, '缺少 tokens 对象'); continue }
  for (const key of BASE_COLOR_KEYS) {
    if (!(key in pkg.tokens)) fail(`themes/${item.file}`, `缺少必填颜色令牌：${key}`)
  }
  for (const [key, val] of Object.entries(pkg.tokens)) {
    if (COLOR_KEYS.has(key)) {
      if (!isColor(val)) fail(`themes/${item.file}`, `${key} 颜色格式非法：${val}`)
    } else if (RADIUS_KEYS.includes(key)) {
      if (!isLength(val, 48)) fail(`themes/${item.file}`, `${key} 必须是 0–48px（最多两位小数）：${val}`)
    } else if (key in MATERIAL_LIMITS) {
      if (!isLength(val, MATERIAL_LIMITS[key])) fail(`themes/${item.file}`, `${key} 必须是 0–${MATERIAL_LIMITS[key]}px：${val}`)
    } else if (key === '--glass-opacity') {
      const s = typeof val === 'number' ? String(val) : val
      if (typeof s !== 'string' || !OPACITY_RE.test(s.trim())) fail(`themes/${item.file}`, `${key} 必须是 0.2–1 的数字：${val}`)
    } else if (key === '--card-angle') {
      if (typeof val !== 'string' || !ANGLE_RE.test(val.trim()) || Number(val.trim().slice(0, -3)) > 360) {
        fail(`themes/${item.file}`, `${key} 必须是 0deg–360deg：${val}`)
      }
    } else if (key in ENUM_TOKENS) {
      const s = typeof val === 'string' ? val.trim().toLowerCase() : ''
      if (!ENUM_TOKENS[key].includes(s)) fail(`themes/${item.file}`, `${key} 必须是以下之一：${ENUM_TOKENS[key].join(' / ')}`)
    } else {
      fail(`themes/${item.file}`, `未知令牌：${key}`)
    }
  }
  // 对比度检查：正文可读性作为硬性要求，其他组合打印警告便于设计者调整
  const t = pkg.tokens
  if (isColor(t['--ink']) && isColor(t['--paper']) && contrast(t['--ink'], t['--paper']) < 4.5) {
    fail(`themes/${item.file}`, `正文与纸面对比度不足 4.5：${contrast(t['--ink'], t['--paper']).toFixed(2)}`)
  }
  const softPairs = [
    ['弱化文字/纸面', t['--muted'], t['--paper'], 4.5],
    ['主按钮文字/主按钮底', t['--primary-ink'], t['--primary-bg'], 4.5],
    ['按钮文字/按钮底', t['--btn-ink'], t['--btn-bg'], 4.5],
    ['代码文字/代码底', t['--code-ink'], t['--code-bg'], 4.5]
  ]
  for (const [name, fg, bg, min] of softPairs) {
    if (!isColor(fg) || !isColor(bg)) continue
    const r = contrast(fg, bg)
    if (r < min) warn(`themes/${item.file}`, `${name} 对比度 ${r.toFixed(2)} 低于 ${min}`)
  }
  if (item.preview && isColor(item.preview.bg) && isColor(t['--bg']) && item.preview.bg.toLowerCase() !== t['--bg'].toLowerCase()) {
    warn(`themes/${item.file}`, 'preview.bg 与 tokens.--bg 不一致')
  }
  if (item.preview && isColor(item.preview.paper) && isColor(t['--paper']) && item.preview.paper.toLowerCase() !== t['--paper'].toLowerCase()) {
    warn(`themes/${item.file}`, 'preview.paper 与 tokens.--paper 不一致')
  }
  if (item.preview && isColor(item.preview.accent) && isColor(t['--accent']) && item.preview.accent.toLowerCase() !== t['--accent'].toLowerCase()) {
    warn(`themes/${item.file}`, 'preview.accent 与 tokens.--accent 不一致')
  }
  if (item.preview && isColor(item.preview.ink) && isColor(t['--ink']) && item.preview.ink.toLowerCase() !== t['--ink'].toLowerCase()) {
    warn(`themes/${item.file}`, 'preview.ink 与 tokens.--ink 不一致')
  }
}
// 3. 检查目录中未被引用的主题文件
for (const f of filesInThemes) {
  if (f === 'index.json' || referenced.has(f)) continue
  warn(`themes/${f}`, '文件存在但未登记到 themes/index.json')
}

finish()

/** 输出校验汇总并按错误数量设置退出码 */
function finish() {
  for (const w of warnings) console.warn('WARN  ' + w)
  for (const e of errors) console.error('ERROR ' + e)
  console.log(`\n主题校验完成：${catalog?.themes?.length ?? 0} 套主题，${errors.length} 个错误，${warnings.length} 个警告`)
  process.exit(errors.length ? 1 : 0)
}
