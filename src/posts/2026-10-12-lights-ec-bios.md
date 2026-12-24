---
title: 灯光不亮，先别怪软件
date: 2026-10-12
excerpt: 当系统里连一个灯光设备节点都枚举不出来时，问题其实在 EC 和 BIOS，而不在 Armoury Crate。
tags: [硬件, Windows, 排查]
draft: false
---

键盘背光不亮，第一反应是重装 Armoury Crate。我重装了两遍，又清了一遍残留服务，灯还是黑的。

后来才想明白：**软件是发号施令的，前提是硬件得先报到。** 设备节点都不存在，装多少遍软件都没用。

## 一次能分清层次的测试

大多数笔记本的键盘背光有两条独立通路：

| 通路 | 经过 | 依赖 |
| --- | --- | --- |
| Fn 组合键（如 `Fn + F7`） | 键盘扫描 → EC → 直接驱动 | 只要 EC 活着就行 |
| 灯效软件 | 应用 → WMI/驱动 → EC | 需要服务、驱动、设备节点全在 |

所以按一次 Fn 键就能定位问题：

- **Fn 能点亮** → 硬件和 EC 正常，问题在软件/驱动层
- **Fn 也点不亮** → 问题在 EC 或 BIOS，重装软件是白费功夫

我这次是后者。方向一下就清楚了。

## 确认"设备到底在不在"

PowerShell 一行：

```powershell
Get-PnpDevice | Where-Object { $_.FriendlyName -match 'ASUS|Aura|ATK|HID' } |
  Format-Table Status, Class, FriendlyName, InstanceId -AutoSize
```

正常应该能看到 `ASUS System Control Interface v3`（Class = System）之类的节点。如果一条都没有，或者 Status 是 `Error`/`Unknown`，那就不是配置问题了。

再查有没有报错的设备（含隐藏的）：

```powershell
pnputil /enum-devices /problem
```

设备管理器里记得打开 **查看 → 显示隐藏的设备**。灰色图标的残留设备往往是上一次驱动没卸干净的证据。

对应的服务也顺手看一眼：

```powershell
Get-Service | Where-Object { $_.Name -match 'asus|armoury|ATK' } |
  Format-Table Status, StartType, Name -AutoSize
```

## EC 卡死：最常见也最容易被忽略

EC（Embedded Controller）是主板上那颗管键盘、风扇、电池、指示灯的小单片机。它有自己的固件，**不随 Windows 重启而复位**——尤其是开了快速启动的时候。

### 先关掉快速启动

快速启动本质是"内核休眠"，EC 状态会被一起带到下一次开机。

```
控制面板 → 电源选项 → 选择电源按钮的功能 → 更改当前不可用的设置
→ 取消勾选"启用快速启动"
```

或者直接：

```powershell
powercfg /h off
```

（这会同时禁用休眠，`hiberfil.sys` 也能省出几个 G。想留着休眠就只关快速启动。）

### 再做一次 EC 复位

不同厂商叫法不一样，动作是一样的——**彻底断电，把 EC 的电荷放干净**：

1. 关机（不是重启）
2. 拔掉电源适配器
3. 能拆电池就拆，不能拆就跳过
4. **按住电源键 40–60 秒**
5. 装回电池，插电，开机

笔记本这一套做完，键盘背光恢复的概率相当高。台式机则是拔电源线、按电源键放电，或者主板上找 `CLR_CMOS` / `EC_RST` 跳线。

## BIOS 里的开关

有些机型 BIOS 里有独立的灯效开关，位置五花八门：

- `Advanced → ASUS Aura / Lighting Control`
- `Advanced → When system is in sleep/hibernate/shutdown` （这条只管关机后要不要亮）
- 有些游戏本是 `Advanced → Keyboard Backlight`

**BIOS 关了，操作系统层面任何软件都点不亮**，因为 EC 根本不接指令。进 BIOS 确认一下，顺便看看有没有待更新的版本——灯光相关的 EC/BIOS 更新在 changelog 里经常写成 "Improve lighting stability"。

> 刷 BIOS 有风险，但笔记本厂商的 EZ Flash / WinFlash 流程已经很成熟。电量插着、别断电，就行。

## 如果 EC 和 BIOS 都正常

这时候才轮到软件层：

```powershell
# 完全卸载（用官方卸载工具，别只用"添加或删除程序"）
# Armoury Crate Uninstall Tool 会清掉 WMI provider 和残留驱动

# 然后确认服务能起来
Start-Service 'asComSvc' -ErrorAction SilentlyContinue
Get-Service | ? Name -match 'asus|armoury' | ft Status,Name
```

以及一个反直觉的点：**先别装灯效软件**。装好芯片组驱动和 ATK/热键驱动，重启，看 Fn 能不能控灯。能控说明底层通了，这时候再装灯效软件，它才只是"加个 GUI"。顺序反过来就容易把底层问题误判成软件问题。

## 排查顺序，从上到下

```
① Fn 组合键测试         → 分清软件层 / 硬件层
② Get-PnpDevice         → 设备节点在不在
③ 关快速启动 + EC 复位   → 解决绝大多数"莫名其妙"
④ 进 BIOS 看开关        → 解决"怎么都点不亮"
⑤ 芯片组 / ATK 驱动      → 让设备正常报到
⑥ 最后才是灯效软件       → 它只是发号施令的人
```

我一开始直接从第 ⑥ 步动手，所以折腾了两个小时。

---

一句话总结：**灯不亮的时候，先问"谁在管这盏灯"，而不是"哪个软件该负责点亮它"。**
