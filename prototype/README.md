# SlothTrip 交互原型

这里存放纯前端、本地运行的产品设计原型；它们用于验证交互与视觉方向，不属于生产代码、TripSpec 数据契约或当前里程碑范围。

## 原型目录

- 根目录：早期 Studio 高保真交互原型，支持 `?view=import`、`?view=planner` 和 `?view=diff`；
- [map-first-v0.2/](map-first-v0.2/README.md)：地图优先的行程编排原型，含桌面与移动端截图。

## 页面

- `?view=import`：导入页
- `?view=planner`：核心编排工作区
- `?view=diff`：AI 新旧版本对比

## 本地运行

直接双击 `index.html`，或在目录中运行：

```bash
python -m http.server 8080
```

然后打开 `http://localhost:8080`。

## 早期 Studio 设计方向

- iOS App 感
- 高留白、轻边框、柔和阴影
- 地图、时间线和图形状态优先
- 少文字、强直接操作
- 响应式适配电脑和手机

## 导入 Figma

后续可使用 Figma 插件（如 HTML to Design / html.to.design）导入本地页面，或将截图作为视觉参考重新组件化。
