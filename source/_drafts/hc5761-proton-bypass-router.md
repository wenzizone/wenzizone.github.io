---
title: 16MB 闪存的老路由器，还能拿来做旁路由吗？
tags: [openwrt, 极路由, hc5761, WireGuard, 旁路由]
categories: Devops
description: 记录极路由 HC5761 搭配 OpenWrt、Proton WireGuard 和 pbr 实现 IPv4 域名分流的过程，以及 DNS、手机 IPv6 和出口验证中的排障经历。
---

家里宽带 300M，前阵子想给家里网络加个旁路由，没什么大野心，就想跑 Proton 免费版的 WireGuard，按域名分流——该走隧道的走隧道，国内的该直连直连。不拦广告，不跑 Docker，也不想为这事儿再花钱买新设备。

翻了翻柜子，家里正好有台极路由 HC5761，之前已经刷过 OpenWrt，一直闲着。就它了，先拿它试试能不能跑通，跑不通再说买新的事。

旁路由和隧道已经能用，常用网站也能访问；域名规则是否全部按预期走指定出口，我还需要进一步验证。手机和电脑把网关指到它上面，Google、YouTube 能打开，百度也正常。手机端 12 月 12 号又单独验过一遍，中间还闹了个电脑通、手机不通的乌龙，后面会写。只是有几个地方先说清楚，免得你看完觉得这已经是个完美方案了：速度我没正经测过，也没打算拿它去拼数字，这机器网口就 100M，处理器也老，肯定不是性能怪兽；我用几个域名做了出口 IP 对照，确认这套分流机制在我的环境里能工作；但列表里有几千个域名，我没有逐个验证。重启后也遇到过一次问题，下面会细说。所以这篇更像是我折腾过程的记录，你要是手头也有台老设备想跟着试，能少踩几个我踩过的坑，那就值了。

实际用起来是什么感觉，后面会细说，这里先提一句：12 月 6 号我在手机上试，X 刷起来流畅，视频加载稍有延迟，这个程度对我来说已经够用了。

先说适合谁、需要什么、哪些还没验证，省得你读到一半才发现不对路。这篇适合手头正好有台能刷 OpenWrt 的老路由器、只想做 IPv4 按域名分流、不追求速度的人；你需要一台能正常上网的主路由、一个 Proton 免费账号、一台能 SSH 进路由器的电脑，还有耐心一步步验。没验证完的我先摆这儿：重启后的自动修复还没测过、列表里几千个域名没有逐个验过出口、手机上长时间播放也没正经测过。后面正文里还会再提，别把这篇当成已经全部验完的教程。

## 家里网络现在长这样

主路由还是 192.168.1.1，负责拨号、发 DHCP，全家设备默认都走它。

HC5761 放在配电箱里，地址改成了 192.168.1.254，网关和 DNS 都指回主路由，DHCP 关掉，Wi-Fi 也关掉。它和电脑、手机其实是并排接在主路由下面的，不是谁套在谁后面。区别只在于，想走旁路由的设备，得自己把网关和 DNS 改成 192.168.1.254。未修改网关的设备不使用旁路由的 IPv4 分流，该怎么上网还怎么上网；但后面关闭主路由 DHCPv6 和 RA 的操作会影响全屋，那一步后面会单独说。

这么弄有个好处，出问题好退。把测试设备的 IPv4 网关和 DNS 都恢复到改动前的值，我家两项都是 192.168.1.1；确认能正常解析、上网后，再停旁路由上的服务。这样退回去，不会把全家网络一起拖下水。

这里先把分流到底怎么决定说清楚，后面就不会绕。不是每次连接都拿域名去做决定：客户端先问旁路由上的 dnsmasq，dnsmasq 把命中域名的 IPv4 地址放进一个 nft 集合，pbr 再按连接的目的 IP 在不在集合里选出口。后面看到的 `server=` 是管这个域名去问哪个 DNS，`nftset=` 是管解析出的 IP 进哪个集合，GitContent 是管这个集合为什么会存在。两个域名共用一个 IP 时，按 IP 选出口就分不开它们；浏览器自己做 DNS 解析、不问 dnsmasq 时，IP 也进不了集合，这两处是这套办法天生的边界。

这次用的固件是官方 OpenWrt 23.05.5，内核 5.15.167。这只是我当时实验用的版本，不是说你现在也必须刷这个。这里得把话说重一点：23.05 系列已经结束安全维护了，后面发现的漏洞不会再给这个系列发修复，拿它长期对着网络跑，是带着已知风险在用。我当时是手头只有这台机器、先跑通再说，你真要跟着做，先去确认自己这台设备支不支持还在维护的版本，能上新版就别停在 23.05；要是设备太老、只有旧版可刷，那就得自己权衡这个风险，别稀里糊涂就刷了。官方的结束维护公告在这里：[OpenWrt 23.05 系列结束维护公告](https://lists.openwrt.org/pipermail/openwrt-announce/2026-December/000091.html)。另外从 23.05 直接升到更新的大版本，官方并不推荐硬升，刷之前先查清楚自己这台机器现在支持到哪、空间够不够，别照抄我的版本号。

分流这边用的是 pbr 1.1.6-22 加 dnsmasq-full，再配上 GFWList。Proton 那边单独注册了个免费账号，只给路由器用，省得和手机 App 抢那唯一一个连接名额。

## 旧固件折腾了一圈，最后还是刷了

HC5761 上原来那套系统是别人基于 OpenWrt 18.06 改的，版本号 R22.2.2。我一开始想得挺简单，换个软件源，把 WireGuard 装上不就完了，结果卡了半天。

先是空间不够。旧系统装了一堆我根本用不上的东西，什么 SSR、xray、frp，全在里面，剩下的闪存只有 924KB，WireGuard 加 pbr 根本塞不进去。

再就是内核对不上。旧系统内核是 5.4.175，能找到的源里配的是 4.14 的包。像 `kmod-wireguard` 这种内核模块，版本和 vermagic 哈希差一点都装不上，这不是换个源能解决的。官方源、中科大、清华、官方归档我都试了一遍，要么拉不到，要么拉到了也装不上，最后又恢复回原来的配置，白忙活。

所以对我这台机器来说，刷回官方固件反而是最省事的路。刷的是 23.05.5 的 sysupgrade 镜像，刷之前对了 SHA256，没问题才刷的。旧配置我备份了一份，160KB 左右，留在 Mac 上当个记录，但没指望能还原——18.06 和 23.05 的配置格式差太多，跨版本整包还原可能引入兼容问题，所以刷的时候没勾保留配置，刷完从头配。

刷完默认地址又变回 192.168.1.1，这里有个小顺序别搞错：先别急着把网线插回主路由，主路由也是这个地址，插回去就撞了。先用一根线直连电脑，把旁路由地址改成 192.168.1.254，再插回去，就没事了。

## 先让它安安静静待在局域网里

新系统起来后，我先只做了几件最基础的事：LAN 改成静态 192.168.1.254/24，网关 192.168.1.1，DNS 也填 192.168.1.1，DHCP 关掉，Wi-Fi 也关掉了。然后在防火墙里新建了一个叫 vpn 的区域，打开 Masquerading，允许 lan 转发到 vpn，这个是后面给 WireGuard 留的门，先建好。

这个区域当时是在 LuCI 里点的，后来 wgproton 建好之后，我一直没单独回头确认过它到底有没有挂对。12 月 8 号晚上在 HC5761 上跑了一次 `uci show firewall`，把跟 wgproton 有关的几行 grep 出来看，下面是在 HC5761 上看到的输出：

```text
firewall.@zone[2].masq='1'
firewall.@zone[2].network='wgproton'
firewall.@forwarding[1].src='lan'
firewall.@forwarding[1].dest='vpn'
```

zone[2] 里挂的确实是 wgproton，Masquerading 开着，lan 到 vpn 的转发也在。这一步算是对上了，之前一直悬着没单独记一次，这次补上。

做到这里，旁路由其实什么流量都还没接管，就是局域网里多了一个地址。你能用 192.168.1.254 打开它的管理页面，它自己能 ping 通主路由、能 ping 通外网，其他设备上网也一切正常——如果这一步全家就断网了，先别往下走，八成是 DHCP 没关干净或者地址撞了。

![Status 总览](/images/hc5761-proton-bypass-router/01-status-overview.png)

*基础配置完成后的 Status 页：固件是官方 OpenWrt 23.05.5，地址已经是 192.168.1.254，两个 Wi-Fi 也都是关着的。*

## 装包，只装用得上的

这台机器只有 16MB 闪存，装东西得抠着来。官方源在我家网络下不太稳，经常失败，后来换成中科大镜像才顺畅。下面这些都在 HC5761 上执行：

```bash
# 在 HC5761 上
sed -i 's|https://downloads.openwrt.org|https://mirrors.ustc.edu.cn/openwrt|g' /etc/opkg/distfeeds.conf
opkg update
opkg install wireguard-tools luci-proto-wireguard pbr luci-app-pbr coreutils-base64
opkg remove dnsmasq
opkg install dnsmasq-full
```

`coreutils-base64` 别漏，后面解 GFWList 要用 `base64 -d`，系统自带的不行，漏了脚本会直接卡在那一步，我就是漏过一次才记住的。

最后两行是把系统自带的 dnsmasq 换成完整版，我装到的是 2.90-2。这一步要放在配分流之前，后面要用它的 nftset 功能——把域名解析出来的 IP 写进 pbr 的集合里，原版 dnsmasq 没这个本事。换完先确认一下它能正常起、家里设备解析没受影响，再往下走。

装完顺手看一眼 `df -h`，还有余量就行。要是只剩几百 KB，先卸几个不用的包再继续，别硬往下配。

## WireGuard 这段，节点得挑

去 Proton 后台生成一份 Router 类型的 WireGuard 配置，下载下来。免费版能生成这个配置，也能用在路由器上，官方页面写得很清楚，不过节点和账号的限制以后会不会变，我不敢保证，你真要做的时候再去页面上确认一眼。

配置填到路由器上，接口我起名叫 wgproton，地址 10.2.0.2/32，DNS 10.2.0.1，Keepalive 填 25。Peer 的 Endpoint 我最后用的是某个美国免费节点，地址和端口这里用占位代替，Peer 公钥和接口公钥也用占位代替，不贴真实值。密钥类的东西只应该留在路由器本地，截图、聊天、博客里都不该出现真实值。

![Interfaces](/images/hc5761-proton-bypass-router/02-interfaces.png)

*wgproton 建好之后，Interfaces 里能看到它和 lan 并排在列表里，地址是 10.2.0.2/32。*

有个选项特别关键，`Route Allowed IPs` 千万别勾。Allowed IPs 我写的是 0.0.0.0/0，意思是这个 Peer 什么流量都能接，但不勾那个选项，它就不会自作主张给你加一条走隧道的默认路由。默认路由还走主路由，具体哪些流量进隧道，后面交给 pbr 说了算。旁路由要是把默认路由抢了，主要受影响的是经过它的那些流量，排查起来会很乱，所以这一步别图省事。

节点这事我也试错了。有两个美国免费节点在我路由器上就是不握手，接收流量一直是 0，换到另一个美国免费节点就好了。我没深究到底是节点的问题还是当时网络的问题，反正握不上就换一个，别死磕，也别一上来就怀疑自己全配错了。

还有个教训，改 Peer 别在 LuCI 网页里改。我试过，页面上看着保存了，实际上 UCI 里根本没变，还莫名其妙多出几个空 Peer，越改越乱。后来我都用 SSH 进去用 UCI 改，改完 `uci commit network` 再 reload 一下网络，靠谱多了。下面在 HC5761 上执行：

```bash
# 在 HC5761 上
uci commit network
/etc/init.d/network reload
wg show wgproton
```

握手成功的时候，`wg show` 大概长这样，有握手时间，收发也都不是 0：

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

*LuCI 里的 WireGuard 状态页也是同一个意思：最近一次握手就在几十秒前，收发流量都不为 0。*

这里插一句，`42 seconds ago` 是说最近一次握手是 42 秒前发生的，不是我握手花了 42 秒。这个区别后面重启那段还会提到，我当时就差点理解错了。

你做到这一步，如果握手一直是 Never，先换节点，再回头查 Peer，别急着往下配 pbr。隧道本身都不通，后面配得再对也没用。

## pbr 有两个地方不改不行

旁路由没有正经的 WAN 口，pbr 默认会一直等 WAN 的网关，等不到就起不来。得手动告诉它一声。下面在 HC5761 上执行：

```bash
# 在 HC5761 上
uci set pbr.config.procd_wan_interface='lan'
uci set pbr.config.resolver_set='dnsmasq.nftset'
uci commit pbr
```

第一行是让它拿 lan 当 WAN 用，第二行是为后面按域名分流做准备，不改成 `dnsmasq.nftset`，域名规则基本没法可靠工作。

pbr 启动的时候，LuCI 里会飘红，写着 `Setting up routing [✗]`，我一开始以为彻底失败了，后来去看了实际的路由表和 nft 规则，发现有部分是误报。所以别光看那个红字下结论，去看表里到底有没有东西。

正常的时候，wgproton 对应的那张策略路由表里应该有一条 `default via 10.2.0.2 dev wgproton`。不过光有这一条也不能说明流量就一定能进隧道，还得看标记、接口、防火墙转发是不是都正常。而且这张表的编号每台机器可能都不一样，我这台是 257，你那边可能是别的数，别照抄编号。

这里有个顺序，之前我自己就绕错过，你别跟着绕：光装好 pbr、光有 wgproton 接口，`nft list sets` 里是不会凭空冒出那个集合的。集合是 pbr 在处理一条真正指向 wgproton 的策略时才生成出来的。所以这一步先去 LuCI 的 Services → Policy Routing 里建一条策略，名字就叫 GitContent，目标先填 `raw.githubusercontent.com` 和 `githubusercontent.com` 这两个域名，出口选 wgproton，保存、启用，再重启一次 pbr。为什么偏偏是这两个域名、这条策略后面为什么不能删，后面清理那一节会讲，这里先把它建出来，不然下一步你去查集合，只会查个空，还以为自己哪配错了。

![pbr 策略](/images/hc5761-proton-bypass-router/04-pbr-policies.png)

*pbr 的策略页，启用的只有 GitContent 这一条，两个域名都指向 wgproton；上面那几行 gateway 报错就是前面说的误报。*

建好之后再看三件事对不对：pbr 服务是 running 的，`nft list sets` 能看到它给 wgproton 生成的集合（名字形如 `pbr_wgproton_4_dst_ip_...`，后缀每台机器不一样），路由表里那条默认路由不是 `unreachable`。三件都对上，再往下走。

## 卡住我的不是路由，是解析

隧道通了之后，我先粗暴地测了一下，让 Mac 的流量全走隧道，Google 能打开，说明隧道没问题。但这不是我想要的，我想要的是按域名走，全走隧道太浪费了，也没必要。

一改成按域名，问题就来了。Google 解析出来的地址连不上。

我用两个 DNS 分别查了一下。下面两条都是在 Mac 上敲的，是当时的排障记录，不是现在照抄就行的验收步骤。第二条有个前提得先交代：Mac 直接问 10.2.0.1，查询得先经网关到 HC5761、再进隧道才到得了，所以那时 HC5761 上去 10.2.0.1 的 /32 路由和隧道本身都得是通的，这个前提后面配路由那一步才正式写进 UCI，当时不通的话这条根本问不到。

```bash
# 在 Mac 上（当时排障记录）
dig www.google.com @192.168.1.1
dig www.google.com @10.2.0.1
```

两边返回的地址不一样。用主路由 DNS 查到的那组，连过去要么超时要么被重置；用 Proton 的 10.2.0.1 查到的那组，能连通。我不敢直接说前一组就是被污染了，只能说在当时那个网络环境下，它确实连不上。反正结论很朴素：想走隧道的域名，你得让它用隧道里的 DNS 去解析，光把路由指过去没用，解析到一组连不通的地址，路由再对也白搭。

这里还有一条路径别和上面混了：Mac 问 192.168.1.254、再由 HC5761 上的 dnsmasq 转发给 10.2.0.1，和 Mac 直接问 10.2.0.1，测的不是一回事。前者多走了 dnsmasq 这一层，验的是转发和后面 IP 进集合那条链；后者绕开 dnsmasq，只验 Proton DNS 本身返回什么。后面集合验证里在 Mac 上问 .254 的那条，才是现在可以照着执行的验收步骤。

还有个小插曲，`curl` 的时候它会先去试 IPv6，卡很久，我差点以为隧道又断了。后来发现是我这边根本没有能用的 IPv6 出口，它试完超时自己会落回 IPv4。遇到 curl 卡住，先结合 dig 和 `wg show` 一起看，别光看 curl 就慌。

所以分流这事得两件一起做：一是解析走对，二是解析出来的 IP 得被送进 pbr 的集合里，流量才会真的进隧道。少一件都不行。

## 先手写几个域名，试试水

全量上 GFWList 之前，我先手写了几个最常用的域名，在 dnsmasq 里指定它们用 10.2.0.1 解析：

```text
/google.com/10.2.0.1
/google.com.hk/10.2.0.1
/youtube.com/10.2.0.1
/github.com/10.2.0.1
/raw.githubusercontent.com/10.2.0.1
/githubusercontent.com/10.2.0.1
```

这是在 LuCI 的 DHCP and DNS 设置里填的，上面就是它最后生成的样子。

![DNS Forwards](/images/hc5761-proton-bypass-router/05-dns-forwards.png)

*清理完之后，DNS Forwards 里最后只留下两个 GitHub 相关的域名，都转给 10.2.0.1 解析。*

但这里有个特别容易搞混的地方，我当时就搞混过，后来才想明白：上面这几行只有 `server=` 的意思，它只决定这个域名去问哪个 DNS，**不会自动把解析出来的 IP 塞进 pbr 的集合**。IP 进不进集合，是另一行 `nftset=` 说了算的。没有那一行，你查 `google.com` 查得再对，也别指望能在集合里看到它的 IP——不是你配错了，是这一步本来就没做这件事。

不过在查任何域名之前，还有一条路由得先写好、先让它生效，不然下面的查询从第一步就会卡住：去 10.2.0.1 本身的流量，得明确走 wgproton，不然发给 Proton DNS 的解析请求自己都发不出去。用 `ip route add` 临时加一条也行，但重启就没了，我直接写进了 UCI。下面在 HC5761 上执行：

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

注意中间那行 reload：`uci commit network` 只是把配置存下来，不等于正在跑的网络已经用上了新路由，存完不重载，后面查什么都是白查。reload 完先看最后一行命令的输出，得明确写着走 `wgproton`，比如 `10.2.0.1 dev wgproton src 10.2.0.2` 这个样子，才算这条路由真的生效了；要是它还显示走主路由那边，先停在这里把路由弄对，别急着往下查域名。

还有一件事也要在这一步一起确认：网络 reload 之后，pbr 有没有跟着受影响。先看 pbr 还是 running、前面那个集合还在不在、wgproton 那张表里还是 `default via 10.2.0.2 dev wgproton` 而不是 unreachable。这三样有一项对不上，就先处理 pbr，别往下查域名——不然查不进集合，你分不清是 DNS 的问题，还是 pbr 已经被 reload 弄乱了。后面查 A 记录、再看 A 记录进没进集合那半截，我 12 月 8 号晚上又复验了一遍，具体查到的地址写在下面集合验证那段。

路由确认生效了，这才轮到集合验证。先走最短路径，别一上来就拿 `google.com` 来查，也别先去选方案、先建临时策略。这一阶段就查 GitContent 已经包含的 `raw.githubusercontent.com`：它已经在前面那条 GitContent 策略里了，pbr 就是冲着它才生成了那个集合。查的时候只查 IPv4 的 A 记录——这一篇生成的就是 IPv4 的集合，查到 AAAA 也塞不进去，反而容易把自己绕晕。先在 Mac 上向 `.254` 查它的 A 记录，再到 HC5761 上确认返回的 IP 进了 GitContent 集合，这两条就是现成的验收命令：

```bash
# 在 Mac 上，只查 A 记录（现在可执行的验收步骤：问 .254，由 dnsmasq 转发给 10.2.0.1）
dig @192.168.1.254 raw.githubusercontent.com A +short

# 在 HC5761 上，看刚查到的 IP 有没有进集合，集合名换成你自己的
nft list set inet fw4 pbr_wgproton_4_dst_ip_你自己的后缀
```

第一条会返回一串 IPv4 地址，挑其中一个，去第二条的输出里找，找得到，就算这一关过了。12 月 8 号晚上我就是这么复验的：Mac 上 `dig @192.168.1.254 raw.githubusercontent.com A +short` 返回了 `185.199.108.133`、`185.199.109.133`、`185.199.110.133`、`185.199.111.133` 这四个地址；回 HC5761 上查 `nft list set inet fw4 pbr_wgproton_4_dst_ip_cfg096ff5`，这四个 IP 都能在集合里找到。解析出来的地址确实进了 GitContent 那个集合，这条链对上了。两个 DNS 返回的地址不一样，是当时我这边出现过的现象，不是必要条件，有时候返回同一组地址也可能是正常的，别拿这个当成败标准。当时测下来，经 10.2.0.1 解析之后能连上，curl 返回 200，`wg show` 里的收发也在涨；集合被填上也只能证明解析结果进了集合，能连通不等于已经证明流量走了哪个出口，那一层后面单独说。

这一步走通之后，再说可选的扩展：`google.com`、`youtube.com` 这种不在 GitContent 里的，这一阶段想让它们也进集合，两个办法挑一个就行。一是照 GitContent 的样子，再给它们建一条指向 wgproton 的 pbr 策略；二是手动给它们补上成对的配置，每个域名 `server=` 和 `nftset=` 两行都写，集合名换成你自己机器上那一个，别抄我的后缀：

```text
server=/google.com/10.2.0.1
nftset=/google.com/4#inet#fw4#pbr_wgproton_4_dst_ip_你自己的后缀
server=/youtube.com/10.2.0.1
nftset=/youtube.com/4#inet#fw4#pbr_wgproton_4_dst_ip_你自己的后缀
```

按第二种办法补了的话，也可以顺带用同样的命令查一下它们进没进；没补就别拿它们当这一关的验收标准。不想在这一步折腾也行，`google.com` 它们等下一步上 GFWList 脚本之后再说——脚本给每个域名生成的本来就是 `server=` 加 `nftset=` 成对的两行，到那时候它们自然就进集合了。

要是你选了第一个办法、另建了一条 Google 或 YouTube 的测试域名策略，这里先记一笔：第一次跑更新脚本之前，先把这条临时策略删掉，只保留 GitContent。原因很实在，多一条指向 wgproton 的策略就可能多出一个候选集合，脚本发现多个候选集合会直接退出、不更新。删完再确认一次 `nft list sets` 里只剩 GitContent 对应的那一个集合，再往下跑脚本。

## 上 GFWList，结果文件写了没人读

手写几个还行，几千个域名靠手写不现实，最后还是得让 GFWList 自动生成。走到这一步，前面的准备应该都齐了：dnsmasq-full 已经装好、GitContent 已经建好、集合已经能查到，也已经拿 GitContent 里的 `raw.githubusercontent.com` 确认过解析结果能把 IP 填进集合。少任何一样，先回去补，别急着部署脚本，不然脚本跑起来只会报集合找不到，或者生成了配置也没人往集合里填。到了这一步，脚本会给其余域名批量生成 `server=` 和 `nftset=` 成对的配置，前面只有转发、没进集合的那些域名，到这里才算补齐。

更新脚本放在 `/usr/bin/gfwlist-update.sh`，完整代码我放在文末附录里了，这里就不贴全了，说一下它干什么就行：每天去 GitHub 上把 GFWList 拉下来，Base64 解开，只挑里面 `||domain` 这种格式的域名，去重排序，我那次一共挑出来 4145 个。然后给每个域名生成两行配置，一行让它用 10.2.0.1 解析，一行把解析结果写进 pbr 的集合。生成出来大概是这样：

```text
server=/google.com/10.2.0.1
nftset=/google.com/4#inet#fw4#pbr_wgproton_4_dst_ip_cfg096ff5
server=/youtube.com/10.2.0.1
nftset=/youtube.com/4#inet#fw4#pbr_wgproton_4_dst_ip_cfg096ff5
```

那个集合名后面的后缀是 pbr 按配置算出来的，每台机器都不一样，你得去 `nft list sets` 里找你自己的，别照抄我的。

这里还有个先有鸡还是先有蛋的问题：脚本要去 `raw.githubusercontent.com` 下载列表，可这个域名本身就得走隧道才能好好下载。所以前面手写的那两个 GitHub 相关的域名和前面建好的 GitContent 策略必须留着，它为集合和客户端设备的分流提供基础，不然集合都生成不出来。不过光有 GitContent 还保证不了脚本自己能下载，路由器本机流量不走那套转发标记，脚本自己的下载还得靠下一段说的下载主机路由，两件事别混成一件。

后来又发现，光留着还不够稳。12 月 12 号之前，脚本自己去拉 `raw.githubusercontent.com` 还是时通时不通，有时候好好的，有时候就卡在下载那一步。查下来原因有点绕：pbr 那套标记是给转发流量用的，电脑、手机经过旁路由的流量会被打上标记送进隧道；可路由器自己发出的流量不走转发这条路，自然也不会被标记，它去连 `raw.githubusercontent.com` 其实是直连，直连被挡，下载就失败。也就是说，设备上网没问题，不代表路由器自己拉文件也没问题，这是两条不同的路。

我从一开始就不想手工维护这些 IP。给 `raw.githubusercontent.com` 手工加几条路由，当天就能用。可这个域名今天解析到这几个 IP，过几天可能就换了。我不想以后下载一出问题，就登上路由器查 IP、补路由；每次只加不删，时间一长，表里还会留下一堆早就用不上的旧地址。所以我让脚本每次先查一遍 DNS，拿到这次的地址，再清掉上次为下载加的那批路由，按新结果重新加一遍。哪天 DNS 没查到，就先留着旧的。

解法就是让脚本自己先把下载要走的路铺好，我管这一步叫下载主机路由刷新，后面会说为什么不把它的作用说大。每次运行，脚本先通过本机 dnsmasq 解析 `raw.githubusercontent.com`，确认真的解析到了，才动手清旧、加新，给新解析到的每个 IP 加一条 /32 路由走 wgproton。这样脚本后面再下载，就明确走隧道了，不用再靠运气。这里日志要这么读：逐个地址检查时都没有出现 `not via wgproton`，才说明本轮解析到的地址都已确认走隧道。脚本最后输出的 `N active` 只统计检查通过的地址数，要和本轮解析到的地址数对照看——比如解析到 5 个、只通过 4 个，它会先报一条告警，再输出 `4 active` 然后继续下载，只看最后那个计数，分不清预期到底是 4 还是 5。重启之后这些临时路由会自己消失，下次脚本运行又会自动加回来，所以不用写进 UCI 持久化。

这里有两种 /32，别混成一种：一种是到 10.2.0.1 的持久路由，写在 UCI 里，供旁路由自己向 Proton 查 DNS，要长期留着；另一种是到 `raw.githubusercontent.com` 当前地址的临时路由，供旁路由自己下载列表，查到新地址就换掉。前者先通，后者才有机会被解析出来，脚本每次刷新的是后一种，前一种它不碰。

顺序这里千万别反。先解析成功、确认拿到 IP，再清旧路由；反过来先清后解析，解析一失败，旧的没了、新的没加上，脚本就把自己清成空的了，我差点就这么写。

附录里放的就是我实际在路由器上用的这一版，不另提供别的实现。它的清法很直接：解析确认拿到新地址之后，枚举主路由表里所有走 wgproton 的 /32 主机路由，除了去 Proton DNS 的 10.2.0.1 那条，其余全清掉，再按这次解析到的地址重新加一遍。默认路由、LAN 路由不碰，pbr 自己那张表（我这台是 257）也不碰。加完逐条用 `ip route get` 验一下是不是真的走 wgproton，正常时输出一行刷新了几条，一眼能看出来成没成。只处理 `raw.githubusercontent.com` 这一个域名。

这套清法对我够用，是因为我这台路由器上走 wgproton 的 /32 本来就只有脚本为下载加的这批，没有别的服务在用。但这不是对所有人都成立的前提：你要是手动为其他服务配过走 wgproton 的 /32 路由，这个全清会把它们一起删掉。真有这种需求，别直接照抄这一段，自己改成只清你确认属于下载的那批。我这里只放我自己在用的版本，为什么这么设计、边界在哪写清楚，读者有不同需求自己去调整。

还得把这一步的前提说清楚，不然容易让人误会它什么都能兜住。它能刷新，前提是这几样本来就得是好的：本机 dnsmasq 能正常工作、去 10.2.0.1 的转发是通的、WireGuard 隧道本身是活的、系统时间没跑偏、证书验证能过。少一样，它连域名都解析不出来，后面就无从谈起。尤其是 DNS 本身坏了的时候，它救不了自己，得先人工把 DNS 恢复了再说。所以它就是个下载主机路由刷新，不是能独立兜住所有故障的完整机制。

先别急着给脚本加定时任务，顺序反了很容易出事：一个还没验收过的脚本要是先挂上每天自动跑，半夜跑坏了你都不知道。先把版本这件事说清楚，再手动验一遍，都过了再挂 cron。

还有一件事得赶在第一次运行 `gfwlist-update.sh` 之前做完，别等验收的时候才发现：先确认 dnsmasq 到底读不读脚本生成文件所在的 `/etc/dnsmasq.d`。我这台机器上它默认读的是 `/tmp/dnsmasq.d`，不把 `/etc/dnsmasq.d` 加进去，脚本把文件写得再对，也没人读，集合自然填不上。先查一下现在读的是哪儿。下面在 HC5761 上执行：

```bash
# 在 HC5761 上
uci show dhcp | grep -i conf
grep -i "conf-dir" /var/etc/dnsmasq.conf.*
```

输出里要是没有 `/etc/dnsmasq.d`，就先配好 `confdir=/etc/dnsmasq.d`，重启 dnsmasq，再往下跑脚本。这个目录本身可能还不存在，所以先建目录，再加配置。下面也在 HC5761 上执行：

```bash
# 在 HC5761 上
mkdir -p /etc/dnsmasq.d
uci add_list dhcp.@dnsmasq[0].confdir='/etc/dnsmasq.d'
uci commit dhcp
/etc/init.d/dnsmasq restart
grep -i "conf-dir" /var/etc/dnsmasq.conf.*
```

重启完先看最后一行：输出里确实出现 `/etc/dnsmasq.d`，这一小节就算自己验过了；没有出现就先停在这里查，别往下跑脚本。

顺序就是先配好这个目录，再第一次跑脚本，跑完再验收解析和集合。后面我还会讲当时文件写了没人读的经过，那是我实际踩到的顺序，你照着做的时候别再走那一遍。

说到这个脚本，验证状态得说准，别笼统说一句都跑通过了。附录这份是去掉一步只跟我自己环境有关的处理之后的公开版，核心流程 2026 年 12 月 12 号已经在路由器上实际运行验证过：下载主机路由刷新 5 条生效、自定义域名合并后一共 4151 个域名、官方列表直拉能通，集合还是 `pbr_wgproton_4_dst_ip_cfg096ff5`，最后正常退出；更早 12 月 8 号晚上也手动跑过一次，写出 4145 个域名，同一天手机在关闭 IPv6 后也恢复了。失败分支没有逐个模拟过——下载失败、集合找不到、dnsmasq 起不来、pbr 集合消失这些分支，代码里怎么写是一回事，真出故障时会不会完全按预期走，我没有逐个造故障验过，别把正常流程跑通当成失败分支也验过了。备份和替换返回值检查加入之后，我又在 12 号晚上在路由器上重新运行了一次新版脚本，正常流程跑通了：下载主机路由刷新 5 条、官方列表直拉第一次就成功、自定义域名合并后还是 4151 个域名、替换成功打印了 `wrote`，GitContent 也正常。它的失败分支同样没有模拟过，尤其是这次改的替换失败分支没有模拟过，别把这次正常流程跑通当成失败分支也验过了。这里顺带说清脚本怎么数候选集合：它数的是 `nft list sets` 里名称匹配 `pbr_wgproton_4_dst_ip` 的 nft 集合个数，不是 pbr 策略的条数。跑的时候有两处要留意：一是 pbr reload 之后，生成的集合名和集合里的内容，还跟不跟 dnsmasq 配置里写的一致，名字要是对不上，配置写得再对也没人往里填；二是那个 DNS 健康检查，它默认 dnsmasq 就在本机 `127.0.0.1` 上、而且拿 `google.com` 去试解析，我这台机器上就是这么跑通的。换个环境不一定成立，你要是照着用，先确认这两条在你那边的情况，别让健康检查本身误报。

脚本现在的失败处理是这么设计的，我把话说全一点，免得误会：GFWList 下载失败了它就退出，不动旧文件；找不到集合，或者找到好几个分不清哪个是对的，它也退出；解析出来的域名少得离谱，比如少于 100 个，它拒绝覆盖；生成的新文件会先让 dnsmasq 自己检查一遍语法，过不了也不替换。替换那两步也各查了一次返回值：备份旧配置的 `cp` 失败，就提示备份失败并退出，旧配置保留，不往下替换；替换新配置的 `mv` 失败，会退出并保留备份、打印备份路径供手动恢复，不删备份。新文件是在 `/tmp/gfwlist` 里生成、再 `mv` 到 `/etc/dnsmasq.d` 的，两处可能不在同一个文件系统，复制途中写满时旧目标文件可能已经受损，所以替换失败会退出，此时应检查目标文件，必要时从备份恢复，不能想当然认为旧配置还在；只有替换真的成功了，才打印那行 `wrote`。这个替换失败分支没有模拟过。这道检查是冲着写入失败来的：这台机器只有 16 MB 闪存，闪存写满之类的情况下，`cp` 或 `mv` 写不进去是有可能的，要是不查返回值，脚本会接着往下跑、照样打印 `wrote`，后面的解析检查拿旧配置也能通过，人就会以为新列表已经生效，其实根本没写进去。配了自定义列表地址的时候不一样：自定义列表下载失败不会退出，它会丢掉这次的自定义域名，只用 GFWList 继续生成、覆盖配置。风险也明说：半夜网络抖一下，第二天那几个自定义域名就可能改走直连或解析不到，要等下一轮拉成功才合并回来。我实际在用的就是这个行为，没做失败保留旧配置那套，你介意这个风险就自己改脚本。

回滚范围得说准，别混成一句恢复备份。这里只有一层文件回滚：真替换了新文件，但 dnsmasq 没起来——不只看进程在不在，还会实际查一次解析，查不通同样算没起来——就把备份的旧配置恢复回去，再重启 dnsmasq。dnsmasq 检查一过，备份就删了，后面不再留着。pbr 那边不看退出码，这台单臂旁路上它每次都会报那几行 gateway 失败、返回非零，哪怕策略其实已经装好了，拿退出码判会把成功误报成失败，12 月 8 号晚上我就是这么被误报了一次。所以改成 reload 完查集合在不在，查的时候还得等几秒、重试几次——12 月 7 号和 8 号都碰到过 restart 完立刻查是空的、过一会儿才有的情况，查太快同样会误报。要是集合最后还是不在，脚本只是报错退出，不恢复旧配置：这时新配置文件已经生效、备份也已经删了，pbr 的路由表和规则更谈不上自动恢复，都得人工去检查处理。集合存在也还需要检查路由表和实际出口。下载主机路由那边也没有回滚：新路由加不上，脚本只提示哪条没走 wgproton，旧路由已经清掉了，不会自动加回来，得人工处理或等下一轮重新跑。

还有一句得说在前面：前面说下载失败不动旧文件，说的只是那个配置文件不动，不等于整个系统状态一点没变。脚本一开始可能已经把下载主机路由刷新过了，路由表和跑之前不完全一样。除了这些我想到并处理了的情况，其他没预料到的失败还是可能把 DNS 弄出问题，所以跑完之后自己再查一个域名验一下，别完全撒手。

`confdir` 配好之后，手动验证就按这个顺序来，一步不过就停在那一步，别往下挂定时任务：先手动跑一次脚本，盯着输出，退出没报错；再看生成出来的文件，域名数量在几千这个量级，`grep -c '^server=' /etc/dnsmasq.d/gfwlist.conf` 数出来对得上，而且每个域名是 `server=` 和 `nftset=` 成对出现的；再实际查一次 DNS，拿一个列表里的域名用旁路由地址查，看能不能正常解析、解析出来的 IP 有没有进集合；最后看 pbr 那边，reload 或 restart 之后集合还在、路由表里那条默认路由还是 `default via 10.2.0.2 dev wgproton`，不是 unreachable。这四样都过了，才轮到定时任务。

都验过了，再加定时任务，每天凌晨 4 点自己跑。下面在 HC5761 上执行：

```bash
# 在 HC5761 上
echo '0 4 * * * /usr/bin/gfwlist-update.sh' >> /etc/crontabs/root
/etc/init.d/cron restart
```

定时任务到底有没有在凌晨真的跑过，得第二天看文件时间才知道，这个我当时没等到第二天去验，算是留了个尾巴。

### 文件明明生成了，dnsmasq 就是不读

这大概是整件事里最让我无语的一个坑。这一段是我当时实际踩到的顺序，前面让你在第一次跑脚本之前先配 `confdir`，就是为了别再走我这一遍；你要是已经配好了，这段当个故事看就行，不是让你到这里才第一次处理它。

当时脚本跑完了，文件也生成了，大小正常，4145 个域名都在里面躺着，可集合里一个 IP 都没有，Google 还是打不开。我盯着脚本看了半天，觉得逻辑没毛病。

后来去查 dnsmasq 实际生成的配置，才发现问题根本不在脚本。下面在 HC5761 上执行：

```bash
# 在 HC5761 上
uci show dhcp | grep -i conf
grep -i "conf-dir" /var/etc/dnsmasq.conf.*
```

它默认读的是 `/tmp/dnsmasq.d`，根本不读我放文件的 `/etc/dnsmasq.d`。文件放错地方了，写得再对也没人看，日志里也不会报错，就这么悄无声息地没生效。

当时改法就一行，也就是前面让你提前配好的那一行。下面在 HC5761 上执行：

```bash
# 在 HC5761 上
uci add_list dhcp.@dnsmasq[0].confdir='/etc/dnsmasq.d'
uci commit dhcp
/etc/init.d/dnsmasq restart
```

重启完在 Mac 上重新查一次，集合一下就被填上了。这个坑跟代码一点关系都没有，纯粹是默认目录和我想的不一样。你要是验收时集合还是空的，先去 grep 一下 conf-dir，确认前面那步真的生效了，比对着脚本逐行找 bug 快多了。

## 清理一下，只留一条有用的策略

测试阶段我另外建过两条临时策略，一条按域名测 Google，一条按我 Mac 的地址全量走隧道，就是为了对照着看链路通不通。验证完就没用了，我都删了。这里再提醒一次顺序：按域名那条要在第一次跑更新脚本之前就删掉，别等跑完脚本再清理，理由前面可选测试策略那段已经说了，多个候选集合会让脚本直接退出。最后留下的，就是前面为了让集合生成出来而建的那条 GitContent，目标是 `raw.githubusercontent.com` 和 `githubusercontent.com`，出口选 wgproton。留它主要是为了让集合生成出来、给客户端设备的分流提供基础；更新脚本自己能不能把列表下载下来，还得加上前面那段下载主机路由，光留 GitContent 不够。

GitContent 和那几千个 GFWList 域名是怎么扯上关系的，我一开始也绕了好一会儿，后来才理顺，你听我慢慢说：pbr 会给每条走 wgproton 的策略生成一个集合，GitContent 对应的就是前面那个 `pbr_wgproton_4_dst_ip_cfg096ff5`。GFWList 那几千个域名并没有一个个去建策略，那样 pbr 早累死了，它们是借了 GitContent 这个集合的光——更新脚本给每个域名写 `nftset=` 的时候，写的都是同一个集合名，dnsmasq 每解析一个域名，就把 IP 塞进这个集合，pbr一看 IP 在集合里，就按 wgproton 的出口处理了。说白了，几千个域名是搭了 GitContent 的顺风车。

所以这条策略千万别手贱删了，删了集合就没了，配置文件里几千行 `nftset=` 全指向一个不存在的地方，分流会整体失效，而且还不怎么报错，很阴险。

删完策略之后我特意看了一眼，集合名没变，还是原来那个，只是注释变成了 GitContent。还有个小提醒，你以后要是想改某条策略的地址，别用 `pbr.@policy[3]` 这种带下标的写法，策略删来删去，下标早就变了，改之前先 `uci show pbr` 按名字找到底是哪一段。

## GFWList 里没有的域名，想自己加怎么办

总有几个域名不在列表里，但你又想让它走隧道。这时候千万别直接往 `gfwlist.conf` 里加，那个文件每天凌晨会被脚本整个重写，你加的东西第二天就没了，我就是这么丢过一次才长记性的。

先查一下它是不是其实已经在里面了。下面在 HC5761 上执行：

```bash
# 在 HC5761 上
grep -Fi '/example.com/' /etc/dnsmasq.d/gfwlist.conf
```

核对输出里 `server=` 和 `nftset=` 两行都在，才算这个域名已经配好。别只用 `grep 'example.com'` 这种子串查法：文件里只有 `api.example.com` 时它也有输出，会把子域名误判成 `example.com` 本身已经配好。两行都在就不用管了。真没有，临时加一两个的话，就单独用一个文件，放在同一个目录，dnsmasq 会一起读，脚本也不会动它。每加一个域名，就在这个文件末尾追加这一对规则。下面在 HC5761 上执行；注意用 `>>` 追加，不要用 `cat >`，重复执行 `cat >` 会把文件截掉，之前加的域名就没了：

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

域名换成你自己的，每个域名两行都得写全，少一行都不完整。集合名也别照抄我这个后缀，去你自己的 `gfwlist.conf` 里抄一个现成的就行。这个 `custom.conf` 我现在定位成临时用的：临时想试一个域名、或者像后面测出口 IP 那样临时加一个，写这里最快，改完重启 dnsmasq 就生效。

要是你想加的根本不是域名，是一个纯 IP，那就别走 dnsmasq 这条路了，直接去 LuCI 的 Policy Routing 里，在对应策略的 dest_addr 后面把 IP 追加上就行。

长期维护的那批自定义域名，我后来换了个办法：单独放一个 `custom-domains.txt` 在公开仓库里，一行一个域名，就这么朴素：

```text
# 一行一个，# 开头的是注释，空行忽略
example.com
another.com
```

附录脚本里留了个 `CUSTOM_URL`，填上这个文件的 raw 链接，脚本每天运行时会把它拉下来，清洗一遍，和 GFWList 的域名合并去重，再一起生成配置。好处是改域名不用登路由器，在仓库里改一行、提交，第二天脚本自己就带上了；坏处也明显，域名是公开的，你要加的域名不方便公开的话，就别走这条，老老实实写路由器本地的 `custom.conf`。下载失败的时候脚本不会拿上次的残留文件凑数，它会丢掉这次的自定义域名，只用 GFWList 继续生成、覆盖配置。风险就是那几个自定义域名会暂时失效、改走直连或解析不到，等下一轮拉成功才合并回来；半夜抖一下就可能中招，我实际用的就是这个行为，介意就自己改成失败保留旧配置。`CUSTOM_URL` 不填就跳过这一段，不影响主流程。12 月 12 号我就是这么跑通的，合并完总数 4151 个域名。

## 重启了一次，然后翻车了

所有配置都跑通之后，我想着重启一次看看是不是都落盘了。重启之前我还特意一项项核对过，10.2.0.1 那条路由在，手写域名在，confdir 在，脚本和定时任务都在，觉得稳了才重启的。

重启完，隧道还在，`wg show` 显示最近一次握手是 42 秒前，收发也有。可在 Mac 上打开 YouTube，解析有结果，连接却超时：

```text
* Host www.youtube.com:443 was resolved.
*   Trying 142.251.157.4:443...
* connect to 142.251.157.4 port 443 failed: Operation timed out
```

回 HC5761 上查，集合里有 YouTube 的 IP，pbr 规则也在，最后发现是那张策略路由表不对劲。下面在 HC5761 上执行：

```bash
# 在 HC5761 上
ip route show table 257
# unreachable default
```

正常应该是 `default via 10.2.0.2 dev wgproton`，重启后它变成了 unreachable。我手动把 pbr 重启了一次，立刻就好了。下面也在 HC5761 上执行：

```bash
# 在 HC5761 上
/etc/init.d/pbr restart
sleep 5
ip route show table 257
# default via 10.2.0.2 dev wgproton
```

至于为什么会这样，我只能猜是启动顺序的问题，pbr 起来的时候 WireGuard 可能还没握完手。但我没有日志能证明这个猜测，下次再遇到我得把启动日志留下来，对一下 pbr 启动、接口起来、握手完成这三个时间点，才能下结论。现在能确定的只有一件事：手动重启 pbr 能恢复，这个我亲自试过，有效。

每次重启都得人跑去敲一遍命令肯定不行，这机器还在配电箱里躺着呢。所以我写了个候选的自动修复脚本，思路是不去猜要等多少秒，而是去轮询握手时间，握手是新鲜的、表又确实还是 unreachable，才去重启一次 pbr。脚本全文在附录 B 里。

但我必须说清楚，这个脚本还没装到路由器上跑过一次完整的重启验证，它现在就是个想法加一份写好的代码，别把它当成已经修好了。我之前还想过两个更简单的办法，后来一复盘发现都不靠谱，顺手写出来免得你也往坑里跳：一个是往 `/etc/rc.local` 最后追加一句 sleep 加重启 pbr，那个文件本来就以 `exit 0` 结尾，追加的命令在 exit 后面，永远执行不到；另一个是写个 hotplug 脚本，接口一 ifup 就 sleep 5 秒再重启 pbr，可 ifup 不等于握手完成，5 秒这个数字也是我拍脑袋的，没依据。

所以现阶段要是你重启后也遇到能解析、集合里有 IP、就是访问超时，先去查那张表，是 unreachable 就手动重启一次 pbr，这是目前唯一我验证过的恢复办法。自动修复等我回家多重启几次测过了，再回来把安装步骤补上。要是以后重刷固件，rc.local 和这个脚本会不会保留，取决于你用的升级和备份方式，别默认它们还在，动手前先确认一遍。

## 旁路由一开，公司 Grafana 打不开了

12 月 8 号晚上在家又碰到一个问题。Mac 的网关和 DNS 都改成旁路由 192.168.1.254 之后，公司内网的 Grafana（域名这里用 `grafana.example.com` 代替，就不贴真实的了），在 Chrome 里打不开，报 `ERR_NAME_NOT_RESOLVED`。这个服务平时是挂着 NetBird 访问的，把网关和 DNS 改回主路由 192.168.1.1 就一切正常。

一开始我先怀疑路由被旁路由抢了，所以没急着改配置，先只读查了一遍。在 Mac 上看去 Grafana 那个地址的路由：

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

OpenWrt 默认把这个保护打开，是有它的理由的。它防的是 DNS 重绑定攻击：一个公开域名，解析结果却指向私有 IP，浏览器要是真去连，就可能被外面的网站带到你内网的服务上，所以 dnsmasq 干脆把这种答案丢掉，不往外给。偏偏 `grafana.example.com` 就是这种情况，域名能公开解析，解析出来的 10.0.7.68 是 10/8 私有段，服务本身只能在 NetBird 里访问。从 dnsmasq 的角度看，这跟重绑定攻击长得一模一样，它没法分辨，所以就拦了，Chrome 自然报解析不到。主路由那边没拦，所以把网关和 DNS 都改回 192.168.1.1 就正常。

开还是关，我不替你决定，知道它为什么在那儿就行。保持默认开启也可以，代价就是这类公开域名指向内网地址的服务，走旁路由时解析不到，访问的时候把 DNS 切回去，或者干脆不用旁路由。要是只有个别域名需要放行，可以只给它加白名单，保护本身还留着。下面在 HC5761 上执行：

```bash
# 在 HC5761 上
uci add_list dhcp.@dnsmasq[0].rebind_domain='example.com'
uci commit dhcp
/etc/init.d/dnsmasq restart
```

我自己这边是排查完之后才关的。12 月 8 号晚上排查的时候，`uci show dhcp` 里 `rebind_protection='1'`，是开着的，Grafana 才被拦住；弄清楚原因之后，后来我选择把它关掉。下面在 HC5761 上执行：

```bash
# 在 HC5761 上
uci set dhcp.@dnsmasq[0].rebind_protection='0'
uci commit dhcp
/etc/init.d/dnsmasq restart
```

这是我自己的选择，不是在推荐你也这么做。关掉之后，上面那层防护就没了，公开域名解析到私有 IP 也会照常返回，我家里这个环境我能接受，你那边要不要接受，得你自己掂量。改完再查一次旁路由，能返回 10.0.7.68，Grafana 也能打开了。家里要是也有这种服务，或者挂着 NetBird 访问公司系统，旁路由开起来之后突然解析不到，先别怀疑隧道，去查一下是不是这个保护把答案吞了，至于查到了之后怎么处理，你自己定。

## 电脑通、手机不通

12 月 12 号又碰到一个更迷惑的：电脑这边 YouTube 打开得好好的，手机上就是不行。网关和 DNS 明明都指到旁路由 192.168.1.254 了，隧道也握着手，电脑能用就说明旁路由和分流本身没大问题，可手机就是打不开。

一开始我还怀疑是手机的网关没改对，或者 Wi-Fi 重连之后又变回去了，来回确认了几遍，没问题。后来才反应过来：这套旁路由从头到尾只做了 IPv4，可家里主路由还在发 IPv6，手机拿到 IPv6 地址之后，访问 YouTube 这类支持 IPv6 的站点，可能直接走 IPv6 出去了，根本不经过旁路由，自然也不进隧道。电脑这边没走 IPv6，或者没优先走，所以看起来一切正常。先把话说准：我没有抓包，也没有做 IPv6 出口对照，所以这只是很可能是 IPv6 绕过旁路由，不是已经实锤的结论；但关掉 IPv6 之后手机就好了，这个线索足够强，我就按这个方向处理了。说白了很可能不是手机坏了，是它绕开了旁路由，从另一条我没管的路上走了。

处理办法也直接：在主路由上把 DHCPv6 和 Radvd 关掉，不再给家里设备发 IPv6 地址。关完让手机断开 Wi-Fi 重新连一次，没有拿到可用的全局 IPv6 地址了，只能走 IPv4 经旁路由，YouTube 就好了。这里说的没有拿到，指的是可用的全局 IPv6 地址，设备上仍可能留着链路本地地址，那个不出本地网段，不影响这里的判断。电脑那边也顺带确认了一下，同样是没有可用的全局 IPv6 地址了，仍能看到链路本地地址。

有两点提醒一下。一是关 DHCPv6 和 Radvd 是全屋生效的，不只是这一台手机，家里所有设备以后都不会再拿到主路由发的 IPv6 了。你家要是有东西真依赖 IPv6，比如某些直连、远程访问的玩法，关之前先想清楚，或者换个思路，只让需要走旁路由的设备不走 IPv6，别一刀切。我家里没这个依赖，所以我直接关了，你那边自己权衡。

二是排查手机这类问题时，顺带看一眼私密 DNS。安卓的私密 DNS、浏览器自己的安全 DNS，都会绕过旁路由的 dnsmasq，解析不走它，后面那套按域名分流就无从谈起，表现出来也可能是电脑通、手机不通，或者时通时不通。我这次最后按 IPv6 这个方向处理、结果也对上了，但排查顺序上，这两个都值得一起查，免得只盯着一个。

这事也给我提了个醒：前面说这套方案只做了 IPv4，不是说 IPv6 不存在就不管了。只要主路由还在发 IPv6，设备就可能自己从那边绕出去，你还以为分流在工作。真在意流量走向，IPv6 这条路要么关掉，要么也纳入分流，不能假装它不存在。

## 到底测到了哪一步

12 月 6 号晚上 11 点多，我做过一次简单的对照，Google、YouTube 用旁路由查完再 curl，都是 200，百度也是 200。当时挺高兴，觉得成了。

冷静下来想，DNS 有结果加上 HTTP 200，只能说明网站回话了，并不能证明流量到底是从隧道出去的，还是从主路由出去的。要真想证明，得去查出口 IP。这一层我当时没做完，12 月 8 号晚上回家才补上。

一开始我想拿 `ifconfig.me` 测，它会直接返回访问者的出口 IP，看着挺合适。结果在 Mac 上跑 `curl https://ifconfig.me`，返回的是一个 IPv6 地址——这套旁路由只做了 IPv4，IPv6 根本不进隧道，拿这个结果看走向没有意义。加上 `-4` 强制走 IPv4 再跑，`curl -4 https://ifconfig.me` 等了 75 秒超时，连不上。直连都访问不了的域名没法做对照，测出来也分不清是隧道的作用还是它本身就这样，这个先排除了。后面测出口，我都加 `-4`。

换了两个只返回 IP 的小服务试。下面在 Mac 上执行，这组是当时的历史测试，原命令就保留这样，当时没有记录 Mac 上有没有开代理：

```bash
# 在 Mac 上（当时历史测试，未记录代理状态）
curl -4 https://api.ipify.org
curl -4 https://checkip.amazonaws.com
```

你要是现在自己复验，别照抄上面那组，用这一条：在 Mac 上执行 `curl -4 --noproxy '*' https://checkip.amazonaws.com`。`-4` 只限制地址族、强制走 IPv4，它管不住代理；环境里要是有 `HTTPS_PROXY` 或 `ALL_PROXY`，curl 仍可能先走本地代理，返回的就不是这条网络路径的出口了，所以复验时把 `--noproxy '*'` 加上。

前一个返回的是隧道出口 IP，这里用占位记作 <隧道出口 IP>，就是那个美国免费节点的出口；后一个返回的是家里宽带的出口 IP，占位记作 <家里宽带出口 IP>，两个不是同一个地址。去 HC5761 上查了一下，`ipify.org` 本来就在 GFWList 里，`gfwlist.conf` 里有它那两行，所以 `api.ipify.org` 直接走隧道是预期的，单看它还不算对照。`checkip.amazonaws.com` 不在 GFWList 里，这时候走的是直连，正好拿它做对照域名。

把这个域名临时加进前面说的那个自定义文件 `/etc/dnsmasq.d/custom.conf`，注意是追加，别把里面原有的自定义域名覆盖掉。下面在 HC5761 上执行：

```bash
# 在 HC5761 上
cat >> /etc/dnsmasq.d/custom.conf <<'EOF'
server=/checkip.amazonaws.com/10.2.0.1
nftset=/checkip.amazonaws.com/4#inet#fw4#pbr_wgproton_4_dst_ip_cfg096ff5
EOF
/etc/init.d/dnsmasq restart
```

加完规则等了几秒，我在 Mac 上又用同一条 `curl -4` 命令查了一次。同一个域名，刚才返回的还是 <家里宽带出口 IP>，这次已经变成了 <隧道出口 IP>。我又查了它的 A 记录：在 Mac 上 `dig @192.168.1.254 checkip.amazonaws.com A +short` 返回的地址里有 `32.200.12.157`、`34.192.120.198`，去 HC5761 上查 `nft list set inet fw4 pbr_wgproton_4_dst_ip_cfg096ff5`，这两个 IP 在集合里也找得到。这个结果跟我预期的一样。这验的是这个对照域名和这套机制本身，GFWList 里几千个域名我没有逐个去对出口，那个就不吹了。

测完把临时加的那两行删掉，别留在配置里。下面在 HC5761 上执行：

```bash
# 在 HC5761 上
sed -i '/checkip.amazonaws.com/d' /etc/dnsmasq.d/custom.conf
/etc/init.d/dnsmasq restart
```

有一点提醒一下：删掉配置、重启 dnsmasq，不等于这个域名立刻就变回直连，它解析出来的 IP 可能还留在集合里没过期。所以刚删完别马上拿它反过来验直连，带着残留状态测，很容易验错。

日常使用那一层，12 月 6 号刚在手机上试过，有个真实反馈可以补上：免费节点的实际速度会受服务器负载和线路影响。X 刷起来流畅，视频加载稍有延迟，但不影响我用。YouTube 我当时没在手机上正经测过，前面那些 200 只是 curl 层面的连通性检查；到 12 月 12 号把 IPv6 那个坑填上之后，手机上 YouTube 能打开了，但长时间播放、清晰度这些我还是没正经测，就不吹了。Proton 官方的说法也和我之前以为的不一样，我顺手更正一下：免费版并不主动限制速度或流量，只是免费服务器负载会影响实际速度；它也不会阻止免费用户访问流媒体，只是不保证某些流媒体服务一定可用。说到底，HC5761 本身是台老机器，我对它的预期就是够用就行，X 能顺滑用，这个目标已经达到了。

还有几件事我干脆就没测，列出来你心里有个数：浏览器开了安全 DNS 也就是 DoH 的时候，它可能根本不走 dnsmasq，我这套分流就绕过去了，我没验；IPv6 我也没做分流，这篇从头到尾只做了 IPv4，我是直接在主路由上把 DHCPv6 和 Radvd 关了，前面那节写了，你那边要是 IPv6 是通的、又不关，它可能会从 IPv6 那边绕出去；VPN 断了的时候，命中规则的流量到底是直接被掐掉还是会回落到直连，我也没试；还有那种好几个域名共用一个 IP 的情况，基于 IP 的集合可能会误伤别的访问，这个我也没细究。

速度这事我就不单独测了，测出来也仁者见仁。真需要高速的话，这条链从头到尾就不成立：HC5761 本身是 100M 网口，家里主带宽也就 300M，再叠上一个免费节点——免费节点人多，实际速度会受服务器负载和线路影响——你指望它跑多快也不现实。对我来说，需求目标一开始就挺明确的，就是 X 能顺滑刷、该走隧道的域名能走通，这个达到了就行，没必要再去纠结一组测速数字。

这些不一定都要做得很复杂，但你用这套方案之前，最好知道它的边界在哪，尤其是 DoH 和 IPv6 这两个，真在意流量走向的话，先自己验一下。

## 如果你也想试试，大概是这个顺序

我把我走过的顺序捋一遍，你照着走，中间哪一步对不上就停在那一步弄明白，别带着问题往下冲，我好几个坑就是赶进度赶出来的。

1. 先备份旧配置留个底，刷官方固件时别保留旧配置；刷完先改旁路由地址，再插回主路由，免得撞地址。
2. 关 DHCP、关 Wi-Fi，防火墙建好 vpn 区域，打开 Masquerading，允许 lan 转发到 vpn。
3. 换个能用的软件源，装 WireGuard、pbr 和 coreutils-base64，再把 dnsmasq 换成 dnsmasq-full。
4. 建 wgproton，别勾 Route Allowed IPs；握手成功了再往下。
5. 改 pbr 那两个设置，先建 GitContent 策略并启用，重启 pbr，确认它生成了指向 wgproton 的集合。
6. 把去 10.2.0.1 的 /32 路由写进 UCI，commit 后 reload 网络，用 `ip route get 10.2.0.1` 确认走 wgproton，并确认 pbr 没被 reload 弄乱。
7. 配 DNS 转发时记住：只有 `server=` 不进集合，想进集合要靠策略或补 `nftset=`。拿 GitContent 里的 `raw.githubusercontent.com` 查 A 记录，确认解析出的 IP 能进集合。
8. 部署 GFWList 更新脚本之前，先确认并配置 `confdir=/etc/dnsmasq.d`，重启 dnsmasq，让它真的读脚本生成文件的目录。
9. 自定义域名要是想长期维护，先准备好公开仓库里的 `custom-domains.txt`，一行一个域名，把它的 raw 链接填到脚本的 `CUSTOM_URL`；不方便公开的就别放仓库，写路由器本地的 `custom.conf`，那是临时加域名用的。
10. 第一次跑脚本之前，先把前面另建的 Google、YouTube 测试域名策略删掉，只保留 GitContent，再确认 `nft list sets` 里脚本只会匹配到 GitContent 对应的那一个集合；多个候选集合时脚本会直接退出，这一步没做完别往下跑。
11. 再手动跑一次脚本，看下载主机路由刷新那行输出对不对，再验生成文件、DNS 解析、IP 进集合，以及 pbr 集合和路由表；都过了再加每天凌晨的定时任务。
12. 出口 IP 单独验，在 Mac 上记得加 `-4`，复验时用带 `--noproxy '*'` 的那条命令；测完删掉临时配置，别拿刚删完的残留状态反过来下结论。
13. 手机也单独验一遍。要是电脑通、手机不通，先查手机是不是走 IPv6 绕开了旁路由，再查私密 DNS。确认是 IPv6 的话，在主路由上关 DHCPv6 和 Radvd，或者想办法让需要走旁路由的设备不走 IPv6，改完让手机重连 Wi-Fi 再试。关 IPv6 是全屋生效的，家里有东西依赖 IPv6 的先想清楚。
14. 最后重启一次验收，重点看那张路由表；要是变成 unreachable，先留日志，再手动重启 pbr 恢复。

想回滚也简单：把测试设备的 IPv4 网关和 DNS 都恢复到改动前的值，我家两项都是 192.168.1.1；确认能正常解析、上网后，再停旁路由上的服务，路由器那边把 pbr 策略删了、wgproton 停了就行。默认路由我从头到尾没动过，所以就 IPv4 分流这件事来说，未修改网关的设备不使用旁路由的 IPv4 分流，不会被它影响，这也是我敢拿它练手的原因；但后面关闭主路由 DHCPv6 和 RA 的操作会影响全屋，真要回滚记得把那一项也改回去。

中间踩的坑我顺手汇总一下，方便你对号入座：装不上包多半是空间和内核的问题，别在换源上死磕；官方源拉不到就换中科大；LuCI 改 Peer 不靠谱就用 UCI；节点握不上就换一个；curl 先卡 IPv6 不一定是隧道断了；文件生成了集合却是空的，先查 conf-dir；路由器上没有 curl，只有 wget，传文件也没有 sftp，得用 `scp -O` 或者 ssh 加 cat；在外网想 SSH 进 192.168.1.254 是进不来的，那是内网地址，只能在局域网里弄；往 rc.local 最后加命令不执行，是因为加到 exit 0 后面去了；公开域名解析到私有 IP、旁路由却不给答案，先查 dnsmasq 的 rebind_protection；电脑通、手机不通，先查手机是不是走 IPv6 绕开了旁路由，再查私密 DNS；脚本自己拉文件时通时不通，是路由器本机流量不走 pbr 标记，要靠脚本先解析、再给 IP 加 /32 路由走隧道，而且必须先解析成功才清旧路由，清的是主表里所有走 wgproton 的 /32（保留 10.2.0.1），手动配过其他 wgproton /32 的会被一起删掉；自定义域名改完第二天没了，多半是写进了会被重写的 `gfwlist.conf`，长期维护的放仓库 `custom-domains.txt`，临时的写 `custom.conf`。

## 最后唠两句

这台 HC5761 年纪是大了，闪存小，内存也小，干不了重活，但拿来跑个 WireGuard 加域名分流，在我家这个环境下是够用的，至少现在能跑。真正让我卡住的反而不是性能，是几个特别不起眼的细节：默认路由别乱动，解析和路由得一起解决，dnsmasq 的配置目录得确认它真在读，重启之后的状态得单独再看一眼。

折腾完这一圈，我自己留下的排查顺序倒是挺受用的：先看握手，再看解析，再看集合，最后看路由表。按这个顺序一层层往下查，问题基本都能定位到具体哪一层，不至于对着一个打不开的网页瞎猜。

还剩一件事没做完，我也不藏着：重启的自动修复得真重启几次才算数，在那之前手动重启 pbr 是我唯一敢打包票的办法。等这个补上了，这篇才算是个能长期照着用的教程，现在它就是一份还算诚实的折腾记录。测速不在这个清单里，原因前面说了，目标明确了，够用就是够用。

## 附录

### 附录 A：GFWList 更新脚本

放在 `/usr/bin/gfwlist-update.sh`，记得 `chmod +x`。这份是公开版：就是我实际在路由器上用的版本，去掉了一步只跟我自己环境有关的处理。核心流程 2026 年 12 月 12 号已在路由器上实际运行验证过，包括下载主机路由刷新 5 条、自定义域名合并后 4151 个域名、官方列表直拉，集合是 `pbr_wgproton_4_dst_ip_cfg096ff5`；12 月 8 号晚上也跑过一次，写出 4145 个域名。失败分支没有逐个模拟过，正常流程跑通不等于失败时一定按代码写的走。备份和替换那两步的返回值检查加入之后，我已在 12 月 12 号晚上在路由器上重新运行新版脚本确认过，正常流程跑通：下载主机路由刷新 5 条、官方列表直拉第一次成功、自定义域名合并后 4151 个域名、`wrote` 打印成功，GitContent 也正常；它的失败分支没有模拟过，尤其是替换失败分支没有模拟过。脚本数候选集合时，数的是名称匹配 `pbr_wgproton_4_dst_ip` 的 nft 集合个数，不是策略条数。依赖是 dnsmasq-full、coreutils-base64，下载工具 wget 和 curl 有一个就行；脚本里的 DNS 健康检查默认 dnsmasq 在本机 `127.0.0.1` 上、并拿 `google.com` 试解析，我这边就是这么跑的，环境不一样的先改这里。第一次用的时候盯着点输出，别直接挂定时任务。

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

### 附录 B：重启那个候选脚本，还没验证过

放在 `/usr/bin/pbr-wait-wg.sh`。再强调一遍，写是写好了，语法也过了，但没在路由器上装好重启验过，别当成已经修好了的东西用。里面那个表号 257 是我这台机器当时的，你用之前先查你自己的。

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
