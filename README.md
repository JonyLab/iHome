# iHome — Home Assistant 3D 水晶数字孪生与 Bento 全屋套件

[![CI](https://github.com/JonyLab/iHome/actions/workflows/ci.yml/badge.svg)](https://github.com/JonyLab/iHome/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Home Assistant](https://img.shields.io/badge/Home%20Assistant-2024.4%2B-18bcf2.svg)](https://www.home-assistant.io/)
[![Three.js r170](https://img.shields.io/badge/WebGL%203D-Three.js%20r170%20Offline-0f172a.svg)](custom_components/ihome/frontend/three.module.min.js)

**iHome** 是一套面向 Home Assistant 移动端与桌面的零外部 CDN 依赖全屋智能套件，参考小米智能家庭 3D 孪生交互与 Apple Neo-Modern Bento 设计语言，由 **3 个定制集成 + 4 组前端卡片 + 1 套全屋主题** 组成：内置基于 Three.js r170 物理磨砂透光玻璃材质的实时全屋 3D 数字孪生（支持全屏首页、4 种天气氛围、3D 空调冷暖风波、CAD 正交 6 回路地暖盘管、暖光水晶灯房与 iOS App 顶栏状态同色同步），并深度整合 **iTherm（全屋地暖）** 与 **iAir（空气净化与空气质量）**。

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/hero-home-night.jpg" alt="默认全屏首页 · 星夜" />
      <br /><sub><b>全屏首页 · 星夜全屋概览</b>（零遮挡状态浮标 + 底部 5 Tab 栏）</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/hero-lights-night.jpg" alt="灯光图层 · 多灯联动" />
      <br /><sub><b>灯光图层 · 水晶灯笼漫反射与无锯齿光池</b>（270° 弧环亮度调光）</sub>
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/images/hero-heating-night.jpg" alt="地暖图层 · 星夜 6 回路盘管" />
      <br /><sub><b>地暖图层 · 星夜 6 回路正交盘管 + 空调气流</b>（温控与分集水器透视）</sub>
    </td>
    <td width="50%" align="center">
      <img src="docs/images/hero-heating-sunny.jpg" alt="地暖图层 · 晴日模式" />
      <br /><sub><b>晴日模式 · 磨砂玻璃透射与日光穿窗效果</b></sub>
    </td>
  </tr>
</table>

---

## 套件构成一览

| 组件目录 | 版本 | HA 集成域 | 核心卡片 | 主要能力 |
| --- | --- | --- | --- | --- |
| [custom_components/ihome](custom_components/ihome) | `v1.2.16` | `ihome` | `ihome-floorplan-card`、`ihome-light-card`、`ihome-navbar` | Three.js r170 实时 3D 水晶玻璃数字孪生、全屋 10 区 1:1 CAD 灯光与风管机联动、灯光 Bento 卡、iOS 悬浮毛玻璃 5 Tab 底部栏 |
| [custom_components/itherm](custom_components/itherm) | `v1.3.6` | `itherm` | `itherm-card` | 多房间地暖聚合（兼容 `xiaomi_home` / `xiaomi_miot` 并自动排除空调）、工作日/周末 24h 智能排程 + 手动接管暂停、Wi-Fi 防抖离家节能、交互历史曲线 |
| [custom_components/iair](custom_components/iair) | `v1.0.1` | `iair` | `iair-card` | 空净（`fan.*` / `switch.*` + `select.*`）与青萍 / 米家传感器（PM2.5、CO₂、甲醛 HCHO）同区自动配对、滞回自动风速策略、OKLCH 色阶卡片 |
| [themes/itherm_bento.yaml](themes/itherm_bento.yaml) | — | 主题 | `iTherm Bento` | 无边框 Neo-Modern Bento 主题，原生支持亮色 / 暗色自动切换与冷蓝→暖橙语义色阶 |

---

## 核心亮点

### 1. iHome 3D 全屋数字孪生 (`custom:ihome-floorplan-card`)
- **全离线 Three.js r170 WebGL 引擎**：内置 `three.module.min.js`，通过 HTTP 静态路由下发至本地浏览器 / HA iOS App，断网环境下亦可秒开渲染。
- **物理磨砂玻璃与 4 种天气氛围**：`MeshPhysicalMaterial` 真实 `transmission` + 酸蚀喷砂粗糙度贴图；支持 **星夜 / 阴雨 / 晴日 / 黄昏** 自动或手动切换，并在移动端进入全屏模式时实时同步 `--app-header-background-color`、`meta[name="theme-color"]` 与 `theme-update` 外部总线消息，消除 iOS 灵动岛区域色差。
- **全屋实时联动特效**：
  - **全屋灯光**：自动汇聚多实例传感器全部灯具并按 1:1 CAD 施工图点位生成独立射灯、磁吸轨道灯、灯带与小吊灯模型，联动全屋 10 分区“暖光水晶盒”漫反射。
  - **隐藏风管机与壁挂空调**：客厅与主卧采用吊顶隐藏式条形侧出风风管机，书房与儿童房保留壁挂分体机，开启时呈现三维冷/暖气流与 `❄ 23°C` 微型状态胶囊。
  - **6 回路正交地暖盘管**：切至「地暖」图层后显示 `6路分集水器` 与分房严格 `90°` 回字形盘管，按加热中（暖橙微呼吸）、保温待机（青绿）、关闭（冷蓝）实时变色。
  - **空气监测与净化器**：PM2.5 净化气流环上升动效、CO₂ 超标黄色预警胶囊与清洁空气胶囊。
  - **萌宠奶橘小猫**：全屋无碰撞路径寻路，日常主要在客厅地毯、沙发前与落地窗光斑处漫步、端坐与揣手小憩，偶发穿门巡游各房间。
- **零遮挡交互与首页默认全屏**：默认在首页满屏呈现，顶部图层面控胶囊默认收起在底部 5 Tab 栏上方；点击任意房间可平滑推进相机特写，支持 360° 拖拽、双指缩放；切换至其他 Tab 或进入 Lovelace 编辑模式（`?edit=1`）时自动退出全屏。

### 2. iHome 底部悬浮 Tab 栏与灯光卡片
- **`custom:ihome-navbar`**：使用 `document.body` Portal 渲染在 Shadow DOM 之上，穿透 HA 视图切换不闪烁、自动隐藏原版顶部标签栏，并在各 Tab 图标上实时汇聚展示地暖加热数量、空气预警或开启灯具角标。
- **`custom:ihome-light-card`**：自动过滤设备指示灯，按房间/类型统一调控亮度、开尔文色温（`1700K–6500K`）、RGB 氛围光及预设情景。

### 3. iTherm 全屋地暖 (`v1.3.6`) & iAir 空气净化 (`v1.0.1`)
- **iTherm**：支持 `itherm.set_room_power`、`itherm.set_room_temperature`、`itherm.set_all_power`、`itherm.set_all_temperature`、`itherm.set_room_schedule` 与 `itherm.evaluate_schedule` 服务；450ms 防抖避免连点多次下发米家指令；离家省电模式下保留延迟防抖以应对手机 Wi-Fi 瞬断。
- **iAir**：自动将空气净化器实体与同一 HA Area 的温湿度 / PM2.5 / CO₂ / 甲醛传感器配对，结合滞回区间与时段模式规则自动切换 `自动 / 睡眠 / 最爱 / 手动`。

---

## 安装指南

> **推荐方式**：由于本仓库打包了 `ihome`、`itherm`、`iair` 三个协同工作的集成以及主题文件，建议使用安装脚本或手动复制部署全部目录，而不是将其作为单一集成在 HACS 中安装（HACS 单仓默认仅识别单个集成目录）。

### 方式一：一键脚本安装（推荐）

```bash
git clone https://github.com/JonyLab/iHome.git
cd iHome
./scripts/install.sh /path/to/your/homeassistant/config
```

### 方式二：手动复制安装

1. 将仓库内的 `custom_components/ihome`、`custom_components/itherm`、`custom_components/iair` 复制到你的 Home Assistant 配置目录下的 `custom_components/`（注意排除 `__pycache__`）。
2. 将 [themes/itherm_bento.yaml](themes/itherm_bento.yaml) 复制到 `<HA配置目录>/themes/`。
3. 在 Home Assistant 中启用主题加载（`configuration.yaml`）：
   ```yaml
   frontend:
     themes: !include_dir_merge_named themes
   ```
4. **重启 Home Assistant**。
5. 进入 **设置 → 设备与服务 → 添加集成**，依次添加 **iHome**、**iTherm Floor Heating** 与 **iAir**；三个集成启用后均会自动向 Lovelace 注册前端 JS 模块（`/ihome/ihome-cards.js`、`/itherm/itherm-card.js`、`/iair/iair-card.js`），无需手动配置仪表盘资源 URL。
6. 手机端（iOS / Android Home Assistant App）更新后建议在首页下拉刷新一次缓存。

---

## 仪表盘 YAML 配置示例（5 视图结构）

以下配置对应内置 `ihome-navbar` 的默认 5 个视图路由（`/lovelace/default_view`、`/lovelace/heating`、`/lovelace/air`、`/lovelace/lights`、`/lovelace/more`）：

```yaml
title: 我的家
views:
  - title: 全屋
    path: default_view
    type: masonry
    cards:
      - type: custom:ihome-floorplan-card
        title: 我的家
        default_fullscreen: true   # 首页默认全屏；设为 false 可保持普通卡片形态
      - type: custom:ihome-navbar

  - title: 地暖
    path: heating
    type: masonry
    cards:
      - type: custom:itherm-card
        title: 全屋地暖
        layout: grid
        show_chart: true
      - type: custom:ihome-navbar

  - title: 空气
    path: air
    type: masonry
    cards:
      - type: custom:iair-card
        title: 全屋空气质量
      - type: custom:ihome-navbar

  - title: 灯光
    path: lights
    type: masonry
    cards:
      - type: custom:ihome-light-card
        title: 全屋灯光
      - type: custom:ihome-navbar

  - title: 更多
    path: more
    type: masonry
    cards:
      - type: energy-distribution
      - type: weather-forecast
        entity: weather.forecast_home
      - type: custom:ihome-navbar
```

<details>
<summary><b>各卡片与导航栏自定义配置参数说明</b></summary>

- **`ihome-floorplan-card`**：`title`（默认 `"我的家"`）、`default_fullscreen`（默认 `true`）、`engine_url`。
- **`ihome-navbar`**：可传 `hide_top_tabs: true`（默认隐藏原生顶部 Tab 栏）与自定义 `routes` 数组（`[{ id, label, icon, url }, ...]`）。
- **`itherm-card`**：支持 `entity`（留空自动识别 `itherm_overview` 传感器）、`layout`（`grid`/`list`）、`columns`（`auto`/`1`/`2`/`3`）、`temp_step`、`show_chart`、`chart_hours`、`show_global_controls`。
- **`iair-card`**：自动读取带 `iair_overview` 属性的总览传感器，也支持显式传入 `entity`。

</details>

---

## 自定义你的 3D 户型指南

仓库内置套内户型模版基于 **1:1 毫米级真实 CAD 坐标（`CAD_X0 = 6510`、`CAD_Z0 = 6975`、`cx` / `cz` 换算为米制）** 构建，你可以直接在本地零重启实时预览改造自己的家：

1. **地板轮廓与墙体**：在 [custom_components/ihome/frontend/ihome-3d.js](custom_components/ihome/frontend/ihome-3d.js) 的 `_buildApartmentGeometry()` 中，通过 `slabPolyRaw` 多边形顶点定义一体成型底板，通过 `addWall(x1, z1, x2, z2, h)` / `addPolyline(...)` 绘制磨砂玻璃外墙与隔断墙，并用 `addWindowCurtain(...)` / `addWindowBeam(...)` 配置冰透蚀刻窗棂、纱帘与光线投影。
2. **房间元数据与相机机位**：修改 `ihome-3d.js` 中的 `ROOM_3D_CONFIG`（每个房间的 `center`、`labelPos`、`acPos`、`camera` 推近视角、`heatBounds`、`litWalls` / `litFloor`、净化器坐标 `purifierPos`），以及 [custom_components/ihome/frontend/ihome-cards.js](custom_components/ihome/frontend/ihome-cards.js) 中的 `FLOORPLAN_ROOMS`（房间 `id` 与实体/HA 区域关键词匹配规则 `match`）。
3. **家具与灯具绑定**：在 `ihome-3d.js` 的 `FIXTURE_3D_SPECS` 与 `addBed` / `addSofa` / `addDesk` 中摆放家具与灯位，并在 `ihome-cards.js` 的 `resolveLightFixturePos(light)` 映射实体名称到灯位类型。
4. **地暖盘管路由（可选）**：在 `ihome-3d.js` 的 `_buildHeatingPipes()` 中调整 `makeCleanSpiral(...)` 与分集水器 `mfX` / `mfZ`，即可适配自家地暖回路分布。
5. **本地零重启浏览器预览**：

```bash
python3 -m http.server 8000
# 浏览器打开：
# http://localhost:8000/dev/floorplan_preview.html   (全屋 3D + 5 Tab 交互预览)
# http://localhost:8000/dev/preview.html             (iTherm 地暖预览)
# http://localhost:8000/dev/air_preview.html         (iAir 空气预览)
# http://localhost:8000/dev/ihome_preview.html       (iHome 灯光预览)
```

---

## 本地开发与自动化测试

```bash
# 前端 JS 语法检查
node --check custom_components/ihome/frontend/ihome-cards.js
node --check custom_components/ihome/frontend/ihome-3d.js
node --check custom_components/itherm/frontend/itherm-card.js
node --check custom_components/iair/frontend/iair-card.js

# Python 后端单元测试（13 个用例）
python3 -m unittest discover -s tests -v

# Node.js 前端单元测试（21 个用例）
node --test tests/test_frontend.mjs tests/test_iair_frontend.mjs tests/test_ihome_frontend.mjs
```

---

## 开源协议

本项目基于 [MIT License](LICENSE) 开源。
