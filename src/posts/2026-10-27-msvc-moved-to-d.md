---
title: MSVC 被挪到 D 盘之后
date: 2026-10-27
excerpt: vswhere 找不到实例，vcvars64.bat 全线失效；最后我用一个 12 行的 bat 把环境手工拼了回来。
tags: [C++, Windows, 工具链]
cover: /assets/p2.jpg
draft: false
---

C 盘红了，就把 Visual Studio 整个目录剪切到了 D 盘。然后 `cl` 不认识了，CMake 找不到编译器，`vswhere` 返回空。

剪切完那一刻，事情就开始了。

## 为什么不能直接剪切

Visual Studio 不是一个绿色软件。安装器在三个地方留了记录：

1. **注册表** `HKLM\SOFTWARE\WOW6432Node\Microsoft\VisualStudio\Setup` —— 记录安装根路径
2. **`%ProgramData%\Microsoft\VisualStudio\Packages`** —— 安装器的包缓存
3. **各组件自己的绝对路径** —— MSBuild、Windows SDK、VC Tools 的 props 文件里写死了路径

`vswhere.exe`（在 `%ProgramFiles(x86)%\Microsoft Visual Studio\Installer\`）读的就是注册表。目录一挪，它扫出来的 `installationPath` 还指向已经不存在的 C 盘位置，于是所有依赖它的工具集体失明。

## 正确的挪法

VS 2022 的安装器**自带移动功能**，别自己动手：

```
Visual Studio Installer → 对应版本 → 更多(⋯) → 移动
```

它会重新写注册表、搬包缓存、修所有 props 文件。如果你的版本没有这个菜单项，那就只能卸载重装到 D 盘——比事后修补省事得多。

已经剪切了的话，先试试：

```
Visual Studio Installer → 修改 → 修复
```

修复会按注册表里的路径重建，如果路径已经错了，它会提示找不到实例。这时候就得先把注册表里的路径改对，或者干脆走手工路线。

## 手工路线：把环境自己拼回来

`vcvars64.bat` 干的活其实很简单——设四个环境变量。搞清 MSVC 的目录布局，就能自己写：

```
D:\VS\
├─ VC\Tools\MSVC\14.42.34433\      ← 版本号会变，取最新那个
│  ├─ bin\Hostx64\x64\cl.exe
│  ├─ include\
│  └─ lib\x64\
└─ ...

C:\Program Files (x86)\Windows Kits\10\
├─ Include\10.0.26100.0\{ucrt,um,shared,winrt}
└─ Lib\10.0.26100.0\{ucrt,um}\x64
```

于是有了这个 12 行的 bat：

```bat
@echo off
set "VS=D:\VS"
set "MSVC_VER=14.42.34433"
set "SDK=C:\Program Files (x86)\Windows Kits\10"
set "SDK_VER=10.0.26100.0"

set "PATH=%VS%\VC\Tools\MSVC\%MSVC_VER%\bin\Hostx64\x64;%SDK%\bin\%SDK_VER%\x64;%PATH%"
set "INCLUDE=%VS%\VC\Tools\MSVC\%MSVC_VER%\include;%SDK%\Include\%SDK_VER%\ucrt;%SDK%\Include\%SDK_VER%\um;%SDK%\Include\%SDK_VER%\shared;%SDK%\Include\%SDK_VER%\winrt"
set "LIB=%VS%\VC\Tools\MSVC\%MSVC_VER%\lib\x64;%SDK%\Lib\%SDK_VER%\ucrt\x64;%SDK%\Lib\%SDK_VER%\um\x64"

cl 2>&1 | findstr /C:"Version" && echo [ok] MSVC x64 环境就绪
```

版本号不要手抄，用这两行现取：

```bat
for /f "delims=" %%v in ('dir /b /ad /o-n "%VS%\VC\Tools\MSVC"') do set "MSVC_VER=%%v"
for /f "delims=" %%v in ('dir /b /ad /o-n "%SDK%\Include\10.*"') do set "SDK_VER=%%v"
```

`/o-n` 是按名字倒序，第一个就是最新版。

## 让 CMake 也认

CMake 不走环境变量，它走 `vswhere`。两条路：

**一，直接指定生成器和工具集路径**

```bash
cmake -B build -G Ninja \
  -DCMAKE_C_COMPILER=D:/VS/VC/Tools/MSVC/14.42.34433/bin/Hostx64/x64/cl.exe \
  -DCMAKE_CXX_COMPILER=D:/VS/VC/Tools/MSVC/14.42.34433/bin/Hostx64/x64/cl.exe
```

用 Ninja 而不是 `Visual Studio 17 2022`，因为后者仍然要查注册表。

**二，在已经跑过 vcvars 的终端里配置**

```bash
call setenv.bat
cmake -B build -G Ninja
```

CMake 会从 `CC`/`CXX` 或者当前环境里把 `cl.exe` 摸出来。这条路更省事。

## 一个坑：MSBuild 的 props

即使 `cl` 能跑了，用 `.vcxproj` 构建还是会炸，报：

```
error MSB4019: 未找到导入的项目"...\Microsoft.Cpp.Default.props"
```

因为 `Microsoft.Cpp.Default.props` 的路径是从注册表 `VCTargetsPath` 读的。补上：

```bat
set "VCTargetsPath=%VS%\MSBuild\Microsoft\VC\v170\"
```

到这一步，命令行编译、Ninja、MSBuild 三条路都通了。

## 教训

> 装在大目录里的开发工具，几乎都不是自包含的。剪切等于卸载。

省下来的 C 盘空间，不值得花两个小时去拼环境变量。下次要么一开始就装 D 盘，要么用安装器的移动功能。

真要临时救急，那个 12 行的 bat 值得留在工具箱里——它同时也是一份"MSVC 环境到底由什么构成"的说明书。
