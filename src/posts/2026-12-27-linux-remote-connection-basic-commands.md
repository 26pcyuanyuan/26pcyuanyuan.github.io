---
title: Linux 远程连接入门：ssh、ip addr 与开关机命令
date: 2026-12-27
excerpt: 整理 Linux 远程连接的基本流程：查看 IP、使用 ssh 登录、确认主机指纹，以及退出、重启和关机命令。
tags: [Linux, SSH, 学习笔记]
slug: linux-remote-connection-basic-commands
draft: false
---

## 登录前的准备

Linux 里 `root` 是超级用户，登录后提示符常见为 `root@主机名:~#`；普通用户提示符通常是 `$`。使用哪种账号取决于服务器配置：不少云服务器默认提供普通用户（通过 `sudo` 提权），也可能允许 `root` 登录。

连接前先确认两件事：要连的是哪台机器，以及它的 IP 地址。

## 查看 IP 地址：`ip addr`

在目标 Linux 机器上执行：

```bash
ip addr
```

也可以写成 `ip a`。Shell 用空白分隔命令和参数，连续敲多个空格与一个空格等效，但命令拼写不能错。

输出中找 `inet` 后面的 IPv4 地址，例如：

```text
inet 192.168.1.100/24 ...
```

- `127.0.0.1` 是本机回环地址，不是远程连接要填的地址。
- 云服务器通常有内网 IP 和公网 IP：内网 IP 供同网络内访问，从外网连接要用公网 IP（以云控制台显示为准）。

## 使用 ssh 连接

在另一台电脑的终端里运行：

```bash
ssh 用户名@服务器IP
```

例如：

```bash
ssh root@192.168.1.100
```

首次连接一台新主机时，会看到类似这样的询问：

```text
Are you sure you want to continue connecting (yes/no/[fingerprint])?
```

确认主机无误后输入完整的 `yes` 并回车，而不是只输入 `y`。之后主机会被加入 `known_hosts`，再按提示输入密码或使用密钥。如果选择 `no`，这次连接会取消。

### 用 Xshell 连接时

Xshell 是一个 SSH 客户端。新建会话时填服务器的 IP、端口（默认 22）和用户名。注意区分：

- 要填的是 Linux 服务器的地址，不是本机 Windows 的 `ipconfig` 结果；
- 局域网 IP 和云服务器公网 IP 的用途不同；
- 一个窗口对应一台主机，别把命令敲到错误的会话里。

## 退出与断开

- `logout`：退出当前的登录 shell。
- `exit`：退出当前 shell；在 SSH 会话里通常就是断开连接，效果和 `Ctrl+D` 类似。

如果只是进入了某个子 shell，`exit` 可能先退回上一层，并不等于一定断开了 SSH。

## 重启和关机

需要具备相应权限；普通用户要在命令前加 `sudo`。

```bash
reboot          # 重启
shutdown -h now # 立即关机
```

`shutdown -r now` 也能重启。远程服务器执行重启或关机后，SSH 会马上断开；关机后通常要到云控制台或现场重新开机，操作前先确认没有其他人正在使用。
