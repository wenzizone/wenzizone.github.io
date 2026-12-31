---
title: 在mac上使用DBI安装游戏
date: 2023-12-05 20:47:23
tags: [switch, mac, dbi]
categories: ["游戏","switch"]
description: '在 Mac 上通过 USB 连接 Nintendo Switch，用 DBI 从电脑传输并安装游戏文件。文章对比安卓传输助手和 Commander One Pro 两种方案，分别说明如何在 DBI 中进入 MTP 模式、在 Mac 上打开设备，以及把游戏文件拖到对应的位置。方便按手头的工具选择操作方式。'
---
博主因为工作的缘故，已经使用mac电脑7~8年了。要说有些工具，确实有windows会方便不少。但并不代表mac就做不了。
就比如给Switch安装游戏来说。mac依然可以胜任  
这里就有两种方式：
1. 在mac下安装windows虚拟机，然后在虚拟机中连接DBI给switch安装游戏。
2. 原生mac系统使用"安卓传输助手"或"commander one pro"   
   
方式2是本篇文章的重点
## 安卓传输助手
本章节主要介绍的是使用安卓传输助手给switch安装游戏。下载地址我会放到文章的最后。  
点开安卓传输助手后显示如下图。这里表示我们还没有连接任何的设备  
![安卓传输助手打开后提示未检测到安卓设备](https://cdn.jsdelivr.net/gh/wenzizone/wenzizone.github.io@main/images/switch/Snipaste_2023-12-06_13-08-43.png)  
#### <a id="dbi">按照下面步骤打开switch上的dbi软件</a>
1. 点开相册

![Switch 主菜单，箭头指向"相册"图标](https://cdn.jsdelivr.net/gh/wenzizone/wenzizone.github.io@main/images/switch/Snipaste_2023-12-06_14-50-07.webp)

2. 点选DBI

![hbmenu 界面，箭头指向 DBI 图标](https://cdn.jsdelivr.net/gh/wenzizone/wenzizone.github.io@main/images/switch/Snipaste_2023-12-06_14-44-08.webp)

#### 给switch安装游戏
1. 运行MTP服务

![DBI 主菜单，箭头指向"运行 MTP 传输程序"](https://cdn.jsdelivr.net/gh/wenzizone/wenzizone.github.io@main/images/switch/Snipaste_2023-12-06_14-57-55.webp)  
运行MTP服务后，会提示我们将switch和电脑连接上。
![DBI 提示通过 USB Type-C 连接主机并等待倒计时](https://cdn.jsdelivr.net/gh/wenzizone/wenzizone.github.io@main/images/switch/2023120613193100.webp)    
我们根据提示将switch和电脑通过数据线连接上,之后显示如下
![DBI 已连接主机，显示检测到的存档统计信息](https://cdn.jsdelivr.net/gh/wenzizone/wenzizone.github.io@main/images/switch/2023120613202300.webp)   
现在我们回到电脑上，看到安卓传说助手也连接上了。如图所示
![安卓传输助手连接成功，显示 Switch 相册文件列表](https://cdn.jsdelivr.net/gh/wenzizone/wenzizone.github.io@main/images/switch/Snipaste_2023-12-06_15-09-10.webp)   

2. 开始安装游戏  

接下来，如上图，点击"5：SD Card install"，进入到sd安装模式  
然后我们只需要把我们想要安装的游戏的文件拖拽进来就会开始安装了。如图所示
![安卓传输助手窗口，箭头指向"5: SD Card install"标签](https://cdn.jsdelivr.net/gh/wenzizone/wenzizone.github.io@main/images/switch/Snipaste_2023-12-06_13-17-46.webp)
![将游戏文件拖拽到 Switch 的 SD Card install 文件夹](https://cdn.jsdelivr.net/gh/wenzizone/wenzizone.github.io@main/images/switch/Snipaste_2023-12-06_13-18-33.webp)
![游戏文件从电脑拷贝到 Switch 的进度条](https://cdn.jsdelivr.net/gh/wenzizone/wenzizone.github.io@main/images/switch/2023120613260600.webp)
随着耐心的等待。游戏顺利安装完毕。如图
![DBI 显示游戏安装完成的日志](https://cdn.jsdelivr.net/gh/wenzizone/wenzizone.github.io@main/images/switch/2023120613265900.webp)
接下来就可以享受游戏的快乐了

## commander one pro
相信，用过windows的人，一定都使用过Total Commander，是否也曾感叹Total Commander那方便的文件管理，文件拷贝传输的功能。  
我要说的是。Mac下也有这么一款app. 那就是commander one pro  
本章节就来介绍使用commander one pro来给switch安装游戏  

先来看一下commander one pro软件打开的样子  
![Commander One Pro 双栏文件管理器初始界面](https://cdn.jsdelivr.net/gh/wenzizone/wenzizone.github.io@main/images/switch/Snipaste_2023-12-06_13-28-50.webp)
接下来，让我们将switch和电脑连接上，并打开switch上的DBI软件。如果不知道如何打开DBI，方法可以参考[这里](#dbi)  
#### 安装游戏
![Commander One Pro 连接 DBI 后进入 SD 安装模式的位置提示](https://cdn.jsdelivr.net/gh/wenzizone/wenzizone.github.io@main/images/switch/Snipaste_2023-12-06_15-57-07.webp)  
如上图所示，进入sd安装模式  
![Commander One Pro 中选中游戏文件并点击 Copy 按钮](https://cdn.jsdelivr.net/gh/wenzizone/wenzizone.github.io@main/images/switch/Snipaste_2023-12-06_14-11-27.webp)  
在左边选择想要安装的游戏，然后点击copy按钮  
这里有两种方式，
1. 使用队列
   
![复制对话框中框出 Queue（队列）按钮](https://cdn.jsdelivr.net/gh/wenzizone/wenzizone.github.io@main/images/switch/Snipaste_2023-12-06_14-12-11.webp)
![点击 Queue 后 macOS 显示游戏排队拷贝的进度](https://cdn.jsdelivr.net/gh/wenzizone/wenzizone.github.io@main/images/switch/Snipaste_2023-12-06_14-12-23.webp)
使用队列的好处：如果安装的游戏比较大，你依然可以继续进行后续的操作，比如去找其他需要安装的游戏，然后放入队列。

2. 不使用队列
 
![复制对话框中框出不使用队列、直接点 OK 的位置](https://cdn.jsdelivr.net/gh/wenzizone/wenzizone.github.io@main/images/switch/Snipaste_2023-12-06_14-12-56.webp)
![不使用队列时，拷贝进度对话框直接阻塞在前台](https://cdn.jsdelivr.net/gh/wenzizone/wenzizone.github.io@main/images/switch/Snipaste_2023-12-06_14-13-06.webp)
不使用队列的坏处：如果安装的游戏比较大，我们就只能一直等待游戏安装完毕后，才能继续后面的动作

到此本篇文章就结束了。祝愿大家游戏快乐
本文用到的软件的下载链接：
| 软件名  | 下载  |  下载 |
|---|---|---|
| 安卓传输助手  | [官方下载](https://www.android.com/filetransfer/)  | [城通网盘](http://d.wenzizone.com/f/26926760-985924183-237456)  |
| commander one pro  | [苹果商店](https://apps.apple.com/us/app/commander-one-pro-ftp-client/id1035237815?mt=12)  | [城通网盘](http://d.wenzizone.com/f/26926760-983818249-5d3b21)  |
