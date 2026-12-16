# RWDCat 项目入口

**RWDCat**（Radio White Dwarf Catalog）汇集射电白矮星系统及相关候选体的射电观测、物理性质、多波段测量和文献证据。

当前工作版为 **v2.0.0-rc.1 · Gaia DR4**。59 个系统中，58 个有 Gaia 对应体，56 个采用距离，55 个进入 CMD。详见[数据方法](docs/GAIA_DR4.md)。

## 核心文件

| 位置 | 内容 |
| --- | --- |
| [README.md](README.md) | 项目概览、公开入口、投稿与引用方式 |
| [index.html](index.html) | RWDCat 网站入口（Catalog · Figures · Data & Guide） |
| [assets/js/](assets/js/) | 前端模块化交互代码（坐标锥形检索、筛选、Source Sheet 抽屉、散点图与图件联动） |
| [assets/style.css](assets/style.css) | 网站样式与亮/暗双主题 |
| [data/gaia-dr4/](data/gaia-dr4/) | 当前主表、距离、光度、偏振、证据及逐源 JSON |
| [figures/gaia-dr4/](figures/gaia-dr4/) | 当前天图和 CMD |
| [docs/](docs/) | 用户指南、数据字典、方法说明、版本记录和验证报告 |
| [scripts/](scripts/) | 构建、打包与一致性检查脚本 |

## 本地预览与检查

```sh
python scripts/gaia_dr4.py  # 重建当前工作版
python scripts/check_dr4.py  # 验证距离、光度和图件
npm run dev    # 在 http://127.0.0.1:8000/ 启动本地预览
npm run check  # 检查坐标锥形检索、CSV 导出、逐源 JSON 与页面资源链接
```

## 阅读数据时的约定

- 主表 RA、Dec 使用 FK5/J2000 时分秒/度分秒显示并支持一键复制；同时支持直接在搜索框粘贴坐标进行锥形检索（Cone Search）。完整坐标方法见 [坐标说明](docs/GAIA_DR4.md)。
- 轨道周期（`P_orb`）、白矮星自转周期（`P_spin`）、射电复发周期（`P_rec`）与拍频周期分开存储、明确标注，互不混用。
- 实心符号（●）表示白矮星宿主已确认（Established），空心符号（○）表示推断或候选宿主（Inferred / proposed）。
- Gaia CMD 包含 55 个系统，另外四个系统的排除理由见 [CMD 距离采用记录](docs/GAIA_DR4.md)。

## 公开入口

- 网站 <https://psr-jake.github.io/rwdcat/>
- 仓库 <https://github.com/PSR-Jake/rwdcat>
- [版本记录](docs/RELEASE_NOTES.md)
- [引用信息](README.md#citation)
