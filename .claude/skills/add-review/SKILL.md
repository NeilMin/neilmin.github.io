---
name: add-review
description: 给博客的“书影 / Reviews”页面加电影或书、换封面、改状态、写上评分和评语。用户说“加一部电影/一本书”“我看完了××”“我在读××”“给××写影评”“换个封面”，或发来片单、播放器截图时使用。
---

# 更新书影页

数据只有一处：`data/reviews.yml`（文件开头有每个字段的说明）。封面在 `assets/images/reviews/`。
页面、单篇网页、搜索、RSS、分享图都由它自动生成，不用改模板。

## 1. 判断状态

| 用户的意思 | `status` | 出现在 |
|---|---|---|
| 想看 / 想读，或看到一半 | `next` | 想看想读的（页面最下面，标“想看”“想读”） |
| 看完了，还没写 | `done` | 票根墙下面的“看完还没写的”，小一号的“待评”票，点不开 |
| 给了分数和评语 | 删掉 `status`，加 `date`、`score`、`review_zh` | 票根墙，有自己的网页 |

Kodi 截图里的图标：✓ 看完 = `done`，◐ 看到一半和 ■ 没看都是 `next`。

已有的条目只改状态，不要重复添加。

## 2. 添加

```bash
python3 scripts/review.py find "哪吒" --year 2019        # 查编号，核对年份和导演，别认错同名片
python3 scripts/review.py film Q65972529 --id ne-zha --status done
python3 scripts/review.py book --id the-razors-edge --status next --title "The Razor's Edge" \
  --title-zh 刀锋 --by "W. Somerset Maugham" --by-zh 毛姆 --year 1944 --isbn-en … --isbn-zh …
```

剧集按季添加：`film <剧集编号> --season 1 --year 2022`，`kind` 仍是 `film`。
用户说了哪天看的就加 `--date 2026-10-12`：票上暂时不显示，只作记录。只知道月份就不填。

脚本会写好条目并下载中英文封面。`--id` 用英文短名，它就是网址，发布后不要改。一次加很多部时，每部之间隔 8 秒左右，放后台跑。
最近看的放前面。

写完核对：
- **片名**：用中国大陆通行译名。脚本给的常是港台译名（玩命关头、不可能的任务），用 `--title-zh` 换掉；拿不准就搜一下内地定档新闻。
- **系列电影**：用官方片名。各部片名本来就不同（黑客帝国 / 黑客帝国2：重装上阵；哪吒之魔童降世 / 哪吒之魔童闹海）就不另加“1、2”；片名完全相同、分不清时才加。同系列按先后挨着放。
- **豆瓣编号**：脚本没查到就先不填，请用户发豆瓣链接，`/subject/` 后面的数字就是。

## 3. 每张封面都要打开看

- 中文页用中文封面（`<id>.zh.jpg`），英文页用英文封面（`<id>.en.jpg`）。
- 两张其实是同一张时，只留语言对得上的那个文件，另一种语言会自动共用。
  维基百科中文页给的多半也是英文海报：一样删掉 `.zh.jpg`，别当成中文封面。
- 剧集在维基百科常常只有标志：先拼成 2:3 的黑底图占位，并告诉用户。
- 书要真正的封面，不要扉页或版权页，也要确认是这本书。
- 电影用最常见、最流行的那张海报，也就是 TMDB 在该语言下默认显示的那张（`refresh` 和 `film` 默认就选它）。不要因为题材或画面自作主张换掉。
- 中文版若是繁体、片名又和票上的不一样（港台译名），删掉 `.zh.jpg`，共用英文版。
- 不满意就 `posters <编号> zh` 下载备选，再用 `cover <id> zh <文件或 https 地址>` 换上。用户自己拍的或找来的图也用 `cover`。
- `refresh` 给缺图或只有小图（宽不到 400）的电影补上 TMDB 海报；`refresh <id> --force` 重新挑。
- 找不到就如实说，别拿别的书或版本凑数。

来源：TMDB 官方接口，密钥在根目录的 `.env`（`TMDB_TOKEN=…`，不提交，不要读出来或贴进对话）。没有密钥时退回维基百科的小图。
要换密钥，让用户复制新的 token 后运行：
`cd ~/Projects/my-blog-site && t=$(pbpaste | tr -d '[:space:]') && [[ $t == eyJ*.*.* ]] && { grep -v '^TMDB_TOKEN=' .env 2>/dev/null; echo "TMDB_TOKEN=$t"; } > .env.tmp && mv .env.tmp .env && chmod 600 .env && echo "已写入 .env（${#t} 个字符）"`
**不要抓 TMDB 网页**：它不允许自动访问。豆瓣可以用浏览器打开条目页看，见第 4 节的“评分”。
TMDB 要求的署名（那句英文声明和它的标志）在 `layouts/partials/review_credit.html`，书影页和每篇影评页底部都有，不要删。

## 4. 写上影评

- 分数、日期、评语只用用户给的，**绝不代写或编造**；缺哪样就问。错别字可以改，改了要说。
- 涉及片中人名、地名、情节等事实时，顺手核对一遍；发现疑似偏差不要悄悄替换，先在回复里向用户说明，确认后再改。
- 票根上的日期要用户确认：写影评时问一句用哪天，不要直接沿用片单或播放记录里带来的日期。
- 格式：`date: "YYYY-MM-DD"`，`score` 为 1–10，可以有半分（7.5 会打 7 个整孔、第 8 个打一半），页面上统一显示一位小数（写 6 显示 6.0），满分显示 10，`review_zh: |` 下面缩进四格，空一行分段。
- 每篇都由你翻一版英文写进 `review`，不用给用户过目。忠实于原文，不加不减，保留口语和语气；片名用英文名（斜体 `*Dear You*`）。用户自己给了英文版就用用户的。

- 评分：先跑 `python3 scripts/review.py ratings`，给所有有 IMDb 编号的条目写上或更新 `imdb_rating`（IMDb 官方数据，每天更新一次，约 9MB）。`douban_rating` 用浏览器直接打开条目页读：电影 `https://movie.douban.com/subject/<编号>/`，书 `https://book.douban.com/subject/<编号>/`，不用登录。不要用 `curl` 或脚本，只会拿到“载入中”的验证页。页面要求登录或输验证码时停下来，请用户处理。不填时链接只写“豆瓣”。
- 页面底部 “Information courtesy of IMDb …” 那行是 IMDb 的使用条件，有 IMDb 评分的地方会自动出现，不要删。

## 5. 检查

```bash
hugo --gc --minify --destination /tmp/blog-preview    # 缺封面或缺日期会报错并说明是哪一条
npx playwright test reviews                           # 需要 hugo server 在运行
```

再打开 `http://localhost:1313/zh/reviews/` 和 `/reviews/` 看一眼。
删掉或改名封面后，正在运行的 `hugo server` 可能误报“no cover”：文件在的话，重启它就好。只有用户要求时才提交或推送。
