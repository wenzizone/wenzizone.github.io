---
title: 16MB 闪存的老路由器，还能拿来做旁路由吗？
date: 2026-12-28
tags: [openwrt, 极路由, hc5761, WireGuard, 旁路由]
categories: Devops
cover: /images/hc5761-proton-bypass-router/hc5761-proton-bypass-router.png
description: 记录极路由 HC5761 搭配 OpenWrt、Proton WireGuard 和 pbr 实现 IPv4 域名分流的过程，以及 DNS、手机 IPv6 和出口验证中的排障经历。
---

前阵子，我在手机上试了试 Proton VPN 的免费版。没想到能用，速度也还不错。

后来逛 Proton 后台，看到还能下载 WireGuard 配置，我就动了心思。要是把它配到路由器上，家里的手机和电脑不就都能用了？再做个域名分流，平时上国内网站照常直连，命中规则的流量才走隧道。

![Proton VPN 的 WireGuard 配置页面，Router 选项在平台列表最右侧](/images/hc5761-proton-bypass-router/proton-wireguard-platform.jpg)

*给 HC5761 下载配置时，在 Select platform 这一栏选最右边的 Router。截图里的 Android 是切换前的状态。*

有了这个念头，我就上网找了一圈，最后觉得 NanoPi R3S 可能最合适。可一想到要花 300 大洋买台旁路由，又有点舍不得。

好在想起家里还有一台曾经刷过OpenWrt的极路由 HC5761，一直被我扔在柜子里吃灰。既然硬件现成，何必再花冤枉钱买新的？于是就跟AI探讨了一下。

盘算下来，家里宽带也就 300M，平时也用不着把家里所有设备都接到旁路由上。就我在手机上用 Proton 免费版的体验，单拿这台老家伙跑 VPN，百兆应该够了。

剩下的就看那 16MB 闪存能不能装下我需要的几个软件包了。

我决定先拿它试试，实在跑不起来，再买 NanoPi R3S 也不迟。

真别说，最后真让我搞成了。这趟折腾还是值得，不仅省了300大洋。国内国外网站丝滑切换，一点都不卡顿。

![极路由 HC5761 改造总览：OpenWrt 旁路由与 WireGuard 域名分流](/images/hc5761-proton-bypass-router/hc5761-proton-bypass-router.png)

## 家里网络现在长这样

我拿手机试分流的时候，连的还是家里原来那个 Wi-Fi，只把 IPv4 网关和 DNS 从 `192.168.1.1` 改成了 `192.168.1.254`。

`.1` 是家里的主路由，照旧负责拨号、分配地址。`.254` 就是放在配电箱里的 HC5761，跟手机、电脑在同一个局域网里。它自己上网也得靠主路由，所以网关和 DNS 都填 `.1`。至于 DHCP 和 Wi-Fi，家里已经有了，我就把 HC5761 上的这两项都关了。

这是典型的旁路由改法，而且折腾起来放心。万一哪儿配错了，手机上把这两个地址改回来就行，家里其他人该怎么上网还怎么上网。

当然，这只限于我在手机上改 IPv4 设置。后来为了弄清楚手机为什么打不开 YouTube，我还动了一回主路由的 IPv6 设置，那次就影响到全家了。

顺着图里的虚线看，手机发给旁路由的数据，经过 WireGuard 加密后，还是得从家里的主路由出去。

```mermaid
flowchart TD
    test["参与分流的手机和电脑<br/>网关和 DNS 指向 .254"]
    other["其他设备<br/>网关指向 .1"]
    side["极路由 HC5761 · 旁路由<br/>192.168.1.254<br/>dnsmasq + pbr"]
    main["主路由 · 拨号和 DHCP<br/>192.168.1.1"]
    vpn["Proton VPN 节点"]
    site["目标网站"]

    test --> side
    other --> main
    side -->|未命中，直接转发| main
    side -.->|命中，WireGuard 加密| main
    main -->|直连| site
    main -.->|转发加密流量| vpn
    vpn --> site
```

<div class="mermaid-fallback">
  <img src="/images/hc5761-proton-bypass-router/network-topology.svg" alt="HC5761 旁路由的 IPv4 直连和 WireGuard 分流路径" width="522" height="784">
</div>

我一开始觉得「按域名分流」这几个字挺直白，真配起来才发现，中间还隔着一步。手机问的是「这个域名对应哪个 IP」，等它拿到地址、开始连接时，pbr 看到的已经是目的 IP 了。

这两步怎么接起来？我让旁路由上的 dnsmasq 把命中规则的 IPv4 地址记在一个 nft 集合里。pbr 查一下目的 IP 在不在这个集合里，就知道该走哪条路了。

这样一来，两个域名要是共用一个 IP，pbr 就分不清了。浏览器要是自己找别的 DNS 解析，dnsmasq 连这次查询都看不到，集合里也可能少了这个地址。

我刷的是官方 OpenWrt 23.05.5，内核版本 5.15.167。**23.05 系列已经结束安全维护**，我把版本号写在这里，方便对照当时的配置和输出。准备长期使用的话，建议先查清楚设备支持哪些仍在维护的版本、闪存是否够用，以及从现有版本升级需要哪些步骤。[OpenWrt 23.05 系列结束维护公告](https://lists.openwrt.org/pipermail/openwrt-announce/2026-December/000091.html)

分流用到了 pbr 1.1.6-22、dnsmasq-full 和 GFWList。Proton 免费版当时只有一个连接名额，我还想在手机上用 App，就给路由器单独注册了个免费账号。

## 换了几个软件源，最后还是重刷了系统

HC5761 上原来那套系统是别人基于 OpenWrt 18.06 改的，版本号 R22.2.2。我一开始想得挺简单，换个软件源，把 WireGuard 装上不就完了，结果卡了半天。

先是空间不够。旧系统装了一堆我根本用不上的东西，什么 SSR、xray、frp，全在里面，剩下的闪存只有 924KB，WireGuard 加 pbr 根本塞不进去。

再就是内核对不上。旧系统内核是 5.4.175，能找到的源里配的是 4.14 的包。像 `kmod-wireguard` 这种内核模块，版本和 vermagic 哈希差一点都装不上，这不是换个源能解决的。官方源、中科大、清华、官方归档我都试了一遍，要么拉不到，要么拉到了也装不上，最后又恢复回原来的配置，白忙活。

最后还是决定重刷官方 OpenWrt，英文就英文吧。下载好 23.05.5 的 sysupgrade 镜像，核对过 SHA256，我把旧配置备份到 Mac 上，文件只有 160KB 左右。考虑到 18.06 和 23.05 之间的版本跨度，备份只留作参考。刷机时我取消了「保留配置」，准备从头配一遍。

刷完先别急着把它接回主路由。OpenWrt 的默认地址是 `192.168.1.1`，刚好和我家的主路由撞了。我先用网线把 HC5761 直连电脑，改好 LAN 地址才把它接回去。

## 把 HC5761 接入家里的局域网

我把 LAN 地址固定为 `192.168.1.254/24`，网关和 DNS 都填 `192.168.1.1`，然后关掉 DHCP 和 Wi-Fi。

接着在 LuCI 的防火墙设置里建了一个 `vpn` 区域，打开 Masquerading，允许从 `lan` 转发到 `vpn`。这个区域留给后面要建的 WireGuard 接口。

此时还没有设备通过旁路由上网。我先确认能从电脑打开 `192.168.1.254` 的管理页，再从 HC5761 上分别 ping 主路由和外网。要是刚接上它，家里的其他设备就断网了，先检查有没有 IP 冲突，以及 HC5761 的 DHCP 是否还开着。

![Status 总览](/images/hc5761-proton-bypass-router/01-status-overview.png)

*基础配置完成后的 Status 页：固件是官方 OpenWrt 23.05.5，地址已经是 192.168.1.254，两个 Wi-Fi 也都是关着的。*

## 16MB 闪存，能装下多少东西？

SSH 连上路由器，先把要用的几个包装上。官方源在我家时好时坏，经常下不来，换成中科大的镜像就顺利多了。

```bash
# 在 HC5761 上
sed -i 's|https://downloads.openwrt.org|https://mirrors.ustc.edu.cn/openwrt|g' /etc/opkg/distfeeds.conf
opkg update
opkg install wireguard-tools luci-proto-wireguard pbr luci-app-pbr coreutils-base64
opkg remove dnsmasq
opkg install dnsmasq-full
```

这里面有个包我头一回就漏了，`coreutils-base64`。等到脚本要用 `base64 -d` 解码 GFWList 时，我才发现系统自带的版本用不了，回头又补装了一次。

最后两行把系统自带的 dnsmasq 换成了 `dnsmasq-full`，我装到的版本是 2.90-2。前面提到要把 IP 写进集合，靠的就是完整版里的 nftset 功能。换完我先试了下域名解析，确认家里设备还能正常上网。

装完再跑个 `df -h`，看看还剩多少空间。要是又只剩几百 KB，就得先腾点地方了。

## 挑一个能连上的 WireGuard 节点

这下终于用上了当初在 Proton 后台看到的 WireGuard 配置。我选了 Router，用免费账号下载了一份 WireGuard 配置。文末放了 Proton 的路由器配置说明。

照着下载的配置，我在 LuCI 里新建了一个 WireGuard 接口，取名 `wgproton`。地址填 `10.2.0.2/32`，DNS 填 `10.2.0.1`，Keepalive 设成 25 秒。最后选的是美国的一个免费节点，下面的输出里我隐去了节点地址、端口和公钥。

![Interfaces](/images/hc5761-proton-bypass-router/02-interfaces.png)

*wgproton 建好之后，Interfaces 里能看到它和 lan 并排在列表里，地址是 10.2.0.2/32。*

前面留了个 `vpn` 区域，这会儿正好用上。我把 `wgproton` 加进去，再用 `uci show firewall` 看了一眼。

```text
firewall.@zone[2].masq='1'
firewall.@zone[2].network='wgproton'
firewall.@forwarding[1].src='lan'
firewall.@forwarding[1].dest='vpn'
```

`zone[2]` 里能看到 `wgproton`，地址伪装也开着，最后两行是从 `lan` 到 `vpn` 的转发。

Peer 的 Allowed IPs 虽然填了 `0.0.0.0/0`，但我**没勾 `Route Allowed IPs`**。这样家里的主路由仍是默认出口，哪些连接进隧道，留给 pbr 来选。

头两个美国免费节点我怎么试都握不上手，接收流量一直是 0。换了个节点，马上就通了。至于是那两个节点有问题，还是当时我家到它们的线路不通，我没再追。

换节点时还碰到一件怪事。LuCI 明明提示保存了，回头一查 UCI，原来的值没变，反倒多了几个空 Peer。后来我索性直接用 UCI 改，改完提交再重新加载网络。

```bash
# 在 HC5761 上
uci commit network
/etc/init.d/network reload
wg show wgproton
```

再跑一次 `wg show`，这回有了最近一次握手的时间，收发流量也都在涨。

```text
interface: wgproton
  public key: <接口公钥占位>
  listening port: 33227

peer: <Peer 公钥占位>
  endpoint: <节点 Endpoint 占位>
  allowed ips: 0.0.0.0/0
  latest handshake: 42 seconds ago
  transfer: 22.29 KiB received, 11.71 KiB sent
  persistent keepalive: every 25 seconds
```

![WireGuard 状态](/images/hc5761-proton-bypass-router/03-wireguard-status.png)

*在 LuCI 的 WireGuard 状态页也能看到最近一次握手和收发流量。*

我差点把 `42 seconds ago` 看成握手花了 42 秒。其实是说，上一次握手发生在 42 秒前。

如果这里一直显示 `Never`，我会先换个节点试试，再检查 Peer 的配置。等能握上手了，再配 pbr。

## pbr 一直在等 WAN 网关

我这台旁路由只接了 LAN 口，pbr 启动时却一直在等 WAN 网关。我在 HC5761 上改了两项设置。

```bash
# 在 HC5761 上
uci set pbr.config.procd_wan_interface='lan'
uci set pbr.config.resolver_set='dnsmasq.nftset'
uci commit pbr
```

第一项告诉 pbr 从 `lan` 找上游网关，第二项选 `dnsmasq.nftset`，用来把域名解析结果写进集合。

pbr 启动时，LuCI 里出现了红色的 `Setting up routing [✗]`。我以为整个配置都失败了，查过路由表和 nft 规则才发现，部分规则其实已经生效了。

我先看的是 `wgproton` 的策略路由表。我这台机器上是 257 号表，里面应该有一条 `default via 10.2.0.2 dev wgproton`。表号在别的机器上可能不同。即使有这条路由，流量能不能进去，还得看标记、接口和防火墙转发。

接下来我在 LuCI 的 Services → Policy Routing 里建了一条名为 `GitContent` 的策略，目标域名填 `raw.githubusercontent.com` 和 `githubusercontent.com`，出口选 `wgproton`。保存并启用后，我重启了一次 pbr。

我最初把顺序弄反了，刚建好接口就去查 `nft list sets`，怎么都找不到集合。直到 pbr 处理了这条指向 `wgproton` 的策略，集合才出现。

![pbr 策略](/images/hc5761-proton-bypass-router/04-pbr-policies.png)

*截图里只启用了 GitContent，两个域名都走 wgproton。页面上方还能看到当时的网关报错。*

重启后，pbr 显示 `running`，`nft list sets` 里多了个以 `pbr_wgproton_4_dst_ip_` 开头的集合，策略路由表里也有了刚才那条默认路由。

## 全走隧道能打开，按域名分流反倒不行了

我先让 Mac 的流量全部走隧道，打开 Google，没问题。

换成按域名分流，Google 就打不开了。域名倒是能解析出 IP，可拿着这个 IP 去连，怎么都连不上。

我在 Mac 上把同一个域名查了两遍，一次问家里的主路由，一次直接问 Proton 的 DNS。

当时 Mac 的网关已经指向 HC5761，旁路由也能通过隧道访问 `10.2.0.1`，第二条命令才有结果。后来我把这条路由写进了 UCI，具体配置放在下一节。

```bash
# 在 Mac 上（当时排障记录）
dig www.google.com @192.168.1.1
dig www.google.com @10.2.0.1
```

两边给了我两组不同的地址。用主路由查到的那组，连接要么超时，要么被重置。换成 `10.2.0.1` 返回的地址，同一个网站就能打开了。

光凭两次查询，还说不清第一组地址为什么连不上。对我来说，接下来该改哪儿倒是清楚了。既然这些网站要走隧道，干脆也让隧道里的 DNS 来解析。

这里我直接问 `10.2.0.1`，只想看看 Proton 会给我什么地址。等会儿要查 IP 有没有进集合，就得改问 `192.168.1.254`，让旁路由上的 dnsmasq 经手这次查询。

还有一次 `curl` 卡了好久，我以为隧道又断了。对照 `dig` 和 `wg show` 的结果才发现，那次 `curl` 先试了 IPv6。我当时没有可用的 IPv6 出口，等它超时回到 IPv4，网页就能打开了。

## 先手写几个域名，试试水

我先挑了几个常用域名，在 LuCI 的 DHCP and DNS 页面里把它们的 DNS 转发地址填成 `10.2.0.1`。生成的配置是这样的。

```text
/google.com/10.2.0.1
/google.com.hk/10.2.0.1
/youtube.com/10.2.0.1
/github.com/10.2.0.1
/raw.githubusercontent.com/10.2.0.1
/githubusercontent.com/10.2.0.1
```

![DNS Forwards](/images/hc5761-proton-bypass-router/05-dns-forwards.png)

*清理完之后，DNS Forwards 里最后只留下两个 GitHub 相关的域名，都转给 10.2.0.1 解析。*

我一开始以为，配好 DNS 转发，解析出来的 IP 就会自动进入集合。其实这里有两项配置，各管一步。

- `server=` 指定这个域名交给哪个 DNS 服务器解析。
- `nftset=` 指定解析出的 IP 要写进哪个集合。

上面只配了第一项，所以即使 `google.com` 能正常解析，集合里也未必有它的 IP。

还有个问题。让 dnsmasq 去问 `10.2.0.1`，旁路由自己得知道怎么去这个地址。用 `ip route add` 临时加的路由，重启一次就没了。为了省得每次都加，我把这条 `/32` 路由写进了 UCI。

```bash
# 在 HC5761 上
uci add network route
uci set network.@route[-1].interface='wgproton'
uci set network.@route[-1].target='10.2.0.1'
uci set network.@route[-1].netmask='255.255.255.255'
uci commit network
/etc/init.d/network reload
ip route get 10.2.0.1
```

`uci commit network` 只管保存，接下来的 reload 才让新路由生效。我主要看最后一条命令的输出。看到 `10.2.0.1 dev wgproton src 10.2.0.2`，就知道去 Proton DNS 的查询走对了。如果这里还显示主路由，得先把路由改过来。

重新加载网络之后，我还会检查 pbr 是否仍在运行、集合是否还在，以及 `wgproton` 的路由表里能否看到 `default via 10.2.0.2 dev wgproton`。如果这里已经变成了 `unreachable`，就得先处理路由问题。

试这个集合，我选了 `raw.githubusercontent.com`。它已经在 GitContent 里，省得再建一条策略。先在 Mac 上问 `.254` 要它的 A 记录，再到 HC5761 上找找，刚查到的 IPv4 地址在不在集合里。

```bash
# 在 Mac 上，只查 A 记录（现在可执行的验收步骤：问 .254，由 dnsmasq 转发给 10.2.0.1）
dig @192.168.1.254 raw.githubusercontent.com A +short

# 在 HC5761 上，看刚查到的 IP 有没有进集合，集合名换成你自己的
nft list set inet fw4 pbr_wgproton_4_dst_ip_你自己的后缀
```

12 月 8 日晚上，我查到了四个地址，`185.199.108.133`、`185.199.109.133`、`185.199.110.133` 和 `185.199.111.133`。回到 HC5761 上一对，四个都在集合里。

我关心的是这四个 IP 能不能对上。至于两个 DNS 给出的结果，有时一样，有时不同，倒不影响这个判断。

这时 `curl` 已经返回了 200，`wg show` 里的收发流量也在涨。可要说刚才那次访问到底从哪儿出去的，我还真答不上来。后来我专门测了一回出口 IP。

那 `google.com` 和 `youtube.com` 呢？它们不在 GitContent 里。想现在就试，可以仿照 GitContent 给它们单独建一条走 `wgproton` 的策略，也可以像下面这样，给每个域名补上两行配置。集合名用自己机器上的。

```text
server=/google.com/10.2.0.1
nftset=/google.com/4#inet#fw4#pbr_wgproton_4_dst_ip_你自己的后缀
server=/youtube.com/10.2.0.1
nftset=/youtube.com/4#inet#fw4#pbr_wgproton_4_dst_ip_你自己的后缀
```

手工加完，照刚才的办法再查一遍就行。要是只想试试分流能不能用，测到 GitContent 这一步也够了，剩下的域名交给下一节的脚本。

**第一次运行更新脚本前，记得删掉额外建的测试域名策略，只保留 GitContent。** 我用 `nft list sets` 确认只剩一个匹配的集合。脚本找到多个候选集合时会直接退出。

## 用 GFWList 批量生成分流规则

一个域名两行，手写几个倒也不费事。可我下载的那份 GFWList 里，光能用上的域名就有四千多个。

于是我写了个更新脚本，放在 `/usr/bin/gfwlist-update.sh`（完整代码见附录 A）。它从 GitHub 下载 GFWList，做完 Base64 解码，挑出 `||domain` 这种格式的条目，再排序、去重。最后给每个域名生成一对规则。

```text
server=/google.com/10.2.0.1
nftset=/google.com/4#inet#fw4#pbr_wgproton_4_dst_ip_cfg096ff5
server=/youtube.com/10.2.0.1
nftset=/youtube.com/4#inet#fw4#pbr_wgproton_4_dst_ip_cfg096ff5
```

集合名末尾那一串是 pbr 根据配置生成的。在自己的路由器上跑 `nft list sets` 就能找到。

### 电脑能下载，路由器自己却不行

在电脑上访问 `raw.githubusercontent.com` 已经没问题了，可路由器上的脚本下载同一份文件，有时能成功，有时却卡在第一步。

我之前一直盯着 GitContent 策略，后来才意识到，电脑的请求要经过旁路由转发，脚本的请求却是旁路由自己发出的。在我这套配置里，只有前者会被 pbr 的转发规则打上标记。结果就是电脑走了隧道，路由器自己还在直连。

手动给这几个 IP 加上静态路由，当天就能解决问题。但我从一开始就不想手工维护这张表。域名今天解析到这几个 IP，过几天可能就换了。难道每次下载失败，我都要登录路由器查一遍、补几条？要是只加不删，时间一长，还得留下一堆早就用不上的「僵尸 IP」。

所以我把这件事交给了脚本。每次更新前，先让本机的 dnsmasq 解析 `raw.githubusercontent.com`。**拿到新地址后才清理旧路由**，然后给这次解析到的每个 IP 加一条经 `wgproton` 的 `/32` 主机路由。万一 DNS 查询失败，旧路由就先留着。

我给 DNS 和下载地址都配了 `/32` 路由，为什么一个要写进 UCI，一个每次都要重建？放在一起就好理解了。

| 目的地址 | 用途 | 保存方式 |
| --- | --- | --- |
| `10.2.0.1` | 向 Proton 查询 DNS | 写入 UCI，重启后保留 |
| `raw.githubusercontent.com` 当前解析出的 IP | 下载列表 | 临时添加，重启后由脚本下次运行时重建 |

我敢这么清，是因为这台机器上，除了 Proton DNS，只有下载列表才用得上这种路由。脚本清理的是主路由表里经 `wgproton` 的所有 `/32` 路由，只留下 `10.2.0.1`。默认路由、LAN 路由和 pbr 的 257 号表都不动。

**如果你还给其他服务手动加过走 `wgproton` 的 `/32` 路由，它们也会被一起删掉。**

加完后，脚本会逐条执行 `ip route get`。我看日志时会把 `N active` 和这次解析出的地址总数对一下。假如查到 5 个地址，日志里出现一条 `not via wgproton`，最后显示 `4 active`，说明只有 4 条通过检查，脚本仍会继续下载。

这一步只负责刷新下载用的路由。隧道和 DNS 得先能用，下载时还要确保系统时间正确、证书验证能通过。

### 先确认 dnsmasq 读的是哪个目录

第一次跑脚本时，配置文件里明明有 4145 个域名，Google 却还是打不开。我在 Mac 上发起查询，回头一看，集合里连一个 IP 都没有。

我盯着脚本查了半天，最后才想起去 HC5761 上看看 dnsmasq 到底读了哪个目录。

```bash
# 在 HC5761 上
uci show dhcp | grep -i conf
grep -i "conf-dir" /var/etc/dnsmasq.conf.*
```

原来它默认读的是 `/tmp/dnsmasq.d`，而脚本把配置写进了 `/etc/dnsmasq.d`。难怪文件生成了，日志里也没报错，规则却一条都没生效。我先建好目录，再把 `confdir` 指向它，重启 dnsmasq。

```bash
# 在 HC5761 上
mkdir -p /etc/dnsmasq.d
uci add_list dhcp.@dnsmasq[0].confdir='/etc/dnsmasq.d'
uci commit dhcp
/etc/init.d/dnsmasq restart
grep -i "conf-dir" /var/etc/dnsmasq.conf.*
```

这次输出里有了 `/etc/dnsmasq.d`。我回到 Mac 上重新查了一次域名，集合里终于出现了对应的 IP。

### DNS 查得通，更新就成功了吗？

脚本里有两处检查。先找名字里带 `pbr_wgproton_4_dst_ip` 的集合，刚好找到一个才继续。等换完配置、重启 dnsmasq，再问本机的 `127.0.0.1` 能不能解析 `google.com`。

不过，哪怕 DNS 查得通，我心里还有个疑问。万一闪存写满了，新文件没换上去，dnsmasq 读着旧配置，不也一样能解析吗？

所以我又加了两处检查，备份和替换都成功了，脚本才会打印 `wrote`。

我把几种出错时的处理放在下面，方便查。正常更新我在路由器上跑过，表里的故障还没逐一模拟。

| 情况 | 脚本的处理 |
| --- | --- |
| GFWList 下载失败、找不到唯一的集合、域名少于 100 个或配置语法检查失败 | 退出，保留旧配置 |
| 自定义列表下载失败 | 只用 GFWList 更新，自定义规则暂时失效 |
| 备份旧文件时 `cp` 失败 | 退出，保留旧配置 |
| 替换时 `mv` 失败 | 退出并打印备份路径。`/tmp/gfwlist` 和 `/etc/dnsmasq.d` 可能跨文件系统，写满时目标文件可能受损，需要检查并按需恢复 |
| 换完文件后 dnsmasq 启动或解析检查失败 | 恢复旧配置，重启 dnsmasq |
| DNS 检查通过，随后 pbr 集合仍未出现 | 报错退出。此时备份已经删除，需手动检查配置、规则和路由表 |

检查 pbr 时，我一开始只看命令的返回值，结果被误导了。明明策略已经生效，它还在报网关设置失败。改成重启后立刻查集合，又碰到过两次刚查时什么都没有，等几秒再查却出来了。所以现在脚本会等一会儿，多查几次。

文件回滚只管 dnsmasq 的配置。即使下载失败，主机路由也可能已经刷新过了。新路由添加失败时，旧路由不会自动恢复，得手动处理或等下一轮更新。

### 确认能更新，再交给 cron

加定时任务之前，我先手动跑了一遍 `/usr/bin/gfwlist-update.sh`，主要看这几项。

1. 看脚本输出，核对主机路由数量和退出状态。
2. 用 `grep -c '^server=' /etc/dnsmasq.d/gfwlist.conf` 统计域名数，抽查每个域名的 `server=` 和 `nftset=` 是否成对出现。
3. 通过旁路由查询列表里的域名，确认能解析，返回的 IP 也进了集合。
4. 重新加载 pbr 后，检查集合和策略路由表，确认默认路由仍是 `default via 10.2.0.2 dev wgproton`。

这几项都通过以后，我才在 HC5761 上加了定时任务，安排在每天凌晨 4 点更新。

```bash
# 在 HC5761 上
echo '0 4 * * * /usr/bin/gfwlist-update.sh' >> /etc/crontabs/root
/etc/init.d/cron restart
```

我当时没等到第二天去看文件的更新时间，凌晨 4 点那次任务到底跑没跑，还得再确认。

## 为什么最后只留了 GitContent 一条策略

测试时我还建过两条临时策略，一条让 Google 走隧道，另一条让 Mac 的全部流量走隧道。用它们做完对照，我就在第一次更新列表前把这两条策略删了。

刚开始我也纳闷，GitContent 里明明只填了两个 GitHub 域名，怎么就能管到几千个域名？

关键在于它们共用一个集合。pbr 为 GitContent 建了 `pbr_wgproton_4_dst_ip_cfg096ff5`，更新脚本给每个域名生成的 `nftset=` 都指向这个集合。只要 dnsmasq 把解析结果写进去，pbr 就会把发往这些 IP 的流量送进 `wgproton`。

如果连 GitContent 也删了，集合就跟着消失了。配置文件里那几千行规则虽然还在，却都失去了写入目标。

我清理完临时策略后又核对了一遍，集合名没变，注释变成了 GitContent。倒是 UCI 里的策略下标可能会变，所以我改地址前会先用 `uci show pbr` 按名字找一遍，避免照着旧的 `pbr.@policy[3]` 改错策略。

## 想加个列表里没有的域名怎么办？

我头一回图省事，直接打开 `gfwlist.conf`，往里加了几行。当天用得好好的，第二天一看，没了。脚本每次更新都会重写整个文件，手工加的几行自然也跟着丢了。

现在我想加个域名，会先在 HC5761 上查一下，看看列表里有没有。

```bash
# 在 HC5761 上
grep -Fi '/example.com/' /etc/dnsmasq.d/gfwlist.conf
```

我会看 `example.com` 自己的 `server=` 和 `nftset=` 两行是不是都在。直接搜 `example.com`，连 `api.example.com` 也会被搜出来，很容易看走眼。

要是缺了这个域名，我就把两行规则追加到同一目录下的 `custom.conf` 里。dnsmasq 会一起读，更新脚本也不会覆盖它。这里用 `>>` 追加，写成 `>` 会清掉文件里原有的内容。

```bash
# 在 HC5761 上
cat >> /etc/dnsmasq.d/custom.conf <<'EOF'
server=/example.com/10.2.0.1
nftset=/example.com/4#inet#fw4#pbr_wgproton_4_dst_ip_cfg096ff5
server=/another.com/10.2.0.1
nftset=/another.com/4#inet#fw4#pbr_wgproton_4_dst_ip_cfg096ff5
EOF
/etc/init.d/dnsmasq restart
```

集合名从自己的 `gfwlist.conf` 里找一个现成的就行。改完重启 dnsmasq，临时试个域名很方便。后面测出口 IP，我就用了这个办法。

如果手头只有一个 IP，我会直接在 LuCI 的 Policy Routing 里找到对应策略，把地址加到 `dest_addr` 里。

有些域名我打算一直留着，又不想每次增删都登录路由器，就在公开仓库里放了个 `custom-domains.txt`，一行写一个域名。

```text
# 一行一个，# 开头的是注释，空行忽略
example.com
another.com
```

我把这个文件的 raw 链接填进脚本的 `CUSTOM_URL`。以后增删域名，只要在仓库里改一行，下一次更新时脚本就会把它和 GFWList 合并去重。12 月 12 日那次合并后，一共有 4151 个域名。

公开仓库里的域名谁都能看到，不方便公开的我就留在路由器本地的 `custom.conf` 里。`CUSTOM_URL` 留空也能运行。需要留意的是，如果填了地址但下载失败，脚本仍会用 GFWList 覆盖配置。要等下次下载成功，自定义规则才会回来。

## 重启了一次，然后翻车了

所有配置都跑通之后，我想着重启一次看看是不是都落盘了。重启之前我还特意一项项核对过，10.2.0.1 那条路由在，手写域名在，confdir 在，脚本和定时任务都在，觉得稳了才重启的。

重启完，隧道还在，`wg show` 显示最近一次握手是 42 秒前，收发也有。可在 Mac 上打开 YouTube，解析有结果，连接却超时：

```text
* Host www.youtube.com:443 was resolved.
*   Trying 142.251.157.4:443...
* connect to 142.251.157.4 port 443 failed: Operation timed out
```

我又登录 HC5761 看了一圈。YouTube 的 IP 在集合里，pbr 的规则也在。直到我翻出那张 257 号路由表，才发现有一行变了。

```bash
# 在 HC5761 上
ip route show table 257
# unreachable default
```

重启前明明是 `default via 10.2.0.2 dev wgproton`，现在只剩下 `unreachable default`。我试着单独重启了一次 pbr，路由回来了，YouTube 也能打开了。

```bash
# 在 HC5761 上
/etc/init.d/pbr restart
sleep 5
ip route show table 257
# default via 10.2.0.2 dev wgproton
```

我怀疑是启动顺序出了问题，pbr 启动时 WireGuard 可能还没完成握手。当时没留启动日志，下次得把接口启动、握手完成和 pbr 启动的时间对一对，才能知道这个猜测靠不靠谱。

我把想到的办法写成了脚本，放在附录 B。它隔一会儿就看一次握手时间，等 WireGuard 有了最近的握手记录，再看路由表。要是这时还显示 `unreachable`，才重启 pbr。**这段脚本还没在路由器上做过完整的重启测试。**

之前我还想过，干脆往 `/etc/rc.local` 最后加一句重启 pbr 的命令算了。打开文件一看，末尾已经写着 `exit 0`，接在它后面的命令哪有机会执行？另一个想法是用 hotplug，接口起来后等 5 秒再重启 pbr。可接口起来和握手成功是两回事，凭什么 5 秒就够了呢？

目前我实际验证过的恢复办法只有手动重启 pbr。以后重刷固件时，还得根据升级和备份方式，检查 `rc.local` 和自定义脚本是否保留。

## 旁路由一开，公司 Grafana 打不开了

12 月 8 日晚上，我把 Mac 的网关和 DNS 都改成 `192.168.1.254`，再打开平时通过 NetBird 访问的公司 Grafana，Chrome 却报了 `ERR_NAME_NOT_RESOLVED`。把两项都改回主路由 `192.168.1.1`，页面又能打开了。下文用 `grafana.example.com` 代替实际域名。

我先怀疑去公司内网的流量也走了旁路由，就在 Mac 上查了一下去 Grafana 的路由。

```bash
# 在 Mac 上
route get 10.0.7.68
# interface: utun100
```

走的是 NetBird 的 `utun100`，没走旁路由，路由这边是对的。再在 Mac 上分别问两个 DNS：

```bash
# 在 Mac 上
dig grafana.example.com @192.168.1.254 +short
# 空，什么都不返回
dig grafana.example.com @192.168.1.1 +short
# 10.0.7.68
```

问题一下就缩小了：主路由能解析，旁路由不给答案。回 HC5761 上再直接问上游：

```bash
# 在 HC5761 上
nslookup grafana.example.com 192.168.1.1
nslookup grafana.example.com 10.2.0.1
```

两个上游都能返回 10.0.7.68。也就是说答案明明能查到，是旁路由的 dnsmasq 拿到之后没往外给。去看它的配置，里面有一行 `dhcp.@dnsmasq[0].rebind_protection='1'`。

这是 dnsmasq 的 DNS 重绑定保护。外部网站可能利用 DNS 解析结果的变化，诱导浏览器访问内网服务。偏偏公司的 Grafana 也用了一个能公开解析的域名，返回的 `10.0.7.68` 却是私有地址，实际访问还要经过 NetBird。dnsmasq 把这个结果拦下了，Chrome 拿不到地址，自然打不开页面。

如果只有个别域名需要返回内网地址，可以在 HC5761 上把这些域名加入白名单，保留其余域名的重绑定保护。

```bash
# 在 HC5761 上
uci add_list dhcp.@dnsmasq[0].rebind_domain='example.com'
uci commit dhcp
/etc/init.d/dnsmasq restart
```

我当时在家里采用了另一种处理方式，直接关闭了这项保护。

```bash
# 在 HC5761 上
uci set dhcp.@dnsmasq[0].rebind_protection='0'
uci commit dhcp
/etc/init.d/dnsmasq restart
```

改完再查，旁路由能返回 `10.0.7.68`，Grafana 也恢复了。这个改动对所有域名生效，其他公开域名返回私有地址时，dnsmasq 也会放行。

## 电脑通、手机不通

12 月 12 日，又遇到一件怪事。电脑能打开 YouTube，手机却一直打不开。两台设备的网关和 DNS 明明都指向 `192.168.1.254`。

我以为手机重连 Wi-Fi 后把设置改回去了，来回检查了好几遍，地址都没错。再看手机的网络信息，我才想起自己一直查的是 IPv4，主路由还在给设备提供 IPv6。要是手机优先用 IPv6 访问 YouTube，就可能绕过这台只做 IPv4 分流的旁路由。

我在主路由上关掉 DHCPv6 和 Radvd，让手机断开 Wi-Fi 再重新连接。这次手机没有拿到可用的全局 IPv6 地址，YouTube 也能打开了。电脑上同样只剩下链路本地 IPv6 地址。

这个结果和我的猜测吻合。不过当时没抓包，也没对照 IPv6 出口，所以还不能确认手机之前实际走了哪条路。

**在主路由上改这两项，会影响全家的设备。** 我家没有服务依赖 IPv6，才选择这样处理。如果家里还靠 IPv6 做远程访问，可以先在测试设备上单独排查。

另一个值得查的地方是安卓的私密 DNS 和浏览器的安全 DNS。它们可能绕过旁路由上的 dnsmasq，导致解析结果没写进分流集合。

## 网站能打开，怎么确认走的是哪个出口？

最早试分流时，我在 Mac 上用旁路由解析了 Google、YouTube 和百度的域名，再挨个用 `curl` 试了一遍。三个都返回 200，我还挺高兴，觉得这就算成了。

转念一想，百度直连也是 200。光看这个数字，我怎么知道刚才访问 Google 走的是哪个出口？过了两天，我又把 Mac 拿出来，打算找个能显示出口 IP 的网站试试。

第一个试的是 `ifconfig.me`。跑了条 `curl https://ifconfig.me`，它给我返回了一个 IPv6 地址。我想测的是 IPv4 分流，就加上 `-4` 再试。结果等了 75 秒，超时了。直连时都访问不了，拿它做不了对照。

我又换了两个查 IP 的网站，这回都加上了 `-4`。

```bash
# 在 Mac 上（当时历史测试，未记录代理状态）
curl -4 https://api.ipify.org
curl -4 https://checkip.amazonaws.com
```

当时我没记 Mac 上有没有开代理。`-4` 只限定 IPv4，环境里的 `HTTPS_PROXY` 或 `ALL_PROXY` 仍可能影响结果。现在再测，我会用 `curl -4 --noproxy '*' https://checkip.amazonaws.com` 把本地代理的影响排除掉。

同一台 Mac，前一个网站看到的是美国免费节点的出口 IP，后一个看到的却是我家宽带的出口 IP。翻了翻 `gfwlist.conf`，果然，`ipify.org` 在里面，`checkip.amazonaws.com` 却不在。

那就拿后者做个对照。要是只改一条分流规则，再问同一个网站，它看到的 IP 会不会变？

我在 HC5761 上把 `checkip.amazonaws.com` 的两行规则临时追加到了 `/etc/dnsmasq.d/custom.conf`。

```bash
# 在 HC5761 上
cat >> /etc/dnsmasq.d/custom.conf <<'EOF'
server=/checkip.amazonaws.com/10.2.0.1
nftset=/checkip.amazonaws.com/4#inet#fw4#pbr_wgproton_4_dst_ip_cfg096ff5
EOF
/etc/init.d/dnsmasq restart
```

等了几秒，我在 Mac 上用同一条 `curl -4` 命令再查。刚才还显示家里宽带出口 IP 的 `checkip.amazonaws.com`，现在返回了隧道出口 IP。

我又执行了 `dig @192.168.1.254 checkip.amazonaws.com A +short`，在结果里看到了 `32.200.12.157` 和 `34.192.120.198`。回到 HC5761 上查 `nft list set inet fw4 pbr_wgproton_4_dst_ip_cfg096ff5`，这两个地址也都在集合里。

这下，还是同一台 Mac，访问的还是同一个网站，改规则前后的出口 IP 却不同了。列表里有几千个域名，我只抽查了几个。

测完，我回到 HC5761 上把临时加的两行删了。

```bash
# 在 HC5761 上
sed -i '/checkip.amazonaws.com/d' /etc/dnsmasq.d/custom.conf
/etc/init.d/dnsmasq restart
```

刚删掉规则时，之前解析出的 IP 可能还留在集合里。即使重启过 dnsmasq，也要等旧记录过期再验证直连，否则很容易误判。

## 实际用起来怎么样？

我最早在手机上试的是 X。12 月 6 日那天，文字和图片刷起来挺流畅，点开视频偶尔要多等一会儿。YouTube 当时只在电脑上用 `curl` 试过。到 12 月 12 日，解决了前面那个手机连不上的问题，才算在手机上也打开了 YouTube。至于能不能一直流畅地看高清视频，我还没长时间试过。

我后来又查了文末的 Proton 免费版说明。免费版本身不限流量，也没有固定的限速值，实际速度会受服务器负载和线路影响。流媒体服务能否正常使用也没有保证。

要问这台百兆网口的老路由器到底能跑多少兆，我还真答不上来。平时用得最多的几个网站都能打开，刷 X 也挺顺手，我就没再专门测速。

还有几种情况我没专门测试过，包括浏览器启用 DoH、多个域名共用一个 IP，以及 VPN 断开后命中规则的连接会中断还是回落到直连。

## 要是再搭一遍，我会按这个顺序来

1. **准备设备。** 备份旧配置，重刷时不保留配置。直连电脑改好 LAN 地址，关掉 DHCP 和 Wi-Fi，再接回主路由。
2. **准备隧道。** 建好 vpn 防火墙区域，启用 Masquerading 和 lan 到 vpn 的转发。装好 WireGuard、pbr、coreutils-base64 和 dnsmasq-full，确认 `wgproton` 握手成功。
3. **先验证一个域名。** 配好 pbr 和 GitContent，确认到 `10.2.0.1` 的持久路由生效。用 `raw.githubusercontent.com` 测试 DNS，检查解析出来的 IP 是否进入集合。
4. **再批量更新。** 核对 `confdir`，清掉临时策略，确认只剩一个匹配的集合。手动更新一次，检查主机路由、生成文件、DNS、集合和路由表，再加定时任务。
5. **在设备上验证。** 在 Mac 上对照同一个域名加规则前后的 IPv4 出口，再用手机试一次。电脑和手机结果不同时，检查 IPv6 和私密 DNS。
6. **重启后再查一次。** 如果握手和解析都正常，访问却超时，先保留启动日志，再检查策略路由表。遇到 `unreachable` 时，我手动重启 pbr 恢复了访问。

要退回原来的网络，我会先把测试设备的 IPv4 网关和 DNS 都改回 `192.168.1.1`。确认能正常解析、上网后，再停掉旁路由服务，删除 pbr 策略并停用 `wgproton`。如果还在主路由上改过 DHCPv6 和 RA，记得把这两项也恢复到原来的设置。

### 遇到问题时，先查哪里？

| 现象 | 我会先查什么 |
| --- | --- |
| 软件包下载失败或装不上 | 下载失败时检查软件源。能下载却装不上，再看剩余空间和内核版本 |
| LuCI 保存 Peer 后配置没变 | 对照 UCI 里的实际配置 |
| WireGuard 一直没有握手 | 换个节点再试 |
| `curl` 卡住 | 检查是否先尝试了 IPv6 |
| 配置文件生成了，集合却是空的 | 查看 dnsmasq 实际加载的 `conf-dir` |
| 路由器没有 `curl` 或 SFTP | 下载用 `wget`，传文件用 `scp -O` 或 SSH 配合 `cat` |
| 在外面连不上 `192.168.1.254` | 这是内网地址，先确认能访问家里的局域网 |
| `rc.local` 里的命令没执行 | 看命令是否写在 `exit 0` 后面 |
| 公司内网域名在旁路由上查不到 | 对比上游 DNS 的结果，检查重绑定保护 |
| 电脑能用，手机不行 | 检查手机的 IPv6 和私密 DNS |
| 电脑能下载列表，路由器自己却不行 | 核对下载地址对应的 `/32` 主机路由 |
| 自定义规则第二天消失了 | 看是否写进了更新时会覆盖的 `gfwlist.conf`，再检查自定义列表是否下载成功 |

## 写在最后

动手前我一直惦记着那 16MB 闪存，生怕连软件包都装不下。结果刷完系统、装好包，真正费时间的事才刚开始。同一个网站，电脑能打开，手机却不行。还有一回，重启之前明明能用，重启之后却连不上了。

现在再碰到网页打不开，我习惯先看 WireGuard 有没有握手，再查 DNS 返回了什么、IP 有没有进集合，最后看策略路由表。顺着这条线查下来，通常就知道问题出在哪一步了。

那台在柜子里吃灰的 HC5761，倒是在配电箱里找到了新差事。

至于那 300 大洋，没折腾之前我就舍不得花。现在这台用着挺好，我就更舍不得买 NanoPi R3S 了。

## 附录

### 附录 A：GFWList 更新脚本

脚本放在 `/usr/bin/gfwlist-update.sh`，保存后执行 `chmod +x /usr/bin/gfwlist-update.sh`。下面是公开版，去掉了一步只和我家环境有关的处理。

- **依赖**　dnsmasq-full、coreutils-base64，下载工具用 wget 或 curl。
- **12 月 8 日**　手动运行，写入 4145 个域名。
- **12 月 12 日**　加入备份和替换的返回值检查后重新运行。5 条下载主机路由生效，官方列表首次下载成功，合并自定义域名后共 4151 个。日志打印了 `wrote`，GitContent 正常，集合名为 `pbr_wgproton_4_dst_ip_cfg096ff5`。
- **验证范围**　已在 HC5761 上跑通正常更新流程。尚未逐一模拟故障，包括文件替换失败。

{% hideToggle 查看 GFWList 更新脚本 %}
```sh
#!/bin/sh
# GFWList -> dnsmasq config for HC5761 + pbr + Proton WireGuard
# - Downloads https://raw.githubusercontent.com/gfwlist/gfwlist/master/gfwlist.txt
# - base64-decodes it, extracts ||domain entries, dedupes
# - Writes /etc/dnsmasq.d/gfwlist.conf with:
#     server=/domain/10.2.0.1
#     nftset=/domain/4#inet#fw4#<pbr wgproton set>
# - The pbr set name is discovered at runtime from `nft list sets`,
#   it looks like pbr_wgproton_4_dst_ip_<uid>. Do NOT hardcode the uid.
#   Zero matches or more than one match both abort the update and
#   leave the current config untouched: never guesses a set name.
# - Reloads dnsmasq and pbr. Can be run periodically via cron;
#   verify it in your own environment first.
# - If the tunnel/DNS is down, the script exits without touching the old file,
#   so a failed update tries to keep the current working config,
#   though that cannot be guaranteed in every case.
# - This is the version actually run on the router. Its core
#   flow was verified on the router on 2026-12-12: download
#   host-route refresh with 5 routes active, custom domains
#   merged for 4151 domains in total, and the official list
#   fetched directly. An earlier run on 2026-12-08 wrote 4145
#   domains. Failure branches have not been simulated one by
#   one; a successful normal run does not prove them.
# - Before replacing: dnsmasq --test on the generated file.
#   The old config is backed up and restored only if dnsmasq
#   fails its check after the restart; once that check passes
#   the backup is deleted. If the pbr set is missing after the
#   pbr reload/restart, the script only reports the error and
#   exits -- it does not restore the old config.
# - Step 5 also checks the backup cp and the replacing mv:
#   either failing exits without reporting success. If the mv
#   fails, the backup is kept (not deleted) and its path is
#   printed for manual restore: the new file is generated in
#   /tmp and moved to /etc/dnsmasq.d, which may be a different
#   filesystem, so a failed copy could have damaged the old
#   target -- check the target and restore from the backup if
#   needed. After this check was added, the new version was
#   re-run on the router on the evening of 2026-12-12 and its
#   normal flow passed: 5 host routes refreshed, the official
#   list fetched on the first attempt, 4151 domains after
#   merging custom domains, wrote succeeded, and GitContent
#   was normal. Its failure branches, including the mv-failure
#   branch, have not been simulated.
# - If CUSTOM_URL is set and its download fails, this run's
#   custom domains are dropped and the update continues with
#   GFWList only, overwriting the config. Those custom domains
#   then stop taking the tunnel (or stop resolving) until a
#   later run fetches the list successfully again.
#   pbr's exit code is NOT used as a failure signal (see step 6):
#   it returns non-zero on the known false gateway failure even
#   when the policies install fine.
# - Downloads go through fetch(): forced IPv4, curl first and
#   wget as fallback if curl fails (not either/or).
# - The router's own traffic does not carry pbr's forwarding mark,
#   so step 0 resolves raw.githubusercontent.com first and, only
#   after that succeeds, clears the previous batch of /32 host
#   routes via wgproton (keeping 10.2.0.1) and re-adds routes for
#   the newly resolved addresses. GitContent provides the set and the
#   base for client-device splitting; the script's own downloads
#   additionally depend on those host routes.
# - Step 0 is a download host-route refresh, not a complete
#   standalone recovery mechanism. It assumes local dnsmasq, the forward
#   to 10.2.0.1, the WireGuard tunnel, system time and certificate
#   verification are already working. If DNS itself is broken,
#   fix DNS manually first.

set -u
GFWLIST_URL="https://raw.githubusercontent.com/gfwlist/gfwlist/master/gfwlist.txt"
# Custom domains from a public repo, one per line, e.g.:
#   example.com
#   another.com
# Lines starting with # and blank lines are ignored.
# Leave empty to skip the merge. Set it to your raw URL, e.g.:
# CUSTOM_URL="https://raw.githubusercontent.com/<user>/<repo>/main/custom-domains.txt"
CUSTOM_URL=""
TMPDIR="/tmp/gfwlist"
OUT="/etc/dnsmasq.d/gfwlist.conf"
OUT_TMP="$TMPDIR/gfwlist.conf.new"
DNS="10.2.0.1"

mkdir -p "$TMPDIR" /etc/dnsmasq.d

# fetch URL OUT [TIMEOUT]
# Forced IPv4 (this setup is IPv4-only). curl first; if curl is
# missing OR fails, fall back to wget -- not either/or, because a
# present-but-broken curl must not block the wget attempt.
# Returns non-zero only if every available tool failed, and
# never leaves a partial file behind on failure.
fetch() {
  _url="$1"; _out="$2"; _t="${3:-30}"
  rm -f "$_out"
  if command -v curl >/dev/null 2>&1; then
    curl -4 -fsSL --max-time "$_t" "$_url" -o "$_out" 2>/dev/null && [ -s "$_out" ] && return 0
    rm -f "$_out"
  fi
  if command -v wget >/dev/null 2>&1; then
    wget -4 -q -T "$_t" -O "$_out" "$_url" 2>/dev/null && [ -s "$_out" ] && return 0
    rm -f "$_out"
  fi
  return 1
}

# 0. Download host-route refresh for the download host.
#    The router's own traffic does not go through pbr's forwarding
#    mark, so downloading raw.githubusercontent.com directly is
#    flaky even when client devices work fine. Resolve it via the
#    local dnsmasq (127.0.0.1 forwards it to 10.2.0.1) and give
#    each current IPv4 a /32 route via wgproton, so the downloads
#    below go through the tunnel.
#    Prerequisites: local dnsmasq, the forward to 10.2.0.1, the
#    WireGuard tunnel, system time and certificate verification
#    must already be working. If DNS itself is broken, this step
#    cannot fix it -- restore DNS manually first.
#    Order matters: resolve FIRST and only clear old routes after
#    resolution succeeds. If resolution fails, every old route is
#    left untouched -- never clear yourself into empty.
#    Clearing means: enumerate the IPv4 host routes via wgproton
#    in the main table and delete them all, except 10.2.0.1 (the
#    persistent route to the Proton DNS, which must stay). There
#    is no record of which routes this script added: on the
#    author's router the only such routes are the ones this
#    script adds for downloads, so clearing them all and
#    re-adding from the fresh resolution is enough. If you have
#    manually added other /32 routes via wgproton for other
#    services, this step WILL delete them -- adjust the script
#    yourself in that case. The default route, LAN routes and
#    pbr's own table are untouched. There is no route rollback:
#    if a new route cannot be added, the script reports it and
#    the old routes stay deleted.
if command -v ip >/dev/null 2>&1 && command -v nslookup >/dev/null 2>&1; then
  HOST_IPS="$(nslookup raw.githubusercontent.com 127.0.0.1 2>/dev/null | \
    grep -E '^Address: [0-9]+\.[0-9]+\.[0-9]+\.[0-9]+' | awk '{print $2}' | \
    grep -v '^127\.0\.0\.1$' | sort -u)"
  if [ -z "$HOST_IPS" ]; then
    echo "gfwlist-update: resolve raw.githubusercontent.com failed, keeping old wgproton routes" >&2
  else
    # Clear the previous batch: every /32 host route via wgproton
    # in the main table, except 10.2.0.1. Kernel routes (the
    # interface's own address) are not host routes added for
    # downloads and are skipped.
    ip -4 route show dev wgproton 2>/dev/null | grep -v 'proto kernel' | \
    while read -r old_dest _rest; do
      old_ip="${old_dest%/32}"
      case "$old_dest" in
        */*) [ "$old_dest" = "$old_ip/32" ] || continue ;;
      esac
      [ "$old_ip" = "10.2.0.1" ] && continue
      case "$old_ip" in
        *[!0-9.]*) continue ;;
      esac
      ip route del "$old_ip/32" dev wgproton 2>/dev/null || true
    done
    # Add a /32 for each newly resolved address and verify it.
    ROUTE_COUNT=0
    for host_ip in $HOST_IPS; do
      ip route add "$host_ip/32" dev wgproton 2>/dev/null || true
      if ip route get "$host_ip" 2>/dev/null | grep -q "dev wgproton"; then
        ROUTE_COUNT=$((ROUTE_COUNT + 1))
      else
        echo "gfwlist-update: route for $host_ip not via wgproton" >&2
      fi
    done
    echo "gfwlist-update: wgproton host routes refreshed, $ROUTE_COUNT active"
  fi
fi

# 1. Find the pbr nft set for wgproton. Never guess a name:
#    zero matches or more than one match both abort the update
#    and leave the current config untouched.
SET_MATCHES="$(nft list sets 2>/dev/null | grep -o 'pbr_wgproton_4_dst_ip[^ ]*' | sort -u)"
SET_COUNT="$(printf '%s\n' "$SET_MATCHES" | grep -c .)"
if [ "$SET_COUNT" -eq 0 ]; then
  echo "gfwlist-update: no pbr wgproton nft set found, aborting, old config kept" >&2
  exit 1
fi
if [ "$SET_COUNT" -gt 1 ]; then
  echo "gfwlist-update: multiple pbr wgproton nft sets found, confirm manually:" >&2
  printf '%s\n' "$SET_MATCHES" >&2
  exit 1
fi
SET_NAME="$SET_MATCHES"

# 2. Download GFWList. Step 0 put host routes in place, so this
#    goes through the tunnel. fetch() forces IPv4 and falls back
#    from curl to wget on failure.
if ! fetch "$GFWLIST_URL" "$TMPDIR/gfwlist.txt" 60; then
  echo "gfwlist-update: GFWList download failed, old config kept" >&2
  exit 1
fi

# 3. Decode + extract domains.
#    GFWList lines look like: ||google.com, ||*.youtube.com, |http://..., .example.com, etc.
#    Keep only the ||domain form, strip leading || / *. / trailing /..., dedupe, sort.
base64 -d "$TMPDIR/gfwlist.txt" 2>/dev/null | \
  grep '^||' | \
  sed -e 's/^||//' -e 's/^\*\.//' -e 's|/.*$||' -e 's/:.*$//' | \
  grep -E '^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' | \
  sort -u > "$TMPDIR/domains.txt"

COUNT="$(wc -l < "$TMPDIR/domains.txt")"
if [ "$COUNT" -lt 100 ]; then
  echo "gfwlist-update: only $COUNT domains parsed, refusing to overwrite (probably a bad download)" >&2
  exit 1
fi

# 3b. Merge custom domains from a public repo (optional, skipped if CUSTOM_URL is empty).
#     The custom file is plain text, one domain per line. It is downloaded
#     via the tunnel, cleaned the same way, and merged with the GFWList
#     domains, deduped.
#     If CUSTOM_URL is set and the download fails (or is empty), this
#     run's custom domains are dropped and the update continues with
#     GFWList only, overwriting the config: those domains then stop
#     taking the tunnel (or stop resolving) until a later run fetches
#     the list successfully again. A failed download can leave a
#     non-empty partial file behind; it is discarded, never reused
#     from a stale file left by a previous run.
rm -f "$TMPDIR/custom-domains.txt" "$TMPDIR/custom-clean.txt" "$TMPDIR/custom-download.tmp"
if [ -n "$CUSTOM_URL" ]; then
  if fetch "$CUSTOM_URL" "$TMPDIR/custom-download.tmp" 30 && [ -s "$TMPDIR/custom-download.tmp" ]; then
    mv "$TMPDIR/custom-download.tmp" "$TMPDIR/custom-domains.txt"
    grep -v '^\s*#' "$TMPDIR/custom-domains.txt" | grep -v '^\s*$' | \
      sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' -e 's/^||//' -e 's/^\*\.//' -e 's|/.*$||' -e 's/:.*$//' | \
      tr 'A-Z' 'a-z' | \
      grep -E '^[A-Za-z0-9.-]+\.[A-Za-z]{2,}$' > "$TMPDIR/custom-clean.txt"
    CUSTOM_COUNT="$(wc -l < "$TMPDIR/custom-clean.txt")"
    cat "$TMPDIR/domains.txt" "$TMPDIR/custom-clean.txt" | sort -u > "$TMPDIR/domains-merged.txt"
    mv "$TMPDIR/domains-merged.txt" "$TMPDIR/domains.txt"
    COUNT="$(wc -l < "$TMPDIR/domains.txt")"
    echo "gfwlist-update: merged $CUSTOM_COUNT custom domains, total $COUNT"
  else
    rm -f "$TMPDIR/custom-download.tmp" "$TMPDIR/custom-domains.txt"
    echo "gfwlist-update: custom list download failed or empty, continuing with GFWList only (custom domains dropped this run)" >&2
  fi
fi

# 4. Generate dnsmasq config, then replace the old file.
{
  echo "# Generated by /usr/bin/gfwlist-update.sh on $(date '+%Y-%m-%d %H:%M:%S')"
  echo "# $COUNT domains from GFWList, DNS via $DNS, nftset $SET_NAME"
  while read -r d; do
    echo "server=/$d/$DNS"
    echo "nftset=/$d/4#inet#fw4#$SET_NAME"
  done < "$TMPDIR/domains.txt"
} > "$OUT_TMP"

# 4b. Syntax-check the generated file before replacing anything.
if ! dnsmasq --test --conf-file="$OUT_TMP" >/dev/null 2>&1; then
  echo "gfwlist-update: generated config failed dnsmasq --test, old config kept" >&2
  exit 1
fi

# 5. Back up the old config, replace it, and verify dnsmasq is
#    actually running afterwards. On failure, restore the backup.
#    Once the dnsmasq check passes, the backup is deleted; the
#    pbr check below does not restore it.
#    The backup cp and the replacing mv are both checked: if the
#    backup fails, the script exits and the old config stays; if
#    the replace fails, it exits, keeps the backup and prints its
#    path for manual restore -- the generated file lives in /tmp
#    and is moved to /etc/dnsmasq.d, possibly across filesystems,
#    so the old target may already be damaged: check it and
#    restore from the backup if needed. "wrote" is printed only
#    after the replace succeeds -- on a 16 MB flash a full
#    filesystem must not be reported as a successful write.
OUT_BAK="$TMPDIR/gfwlist.conf.bak"
HAD_OLD=0
if [ -f "$OUT" ]; then
  if ! cp "$OUT" "$OUT_BAK"; then
    echo "gfwlist-update: backup of old config failed, aborting, old config kept" >&2
    exit 1
  fi
  HAD_OLD=1
fi
if ! mv "$OUT_TMP" "$OUT"; then
  echo "gfwlist-update: replacing config failed, aborting; check $OUT and restore from backup $OUT_BAK if needed (backup kept)" >&2
  exit 1
fi
echo "gfwlist-update: wrote $OUT with $COUNT domains, set $SET_NAME"

# 6. Reload dnsmasq + pbr so the new list takes effect.
#    This dnsmasq instance is only the DNS for devices pointed
#    at 192.168.1.254; devices using 192.168.1.1 do not use it.
/etc/init.d/dnsmasq restart
sleep 2
# pgrep alone only proves a process with that name exists, not that
# this instance actually answers queries, so test a real lookup too.
if ! pgrep dnsmasq >/dev/null 2>&1 || ! nslookup google.com 127.0.0.1 >/dev/null 2>&1; then
  echo "gfwlist-update: dnsmasq not answering after restart, restoring backup" >&2
  if [ "$HAD_OLD" -eq 1 ]; then
    cp "$OUT_BAK" "$OUT"
  else
    rm -f "$OUT"
  fi
  /etc/init.d/dnsmasq restart
  exit 1
fi
# dnsmasq check passed: the backup is deleted here.
rm -f "$OUT_BAK"

# pbr reload/restart: do NOT judge by exit code alone. pbr 1.1.6-22
# on this single-arm router always prints "Failed to set up
# 'wan/eth0.2/0.0.0.0' / 'wgproton/10.2.0.2' / Failed to set up
# any gateway!" and returns non-zero, even when the policies are
# installed (Routing 'GitContent' via wgproton).
# That is a known false failure: the wgproton table still gets
# `default via 10.2.0.2 dev wgproton`. So reload, fall back to
# restart, then check the nft set exists. If it is still missing,
# the script only reports the error and exits: it does NOT
# restore the old dnsmasq config (the backup is already gone),
# and it does not guarantee pbr tables/rules -- check those
# manually. If the set exists, that is only this step's pass
# condition -- whether the policies and routing table are
# actually right still needs checking the routing table and
# the real exit.
# (2026-12-08: judging by pbr's exit code alone misreported a
# successful run as failed.)
/etc/init.d/pbr reload 2>/dev/null || /etc/init.d/pbr restart 2>/dev/null
# The set is not created instantly: on 2026-12-07 and 2026-12-08,
# `nft list sets` right after a pbr restart came back empty once,
# then showed the set on the next try. Poll for up to 10 seconds
# before deciding it is really missing.
SET_FOUND=0
i=0
while [ "$i" -lt 5 ]; do
  if nft list sets 2>/dev/null | grep -q "$SET_NAME"; then
    SET_FOUND=1
    break
  fi
  i=$((i + 1))
  sleep 2
done
if [ "$SET_FOUND" -eq 0 ]; then
  echo "gfwlist-update: pbr nft set $SET_NAME missing after reload/restart" >&2
  exit 1
fi

exit 0
```
{% endhideToggle %}

### 附录 B：重启后自动恢复 pbr 的脚本（待验证）

文件路径为 `/usr/bin/pbr-wait-wg.sh`。脚本已通过语法检查，还没在 HC5761 上做过完整的重启验证。表号 `257` 是我这台机器上的值，使用前需要核对本机的路由表编号。

{% hideToggle 查看重启候选脚本 %}
```sh
#!/bin/sh
# Candidate reboot fix, NOT yet verified by a reboot test.
# After a reboot the pbr policy routing table was found with
# "unreachable default"; restarting pbr manually restored it.
# The startup-timing cause is suspected, not proven.
# This script polls the WireGuard handshake timestamp, and only
# restarts pbr once when the handshake is fresh AND the table
# is still unreachable. It does nothing if no handshake arrives.
i=0
ts=""
now=0
while [ "$i" -lt 30 ]; do
  ts=$(wg show wgproton latest-handshakes 2>/dev/null | awk '{print $2}')
  now=$(date +%s)
  if [ -n "$ts" ] && [ "$ts" != "0" ] && [ $((now - ts)) -lt 120 ]; then
    break
  fi
  i=$((i + 1))
  sleep 5
done
if [ -n "$ts" ] && [ "$ts" != "0" ] && [ $((now - ts)) -lt 120 ]; then
  if ip route show table 257 2>/dev/null | grep -q unreachable; then
    /etc/init.d/pbr restart
    logger "pbr restarted after wgproton handshake (reboot fix)"
  fi
fi
exit 0
```
{% endhideToggle %}

### 附录 C：我常用的几条排障命令

下面这些都在 HC5761 上执行。

{% hideToggle 查看排障命令 %}
```bash
wg show wgproton
# 看握手时间和收发，记住握手时间是最近一次握手发生的时刻

uci show pbr
# 按名字找策略，别记下标

nft list sets
# 找真正的集合名，别抄后缀

nft list set inet fw4 <set-name>
# 看查询结果到底有没有把集合填上

grep -i "conf-dir" /var/etc/dnsmasq.conf.*
# 确认 dnsmasq 真的在读 /etc/dnsmasq.d

ip route show table <table-id>
# 看是 default via 10.2.0.2 还是 unreachable，表号每台机器不一样

logread | grep -i pbr
# 查重启问题的时候把启动日志留好
```
{% endhideToggle %}

### 附录 D：参考链接

- [OpenWrt HC5761 设备资料](https://openwrt.org/toh/hwdata/hiwifi_gee/hiwifi_gee_hc5761)
- [OpenWrt 25.12.6 发布说明](https://lists.openwrt.org/pipermail/openwrt-announce/2026-October/000090.html)
- [Proton 路由器说明](https://protonvpn.com/support/installing-protonvpn-on-a-router)
- [Proton 免费版速度说明](https://protonvpn.com/free-vpn/download)
- [Proton 免费版与付费版比较](https://protonvpn.com/free-vpn/free-vs-paid)
