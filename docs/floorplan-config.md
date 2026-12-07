# 声明式户型配置（REQ-011，只读点位 MVP）

> [!WARNING]
> 此功能提供通用户型的只读点位与状态预览，不是完整装修建模器或设备控制面板。默认模型和本文两房样例均为虚构演示；请勿公开你的实际户型、设备映射或凭证。

## 入口与离线预览

集成仍注册原有卡片，并通过显式静态资源白名单提供配置模块及编辑器，不依赖 CDN、npm 运行时包或真实 HA。

```yaml
# 在独立仪表盘中添加配置器；不会调用 HA 服务或覆盖卡片配置
type: custom:ihome-floorplan-editor
```

编辑器也可作为 `type: module` 资源 `/ihome/floorplan-editor.js` 单独加载，注册 `ihome-floorplan-editor`。集成自动 extra JS 注册，不要求修改现有用户卡片。

本地模拟环境：

```sh
python3 dev/floorplan_server.py --port 8129
# 打开 http://127.0.0.1:8129/dev/floorplan_config_preview.html
```

预览服务器仅监听 loopback，`/ihome/` 只映射允许的前端文件。页面只含虚构两房、可选虚构实体以及计数型 mock HA，绝不连接用户 HA。不要把预览服务器当生产服务。

## 加载配置

将编辑器导出的 `floorplan.json` 由用户自行保存至 HA 的 `www/floorplan.json`，对应同源 `/local/floorplan.json`：

```yaml
type: custom:ihome-floorplan-card
title: 示例住宅
floorplan_url: /local/floorplan.json
default_fullscreen: false
```

内置虚构示例可直接用 `floorplan_url: /ihome/floorplan-example.json`。也可以将同一模型作为卡片的 `floorplan:` 对象内联配置；与 `floorplan_url` 二选一。空值/非法模型会显示错误，不静默回退默认演示户型。URL 只接受 `/local/` 或 `/ihome/` 下的 `.json` 路径，不支持 query、外域、协议相对路径、编码路径、重定向或脚本/纹理/模型 URL。请求限时 10 秒，流式读取限制 1 MiB，切换/卸载中止旧请求。

配置错误显示中文路径，可修改卡片配置或点“重新加载”恢复；不会回写 YAML、变更服务或覆盖用户原有配置。显式配置模式采用通用只读点位场景，鼠标/指针拖动旋转、滚轮缩放；无配置时继续走原稳定渲染器。

## 数据模型 v1

完整结构由随包 `floorplan.schema.json` 描述；纯模块 `parseFloorplan` 额外验证跨对象引用、有限值、几何与安全预算。Schema 是结构契约，单独跑 Schema 不能替代解析器的语义校验。

| 字段 | 内容 |
| --- | --- |
| `schemaVersion` | 固定数值 `1`；未知版本拒绝 |
| `name` | 非空显示名称，最多 128 字符 |
| `coordinates` | `{unit:"m", origin:[x,y], northDegrees:0}` |
| `rooms` | 房间/区域 `{id,name,polygon,areaId?}` |
| `walls` | 墙 `{id,start:[x,y],end:[x,y],height,thickness}` |
| `openings` | 门窗 `{id,kind,wallId,offset,width,height,sillHeight}` |
| `devices` | 点位 `{id,kind,roomId,position:[x,y],elevation,name?,entityId?,areaId?}` |

- 坐标和尺寸均为米，公开平面 x 向右、y 向上，海拔高度独立。`origin` 是世界平面偏移，`northDegrees` 将平面顺时针旋转 0–360°后加原点。Three.js 采用 `(worldX,elevation,-worldY)`；编辑器显示局部平面、不旋转编辑画布。
- 坐标与原点范围各为 -100..100m。墙高 0.1..10m、厚 0.02..1m、长至少 0.05m。墙独立建模，不从房间边界自动推断，允许相邻房间共享显式墙。
- polygon 为 3..64 个顶点，末点不重复首点；非零面积，拒绝自交、相邻点过近等。支持凹多边形，不支持洞。不同区域可重叠（例如开放式区域），不进行全屋拓扑/CAD 推断。
- 开口 kind 为 `door`/`window`；offset 从墙 start 沿墙方向计，sillHeight 为底部离地高度。同墙开口不重叠且不得超墙范围。门洞实际不生成墙体；窗洞填充内置半透明玻璃。
- 设备 kind 为 `light`、`climate`、`heating`、`air_sensor`。点位必须在引用房间内（含边界），高度 0..10m。设备 mesh、灯光位置与状态映射均来自配置。
- 全局 id 唯一，格式 `[a-z][a-z0-9_-]*`。Area ID 为字母数字/下划线/横线；只是持久映射元数据，不靠面积名猜设备，也不自动枚举 HA 注册表。
- entityId 选填；light 支持 `light`/`switch`，climate 为 `climate`，heating 为 `climate`/`switch`，air_sensor 为 `sensor`。实体不存在或未映射只显示离线/未映射。状态从 `hass.states[entityId]` 读取，无设备服务调用。
- 预算：64 房间、512 墙、256 开口、256 设备、30,000 JSON 节点、最大深度 12、1 MiB。错误按首个失败路径显示；拒绝访问器、循环/共享对象、原型污染键、非有限值、未知字段和额外执行钩子。

### 最简虚构两房

```json
{
  "schemaVersion": 1,
  "name": "虚构两房",
  "coordinates": {"unit": "m", "origin": [0, 0], "northDegrees": 0},
  "rooms": [
    {"id": "room-a", "name": "示例 A", "polygon": [[0,0],[4,0],[4,4],[0,4]]},
    {"id": "room-b", "name": "示例 B", "polygon": [[4,0],[7,0],[7,4],[4,4]]}
  ],
  "walls": [],
  "openings": [],
  "devices": [
    {"id":"light-a","kind":"light","roomId":"room-a","position":[2,2],"elevation":2.4},
    {"id":"air-b","kind":"air_sensor","roomId":"room-b","position":[5,2],"elevation":1.2}
  ]
}
```

## 编辑、导入和导出

1. 点“虚构两房”或“新建空白”；未保存内容替换前确认。
2. 选择对象或拖动房间白色控制点/设备绿色点。拖动以 0.05m 网格提交，一次拖动一条历史；不合法移动恢复原图并提示错误。
3. 直接编辑名称、Area、设备实体和房间引用。完整 JSON 属性用于几何顶点、设备类别/高度、墙和开口尺寸；“应用属性”完整校验后提交，失败保留待修正文本。
4. “新增类型”选择房间/墙/门窗/设备后新增，之后编辑必要属性。删除被设备引用的房间或被开口引用的墙会拒绝，先删除/移动引用项。修改 id 需同步引用；不隐式迁移实体。
5. 可撤销/重做，最多 60 条历史；页面离开有未保存提示。导入先完整校验，失败保留当前模型；新建/导入不自动写 HA。
6. “保存导出 JSON”触发浏览器下载并标记当前版本已导出；浏览器下载完成与保存位置由用户确认，不代表已写 HA。SVG 导出仅含转义后的本地预览，不带脚本或外部资源。“预览 3D”在配置器内加载当前模型，无真实服务控制。

## 默认兼容与限制

- 旧用户不设置 `floorplan`/`floorplan_url` 时仍走公开版 v1.2.30 默认演示路径：天气、灯光、空调/排程、演示盘管、宠物、移动导航以及既有偏好和灯组逻辑不变，并保留长按原生选中文字抑制热修。
- 通用配置场景为 MVP，只读点位/灯光状态与传感器数值；未把默认演示户型的定制家具、装饰、宠物寻路、复杂天气材质、定制供回水或圆环设备控制自动迁移到任意户型。这些保持默认预设路径，不会误套用到新房间。
- 既有 `ihome_control_preferences`、`ihome_groups` Store 不被配置器写入。默认 room_id 与 `light:<entity_id>`、`group:<id>`、`room/ac/heating/air:<room_id>` 键不变；通用点位是物理定义，不与 UI 组控投影合并。未来迁移偏好时须显式保持/映射稳定 id。
- 不支持 CAD/DXF 自动识别、曲线墙、房间洞、完整家具建模、多层楼或对 HA 文件系统直接写入；仅现代支持 WebGL、Pointer Events、流式 Fetch 和 AbortSignal 的浏览器。

## 隐私与验证

只导出你选择编辑的模型，不自动包含 HA 状态或令牌；但房间、布局和实体映射本身是私人信息。不要提交真实户型、住址、token、导出的私人 JSON 或截图。内置示例不含真实映射，文档的实体 `light.example` 等均为虚构。

```sh
node --test tests/test_floorplan.mjs
node --test tests/test_frontend.mjs tests/test_iair_frontend.mjs tests/test_ihome_frontend.mjs tests/test_ihome_heating_loops.mjs tests/test_floorplan.mjs
python3 -m unittest discover -s tests -v
# 无打包器；前端 ES 模块直接离线加载
for file in custom_components/ihome/frontend/*.js dev/floorplan_smoke.js; do node --check "$file"; done
```

离线预览中可执行 `await (await import('/dev/floorplan_smoke.js')).runSmoke()` 检查新增/删除/撤销/重做、roundtrip、错误恢复、配置替换与释放、零 HA 服务调用。浏览器模拟不等于 NAS/HA 实机或真实手机验收。
