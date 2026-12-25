# MC3 主题商店 · MC3 Theme Store

MC Evo 面板在线主题库。所有主题包都是纯 JSON，只包含受控设计令牌、内置 `style` 预设与 `stylekit` 组合风格枚举，不包含 CSS、HTML、SVG 或脚本。插件端会再次做白名单校验，远程主题不会执行任何代码。

- 主题展示页：`https://fvfvfv666.github.io/mc3-theme-store/`
- 在线主题列表（GitHub Pages）：`https://fvfvfv666.github.io/mc3-theme-store/themes/index.json`
- 在线主题列表（jsDelivr CDN）：`https://cdn.jsdelivr.net/gh/fvfvfv666/mc3-theme-store@main/themes/index.json`
- 主题设计规范：[theme-design-spec.md](./theme-design-spec.md)（[在线下载](https://fvfvfv666.github.io/mc3-theme-store/theme-design-spec.md)）

## 在 MC3 面板中使用

MC3 插件 **2.2.0 起已默认内置本仓库的 GitHub Pages 主题目录**，安装后直接打开“主题”弹窗即可看到在线主题列表；如果之前保存过自定义地址，可在“主题源与浏览器缓存”中点击“恢复默认”切回本仓库。

也可以手动指定地址：

1. 打开 MC3 面板 → “主题”弹窗。
2. 找到“在线主题列表地址”。
3. 粘贴上面的 GitHub Pages 或 jsDelivr 地址，点击“保存并刷新”。
4. 在“在线主题”列表中选择喜欢的主题即可应用。

> 已经安装 2.2.0 的路由器可直接使用全部 `stylekit` 组合风格与 6 项材质令牌；更老版本会自动忽略它不认识的字段并降级为普通换色。jsDelivr 有缓存，发布新主题后如果未及时刷新，可等待缓存过期或使用带版本标签的地址。

## 目录结构

```text
.
├─ index.html                 # 主题展示页（GitHub Pages 首页）
├─ bridge.html                # 无 CORS 时的同源桥接页（相对路径，兼容子路径部署）
├─ themes/
│  ├─ index.json              # 主题目录（面板读取的入口）
│  ├─ strawberry-milk.json
│  ├─ aurora-glass.json
│  └─ ...
├─ scripts/validate.mjs       # 本地与 CI 校验脚本
├─ .github/workflows/validate.yml
├─ theme-design-spec.md       # 主题设计规范（与插件规范同步）
└─ schema/theme.schema.json   # 主题包 JSON Schema，供编辑器补全
```

## 贡献一个新主题

1. Fork 或新建分支。
2. 在 `themes/` 下新增 `<你的主题id>.json`，格式见 [theme-design-spec.md](./theme-design-spec.md)。
3. 在 `themes/index.json` 的 `themes` 数组登记条目（`id`、`name`、`author`、`description`、`version`、`dark`、`file`、`preview`，可选 `style` 与 `stylekit`），更新 `updated` 日期。
4. 在本地运行校验：

   ```bash
   node scripts/validate.mjs
   ```

5. 提交 Pull Request，GitHub Actions 会自动校验，通过后由维护者审核合并。

### 主题创意参考

- 可爱风：奶油白 + 莓果粉 + 蜜桃橙，`window=traffic` + `button=aqua` + `card=glass` + `icon=app` + `tabs=pill` + `switch=ios` + `nav=dock`，`--brand-icon-shape=circle`。
- 极简风：纯色纸面 + `button=flat` + `card=solid` + `icon=none` + `tabs=underline` + `nav=bar`。
- 复古风：`window=classic` + `button=bevel` + `card=solid` + `tabs=pill` + `nav=classic`。
- 玻璃风：低饱和渐变底 + `card=glass` + `button=aqua` + `nav=dock`，调整 `--glass-blur`、`--glass-opacity`、`--card-angle`。

## 安全边界

- 仅接受白名单令牌与枚举，校验脚本会拒绝未知令牌、非法颜色、超范围尺寸、非法 `stylekit` 取值。
- 不接收任何 CSS、HTML、SVG、脚本或外链资源。
- 新主题需通过正文对比度检查（正文/纸面 ≥ 4.5），其他配色对比度会以警告方式提示。

## 本地预览

直接用浏览器打开 `index.html` 即可预览主题商店页面；页面会读取同目录下的 `themes/index.json`。由于浏览器对 `file://` 的 `fetch` 有限制，建议使用本地静态服务器：

```bash
python -m http.server 8080
# 打开 http://127.0.0.1:8080/
```
