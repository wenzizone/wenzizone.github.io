---
name: hexo
description: 在「蚊子技术站」(wenzizone.github.io) 这个 Hexo 博客项目里新建/编辑文章、本地预览、构建与发布。当用户要写新博客文章、改文章、加图片、本地起 hexo server 或要发布网站时使用。
---

# 蚊子技术站 Hexo 博客

站点信息：Hexo 7.3，主题 `butterfly`（`themes/butterfly`，git submodule），语言 `zh-CN`，
域名 `https://www.wenzizone.com`，内容围绕 devops/k8s/云原生。

## 常用命令（用 npm script，别裸敲 hexo 除非要传特殊参数）

```bash
npm run server   # 本地预览，默认 http://localhost:4000
npm run clean     # 清缓存，改了主题配置/静态资源后建议先 clean
npm run build     # hexo generate，产出到 public/
npm run deploy    # hexo generate 后 git push 到 GitHub Pages，会真正发布网站
```

`npm run deploy` 会推送到 `main` 分支（部署配置见 `_config.yml` 的 `deploy:`），
**这是一个对外可见的发布动作，执行前要先跟用户确认**，不要自己直接跑。

## 新建文章

文章目录：`source/_posts/`，文件名即 URL slug，规则见 `_config.yml` 的
`new_post_name: :title.md` 和 `permalink: :year:month/:title.html`。

- 文件名（slug）用**英文 kebab-case**，即使正文是中文标题，例如
  `migrate-oke-flannel-to-cilium-with-argocd.md`，标题（title）本身可以是中文。
- 用 `hexo new "<english-slug>"` 创建，会套用 `scaffolds/post.md` 的模板；
  模板里没有 `categories` 字段，要手动补上。
- frontmatter 参考现有文章风格：

```yaml
---
title: 中文标题，具体描述这篇文章讲什么
date: 2026-07-21 10:56:00
tags: [tag1, tag2, tag3]
categories: Devops
---
```

- `categories` 单一分类直接写字符串（如 `Devops`），多级分类用数组
  （如 `["开发", "python"]`、`["游戏", "switch"]`），跟 `source/categories`
  下已有分类保持一致，不要随手造新分类。
- `tags` 用数组，小写为主，工具/项目名可以保留原始大小写（如 `pyenv`、`argocd`）。

## 草稿

用 `hexo new draft "<slug>"`，会用 `scaffolds/draft.md` 模板，生成在
`source/_drafts/`（`_config.yml` 里 `render_drafts: false`，本地预览要加
`--drafts` 才能看到：`hexo server --drafts`）。发布前把草稿 `hexo publish`
或手动移到 `_posts/` 并补全 frontmatter（加 `date`、`tags`、`categories`）。

## 图片

`post_asset_folder: false`，所以**不是**每篇文章自带资源文件夹。图片统一放在
`source/images/<主题目录>/`（如 `source/images/cilium/`），正文里用绝对路径
`/images/<主题目录>/xxx.png` 引用，不要用相对路径。新文章如果有配图，先在
`source/images/` 下建一个跟文章主题相关的子目录。

## 主题配置

`butterfly` 主题的站点级配置在根目录 `_config.butterfly.yml`（不是
`themes/butterfly/_config.yml`，那个是主题自带默认值，改站点配置改前者）。
