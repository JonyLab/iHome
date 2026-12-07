# iHome — Home Assistant 3D 与 Bento 全屋套件

[![CI](https://github.com/JonyLab/iHome/actions/workflows/ci.yml/badge.svg)](https://github.com/JonyLab/iHome/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

面向 Home Assistant 的本地全屋控制套件：**3 个集成、6 个自定义前端元素、1 套主题**。Three.js r170 随仓库提供，无需外部 CDN。

> [!IMPORTANT]
> **公开模型是完全虚构的四房 2×2 演示，不是作者或用户的住宅。** 客厅、主卧、儿童房、书房只是通用标签；`light.demo_living` 等实体、设备、温度及位置都是模拟数据。为避免公开私人户型，本分支不提供继承的住宅截图。
>
> 本公开版从脱敏源码建立全新根提交，不继承旧住宅模型历史。旧 fork、他人克隆和平台缓存不会因此自动删除；请阅读 [发布与隐私说明](docs/PRIVACY.md)，不要将旧分支或标签合并回公开历史。

## 组件与当前版本

| 集成 | 版本 | 前端元素 | 主要能力 |
| --- | --- | --- | --- |
| [iHome](custom_components/ihome) | `1.2.30` | `ihome-floorplan-card`、`ihome-light-card`、`ihome-ac-card`、`ihome-navbar` | 3D 图层、房间灯光及分组控制、空调控制与单房定时、6 Tab 导航 |
| [iTherm](custom_components/itherm) | `1.4.9` | `itherm-card` | 多房间地暖聚合、阀态识别、外置室温校准、排程、True Radiant 热惯性学习与 Auto-Schedule 习惯学习 |
| [iAir](custom_components/iair) | `1.0.3` | `iair-card` | 同区域净化器与空气传感器配对、PM2.5/CO₂/HCHO 展示、滞回控制与单房规则 |
| [Bento 主题](themes/itherm_bento.yaml) | — | — | 亮暗配色、圆角卡片与温度语义色阶 |

### 3D 与控制

- 磨砂玻璃房间模型、旋转/缩放/房间聚焦、普通卡片或全屏首页。
- 晴日、阴天、雨天、星夜天气氛围，灯光、空调气流、地暖与空气设备图层。
- 灯光亮度、色温与 RGB 控制；灯组与场景；空调模式、温度、风速与摆风（取决于实体支持）。
- 正交地暖盘管、供回水与分集水器可视化；演示回路仅用于展示软件效果，不是施工设计。
- 3D 控件显示、位置及布局偏好可调整；公开演示中的设置只在页面内存生效，实际集成中的偏好由本地 Home Assistant 保存。
- 默认 **6 Tab**：全屋、地暖、空调、空气、灯光、更多。

### 地暖与空气

地暖卡片提供紧凑房间切换、温度表盘、历史曲线与单房智能定时。外置室温绑定、动态偏移校准、热惯性预热/余热滑行及习惯学习由后端实现；请在真实系统中核对安全温度、设备兼容性和排程。空气卡片提供房间状态、指标历史、净化器控制及规则编辑。浏览器预览不连接真实设备，不替代 Home Assistant 集成测试。

## 安装

仓库包含多个协作集成，建议使用脚本或手动复制，不将整个套件当成 HACS 单集成仓库安装。

```bash
# 在取得经过历史隐私审查的发布副本后：
./scripts/install.sh /path/to/your/homeassistant/config
```

也可手动将 `custom_components/ihome`、`custom_components/itherm`、`custom_components/iair` 复制到 Home Assistant 配置目录的 `custom_components/`，将主题复制到 `themes/`，然后配置：

```yaml
frontend:
  themes: !include_dir_merge_named themes
```

重启 Home Assistant 后，在“设置 → 设备与服务 → 添加集成”中添加 iHome、iTherm Floor Heating、iAir。集成会注册 `/ihome/ihome-cards.js`、`/itherm/itherm-card.js`、`/iair/iair-card.js`；通常不需要手动配置资源。移动端更新后可刷新前端缓存。

## 仪表盘示例：6 个视图

默认路由使用 `/lovelace/`；如果仪表盘地址不同，请自定义导航的 `routes`。

```yaml
title: 演示之家
views:
  - title: 全屋
    path: default_view
    cards:
      - type: custom:ihome-floorplan-card
        title: 演示之家
        default_fullscreen: true
      - type: custom:ihome-navbar
  - title: 地暖
    path: heating
    cards:
      - type: custom:itherm-card
        show_chart: true
      - type: custom:ihome-navbar
  - title: 空调
    path: ac
    cards:
      - type: custom:ihome-ac-card
      - type: custom:ihome-navbar
  - title: 空气
    path: air
    cards:
      - type: custom:iair-card
      - type: custom:ihome-navbar
  - title: 灯光
    path: lights
    cards:
      - type: custom:ihome-light-card
      - type: custom:ihome-navbar
  - title: 更多
    path: more
    cards:
      - type: markdown
        content: 在本地添加你需要的卡片。
      - type: custom:ihome-navbar
```

`ihome-floorplan-card` 支持 `title`、`default_fullscreen`、`engine_url`、`default_layers` 与 `hide_controls`。`ihome-navbar` 支持自定义 `routes`（`[{id, label, icon, url}, ...]`）。地暖与空气卡片可自动发现总览传感器，也可通过 `entity` 指定；地暖还支持 `show_chart`、`chart_hours`、`temp_step` 等选项。

## 公开演示与本地定制

```bash
python3 -m http.server 8000
```

从仓库根目录启动后访问：

| 页面 | 用途 |
| --- | --- |
| [dev/floorplan_preview.html](dev/floorplan_preview.html) | 虚构四房 3D、空调卡片、6 Tab 导航；可从页面跳转其他预览 |
| [dev/preview.html](dev/preview.html) | 地暖、排程与学习模拟数据 |
| [dev/air_preview.html](dev/air_preview.html) | 空气质量与自动化模拟数据 |
| [dev/ihome_preview.html](dev/ihome_preview.html) | 灯光与导航模拟数据 |
| [dev/theme_preview.html](dev/theme_preview.html) | Bento 主题效果 |

例如打开 `http://localhost:8000/dev/floorplan_preview.html`。3D 需要支持 WebGL 的浏览器；静态预览使用源码路径加载引擎，实际 HA 使用集成注册的 `/ihome/` 路径。

公开引擎的房间几何、控件布局及实体匹配仅以虚构演示为基础。**不要把真实户型、CAD、实体 ID、设备摆位、截图、历史或 Home Assistant 存储文件提交回来。** 定制时请使用本地私有副本；`.gitignore` 为明确命名的本地数据、运行目录和备份提供基础防护，但不会保护已跟踪文件，也不能代替提交前审查。暂未提供独立户型文件导入界面；真实模型定制仍需修改本地代码并检查房间、灯位、相机和盘管的一致性。

## 开发与测试

```bash
node --check custom_components/ihome/frontend/ihome-cards.js
node --check custom_components/ihome/frontend/ihome-3d.js
node --check custom_components/itherm/frontend/itherm-card.js
node --check custom_components/iair/frontend/iair-card.js

python3 -m unittest discover -s tests -v
node --test tests/test_frontend.mjs tests/test_iair_frontend.mjs tests/test_ihome_frontend.mjs tests/test_ihome_heating_loops.mjs
```

回路测试覆盖盘管正交性、供回水连接与状态切换。单元测试之外，仍需在支持 WebGL 的浏览器及测试用 Home Assistant 环境验证交互。

## 许可

[MIT License](LICENSE)。发布前的隐私审查流程见 [PRIVACY.md](docs/PRIVACY.md)。

## 声明式户型（REQ-011，只读点位 MVP）

可用版本化 JSON 定义房间多边形、墙/门/窗与设备点位，在离线 2D 配置器中编辑并导出，再由通用 Three.js 场景加载。默认公开演示路径继续保留原有控制与图层能力；自定义场景仅显示点位/状态，不控制设备。加载入口、虚构两房、兼容与隐私限制见 [配置文档](docs/floorplan-config.md)。
