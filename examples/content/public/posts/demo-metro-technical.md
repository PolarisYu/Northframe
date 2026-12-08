---
title: 版式示范 · Metro 技术长文
slug: demo-metro-technical
summary: 适合工程记录、方案对比与长文技术说明的版式示范，附带可直接复用的写法。
publishedAt: 2026-12-06T09:00:00+08:00
category: 版式示范
template: metro-technical
tags: [示范, 写作指南]
top: 0
visibility: public
---

这是一篇用于展示 **Metro 技术长文**版式的示范文章。左侧栏是可跳转的章节目录，正文保持较窄的阅读列，适合代码、表格和较长的推理过程。

:::tip 这套版式适合什么内容
工程记录、设计评审、方案对比、故障分析。只要文章需要"先给结论，再展开依据"的结构，这套版式都能保持清晰。
:::

## 一段可以替换的开场

先把要解决的问题写清楚，再给出结论。读者通常只愿意在开头花十几秒判断这篇内容是否与自己有关，所以第一段尽量具体：涉及什么设备、什么版本、遇到了什么现象。

示例写法：

- 现象：设备上电后串口无输出。
- 范围：只影响第二批板卡，第一批正常。
- 结论：稳压器使能脚的上拉电阻漏贴。

## 代码与命令

代码块使用深色底，行内代码跟随正文颜色。命令尽量附上执行环境。

```sh
# 读取板卡版本
cat /etc/board-release
# 预期输出
# northframe-board 2.1.0
```

TypeScript、Dockerfile、YAML 等围栏语言会在构建时高亮；未标注语言的代码会尝试自动检测，纯文本块保持原样。

```ts
type DeployResult = { id: string; healthy: boolean }

export function releaseName(result: DeployResult): string | null {
  return result.healthy ? `release-${result.id}` : null
}
```

```dockerfile
FROM node:24-alpine
WORKDIR /srv/northframe
COPY package*.json ./
RUN npm ci
```

```yaml
services:
  web:
    build: .
    ports:
      - "4100:4100"
```

## 参数对比

| 方案 | 静态功耗 | 峰值电流 | 备注 |
| --- | --- | --- | --- |
| LDO 直供 | 1.2 mA | 180 mA | 成本最低，发热明显 |
| 开关电源 | 0.4 mA | 210 mA | 需要额外电感 |
| 混合方案 | 0.6 mA | 190 mA | 折中，布线简单 |

:::note 写作提示
表格适合放"同维度、可比较"的信息。维度不一致时，拆成多张小表比强行合并更易读。
:::

## 展开的细节

:::details 示范：折叠块适合什么内容
折叠块适合放验证日志、原始数据、兼容性清单这类"需要时可查、不需要时不打断阅读"的内容。

例如完整的测试记录：

```text
run 1  2026-12-06 09:12  PASS
run 2  2026-12-06 09:31  PASS
run 3  2026-12-06 10:02  FAIL  temperature 62C
```
:::

## 收尾

结尾给出后续动作或开放问题，避免停在总结句上。读者更关心"接下来做什么"。

> 如果这篇文章需要复用到其他项目，把与具体设备无关的部分单独抽出来，放到下一个章节的开头。
