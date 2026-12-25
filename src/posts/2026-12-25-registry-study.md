---
title: 注册表学习
date: 2026-12-25
excerpt: 调用注册表，修改软硬件的设置：母项中包含子项，其中子项中的 run 可以管理开机自启动。
tags: [Windows, 学习]
draft: false
---

调用注册表，修改软硬件的设置，母项中包含子项，其中子项中的 `run` 可以管理开机自启动：

- `HKEY_CURRENT_USER\Software\Microsoft\Windows\CurrentVersion\Run`
- `HKEY_LOCAL_MACHINE\SOFTWARE\Microsoft\Windows\CurrentVersion\Run`

就是这个。
