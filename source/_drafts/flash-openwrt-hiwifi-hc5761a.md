---
title: 极路由 HC5761A 刷 OpenWrt
description: 记录极路由 HiWiFi HC5761A（MT7628AN）从原厂固件直刷 OpenWrt 23.05.5 的实测过程，涵盖 MTD 分区备份、固件校验、LuCI 验证，以及在 Mac 上排查双网卡同网段导致的旁路由访问问题。
date: 2026-12-13
categories: Devops
tags: [openwrt, 极路由, HC5761A, 刷机]
cover: /images/flash-openwrt-hiwifi-hc5761a/router-firmware-guide-thumb.jpg
---

家里翻出来一台吃灰的极路由，翻过来一看型号，HC5761A，带 A 的。你要知道，刷机有时是会上瘾的，所以。不犹豫，继续刷。

这个 A 很关键。我之前那台 HC5761 是 MT7620A，这台 A 是 MT7628AN，芯片不一样，固件不能混刷，刷错就是砖。之前写过一篇[极路由hc5761刷openwrt](https://wenzizone.com/202401/flash-openwrt-hiwifi-hc5761)，那是给不带 A 的。这篇是 A 的实战记录，2026 年 12 月 13 号上午刚刷完，过程里踩的坑都记下来了。

![极路由 HC5761A 刷写 OpenWrt 流程图](/images/flash-openwrt-hiwifi-hc5761a/router-firmware-guide.png)

## 准备

固件用官方 OpenWrt 23.05.5，目标平台 ramips/mt76x8，文件名里必须有 `hc5761a`：

- `openwrt-23.05.5-ramips-mt76x8-hiwifi_hc5761a-squashfs-sysupgrade.bin`
- SHA256：`110e123891c0b1990af2d2362cfbbd7225f149a302be1098e8fc6266a7424bb0`

我当时还下了一个 initramfs，想着按老路子先刷临时系统再落盘。后来实际没用上，原因后面说。官方下载站当时 503，我是从中科大镜像下的，哈希对得上就行，来源不重要。

另外准备一根网线，刷机全程有线，别用 Wi-Fi。

我把路由器恢复出厂、网线连好之后，让 MuMu[[Meta 出品的个人 AI 助理，叫 Muse](https://muse.ai)] 连进后台检查了一遍：型号 HC5761A，页脚系统版本 1.3.5.18462s，管理地址 192.168.199.1。初始密码是空的，以前设过密码的，管理密码一般和 Wi-Fi 密码相同。

## 原厂界面刷不了

我先看了系统设置里的路由器固件升级，只有在线检测，显示已经是最新版本，没有本地上传固件的入口。原厂网页直接刷这条路走不通。

开发者模式也不在后台菜单里，它在云插件市场，要联网开通再安装。极路由云服务停了好几年了，这条路也不靠谱。

SSH 默认也是关的，22 和 1022 端口都是 Connection refused。机器活着，就是端口没开。

## 用 local-ssh 接口把 SSH 打开

好在我之前收藏过一个仓库，[hiwifi-ssh-launcher](https://github.com/wenzizone/hiwifi-ssh-launcher)，走的是路由器本地的 local-ssh 接口，不用云端。原理不复杂：

1. 访问 `/cgi-bin/turbo/proxy/router_info` 拿 UUID
2. 访问 `/local-ssh/api?method=get` 拿 local_token，base64 解开是 MAC、ssh、毫秒时间戳、二进制签名四段
3. 时间戳加 1，拼前三段，用 SHA1(UUID) 作 key 做 HMAC-SHA1，base64 得到 cloud_token
4. 访问 `/local-ssh/api?method=valid&data=<cloud_token>` 验证，SSH 就临时打开了

原仓库是 Go 写的，我让 AI 翻成了 Python 版，踩了三个坑，记一下：

第一，Go 的 JSON 解析不分大小写，Python 分。响应字段是小写的 `data` 和 `uuid`，脚本按 `Data`、`Uuid` 取直接 KeyError。

第二，local_token 解码后第四段是二进制签名，Python 按 utf-8 解码会炸。Go 是按字节切的，Python 也得按字节切，只取前三段。

第三，valid 接口返回 HTTP 500，我以为失败了，其实 SSH 已经打开了。500 是假象，别被它骗。顺带 cloud_token 要完整 URL 编码，`=` 也得编码。

SSH 开了之后连的时候还有一关：这是老 dropbear，Mac 默认算法不接受，报 no matching key exchange method。加上兼容参数就行：

```bash
ssh -oKexAlgorithms=+diffie-hellman-group14-sha1 -oHostKeyAlgorithms=+ssh-rsa -oPubkeyAcceptedAlgorithms=+ssh-rsa root@192.168.199.1
```

密码是管理页密码。进去是 BusyBox v1.22.1，内核 3.10.49，2017 年的老系统了。
```
Warning: Permanently added '192.168.199.1' (RSA) to the list of known hosts.
root@192.168.199.1's password:


BusyBox v1.22.1 (2017-06-06 03:13:09 CST) built-in shell (ash)
Enter 'help' for a list of built-in commands.

***********************************************************
              __  __  _              _   ____  _   TM
             / / / / (_) _      __  (_) / __/ (_)
            / /_/ / / / | | /| / / / / / /_  / /
           / __  / / /  | |/ |/ / / / / __/ / /
          /_/ /_/ /_/   |__/|__/ /_/ /_/   /_/
                  http://www.hiwifi.com/
***********************************************************
root@Hiwifi:~#
```

python脚本我会放在文末尾。

## 先备份，再看分区

刷之前先把原厂分区全备份出来，救砖和刷回原厂都靠它。路由器上跑：

```bash
cd /tmp && for i in 0 1 2 3 4 5 6; do dd if=/dev/mtd$i of=/tmp/mtd$i.bin; done
```

再从 Mac 拉回来：

```bash
mkdir -p ~/hc5761a-backup
scp -O -oKexAlgorithms=+diffie-hellman-group14-sha1 -oHostKeyAlgorithms=+ssh-rsa 'root@192.168.199.1:/tmp/mtd*.bin' ~/hc5761a-backup/
```

注意 scp 要加 `-O`，路由器上没有 sftp-server。备份别放 Mac 的 /tmp，重启就没了，挪到家目录存好。这几个文件里 mtd2 Factory 最金贵，无线校准数据和 MAC 在里面，丢了 Wi-Fi 就废了。mtd0 是 u-boot，mtd6 是整个原厂固件。

分区表是这样：

```
mtd0: 00030000 "u-boot"
mtd1: 00010000 "hw_panic"
mtd2: 00010000 "Factory"
mtd3: 00020000 "oem"
mtd4: 00010000 "bdinfo"
mtd5: 00010000 "backup"
mtd6: 00f70000 "firmware"
mtd7: 00120000 "kernel"
mtd8: 00e50000 "rootfs"
mtd9: 00370000 "rootfs_data"
```

mtd7 到 mtd9 是 firmware 分区内部再分出来的 kernel、rootfs 和 rootfs_data，备份 mtd6 就把它们全包含了，所以备份到 mtd6 就够。

这台 HC5761A 的 firmware 分区约 15.44 MiB，镜像约 5.81 MiB。我在原厂固件 1.3.5.18462s 上把上面这份镜像直接写入 firmware，重启后成功进了 OpenWrt，全程没用到 initramfs。

## 开刷

把固件传到路由器：

```bash
scp -O -oKexAlgorithms=+diffie-hellman-group14-sha1 -oHostKeyAlgorithms=+ssh-rsa openwrt-23.05.5-ramips-mt76x8-hiwifi_hc5761a-squashfs-sysupgrade.bin root@192.168.199.1:/tmp/firmware.bin
```

传完校验。原厂系统没有 sha256sum，用 md5sum：

```bash
md5sum /tmp/firmware.bin; ls -l /tmp/firmware.bin
```

我这份的 MD5 是 `75e5f927523da432115e3157a2bbaccd`，字节数 6095151。对上了再刷，对不上千万别刷。

写入过程中别断电、别拔线。

```bash
mtd -r write /tmp/firmware.bin firmware
```

输出是 Unlocking 之后逐块擦写，`[e:0] [w0]` 一路走到 `[e:93] [w:93]`，然后 Rebooting 自动重启。

![mtd 写入固件](/images/flash-openwrt-hiwifi-hc5761a/mtd-write-terminal.png)

随后 SSH 连接断开。等路由器重新启动后，我再进 LuCI 核对型号和系统版本。

## 刷完验证

重启后地址变成 OpenWrt 默认的 192.168.1.1，root 空密码。当时 HC5761A 用网线直连 Mac 的 USB 网卡。我打开 `192.168.1.1`，在 LuCI 里看到型号是 `HiWiFi HC5761A`，才把它的 LAN 地址改成 `192.168.1.253`，避开家里的主路由 `.1` 和旁路由 `.254`。

进 LuCI 确认：型号 HiWiFi HC5761A，MT7628AN，OpenWrt 23.05.5，内核 5.15.167，两个无线电 MT7628 和 MT7610E 都是禁用状态。刷机成功。

![LuCI Status 总览](/images/flash-openwrt-hiwifi-hc5761a/001-status-overview.png)

中间有个小插曲：直连刷机时，Mac 的 Wi-Fi 和 USB 网卡同时在 192.168.1.x 网段，Mac 分不清 .253 该走哪张卡，ping 一直超时。加主机路由试过，没生效。最后的解法是 USB 网卡只设手动 IP 192.168.1.100、不设网关和 DNS——设了网关会抢默认路由，整个网络就断了——然后绑网卡访问路由器：

```bash
sudo ping -b en7 -S 192.168.1.100 -c 3 192.168.1.253
ssh -b 192.168.1.100 root@192.168.1.253
scp -O -o BindAddress=192.168.1.100 firmware.bin root@192.168.1.253:/tmp/
```

en7 换成你自己的网卡名。

## 旁路由基础配置

刷完先把旁路由的基础配置做了：LAN 改成 192.168.1.253/24，网关和 DNS 指主路由 192.168.1.1，DHCP 关闭，两个 Wi-Fi 无线电禁用。

这里又踩了一个坑：直连 Mac 的时候在 LuCI 里改网关，Save & Apply 后确认请求回不来，触发回滚等待，.253 直接失联，断电重启也不通。后来把路由器接入家庭网络才恢复，检查发现三项改动全回滚了，一个没生效。

最后是 SSH 进去用 UCI 改的，执行时 LAN 已经是 .253：

```bash
uci set dhcp.lan.ignore='1'
uci set network.lan.gateway='192.168.1.1'
uci set network.lan.dns='192.168.1.1'
uci commit dhcp; uci commit network
/etc/init.d/dnsmasq restart; /etc/init.d/network reload
```

这次我改用 SSH 提交了这三项配置，重新连上后确认都生效了。

![lan 接口配置](/images/flash-openwrt-hiwifi-hc5761a/005-lan-edit.png)

![Wireless 两个无线电已禁用](/images/flash-openwrt-hiwifi-hc5761a/003-wireless.png)

原厂分区备份已经存在 Mac 上，留作以后恢复用。WireGuard 配置参考上一篇[16MB 闪存的老路由器，还能拿来做旁路由吗？](https://wenzizone.com/202612/hc5761-proton-bypass-router)，那篇讲的是 HC5761 上 Proton WireGuard 加智能分流的完整配置，这台 A 的思路一样。

<span style="color: #d32f2f;">这里有个小Tips分享给大家。所有可以在UI[浏览器]中执行的操作都可以交给Mumu哟。</span>

## 附录

### 附录 A：Hiwifi ssh launcher 脚本

```python
#!/usr/bin/env python3
# Local reimplementation of wenzizone/hiwifi-ssh-launcher logic (main.go)
import base64, hashlib, hmac, json, sys, time, urllib.request, urllib.parse

addr = sys.argv[1] if len(sys.argv) > 1 else "192.168.199.1"

def get(path):
    url = f"http://{addr}{path}".replace("+", "%2B")
    try:
        with urllib.request.urlopen(url, timeout=10) as r:
            body = r.read().decode()
    except urllib.error.HTTPError as e:
        print("HTTP", e.code, e.read().decode(errors="replace")[:500])
        raise
    print("响应:", body[:500])
    if "系统忙" in body:
        raise RuntimeError("系统忙，请稍后重试")
    d = json.loads(body)
    def norm(o):
        return {k.lower(): norm(v) for k, v in o.items()} if isinstance(o, dict) else o
    return norm(d)

for attempt in range(11):
    try:
        if attempt:
            print(f"第{attempt}次重试"); time.sleep(10)
        uuid = get("/cgi-bin/turbo/proxy/router_info")["data"]["uuid"]
        print("UUID:", uuid)
        local_token = get("/local-ssh/api?method=get")["data"]
        print("local_token:", local_token)
        parts = base64.b64decode(local_token).split(b",")
        parts = [p.decode() for p in parts[:3]]
        parts[2] = str(int(parts[2]) + 1)
        msg = ",".join(parts[:3]).encode()
        key = hashlib.sha1(uuid.encode()).digest()
        cloud_token = base64.b64encode(hmac.new(key, msg, hashlib.sha1).digest()).decode()
        print("cloud_token:", cloud_token)
        data = get(f"/local-ssh/api?method=valid&data={urllib.parse.quote(cloud_token, safe='')}")["data"]
        print(data)
        if "Success: ssh port is " in data:
            port = data.replace("Success: ssh port is ", "").strip()
            print(f"\nSSH 已打开，端口 {port}，有效期5分钟，立刻连接：")
            print(f"ssh -p {port} root@{addr}")
            break
    except Exception as e:
        print("出错:", e)
else:
    print("失败，检查 IP 和路由器状态")
```

