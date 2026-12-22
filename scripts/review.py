#!/usr/bin/env python3
"""Add films and books to data/reviews.yml, with a cover for each language.

  find "哪吒" [--year 2019]                     look a film up, prints its Wikidata number
  film Q65972529 --id ne-zha --status done      add it: facts, covers, entry
       [--season 1] [--date 2026-10-12]          one season of a series; the day it was watched
  book --id the-razors-edge --status next --title "The Razor's Edge" --title-zh 刀锋 \\
       --by "W. Somerset Maugham" --by-zh 毛姆 --year 1944 [--douban N] [--isbn-en N] [--isbn-zh N]
  posters Q65972529 zh                          download alternatives to choose from
  cover ne-zha zh ~/Downloads/poster.webp       install any image (en, zh, or both = shared)
  refresh [ne-zha ...] [--force]                TMDB posters where one is missing or small
  ratings [ne-zha ...]                          IMDb ratings, from IMDb's own daily file

status: next = to watch or read (also while halfway), done = finished, review still to come.

Facts come from Wikidata. Posters come from the TMDB API when a key is set, otherwise
from Wikipedia (small, and often only one language). Book covers come from Open Library.
The key is free: https://www.themoviedb.org/settings/api, "API Read Access Token". Put
it in a file called .env in the repo root (never committed): TMDB_TOKEN=...

IMDb ratings come from IMDb's non-commercial dataset (personal, non-commercial use;
the pages credit IMDb as it asks). Douban has no public interface: its rating is
read off its page in the browser and filled in as douban_rating.

Only official interfaces are used. TMDB's web pages refuse automated access, and
Douban answers scripts with a browser check; do not add them here.
"""

import argparse
import gzip
import json
import os
import re
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data" / "reviews.yml"
COVERS = ROOT / "assets" / "images" / "reviews"
SECTIONS = {"next": "想看", "done": "看完了，还没写"}
AGENT = "personal-blog-review-script/1.0"
IMDB_RATINGS = "https://datasets.imdbws.com/title.ratings.tsv.gz"


def die(message):
    sys.exit(f"error: {message}")


def fetch(url, params=None, headers=None):
    if params:
        url += "?" + urllib.parse.urlencode(params)
    request = urllib.request.Request(url, headers={"User-Agent": AGENT, **(headers or {})})
    for attempt in range(3):
        try:
            with urllib.request.urlopen(request, timeout=40) as response:
                return response.read()
        except urllib.error.HTTPError as error:
            # Asked to slow down: wait as long as the site says, then try again.
            if error.code != 429 or attempt == 2:
                raise
            wait = error.headers.get("Retry-After", "")
            wait = min(int(wait), 120) if wait.isdigit() else 30
            print(f"note   {request.host} asks to wait {wait}s", file=sys.stderr)
            time.sleep(wait)


def fetch_json(url, params=None, headers=None):
    return json.loads(fetch(url, params, headers))


def tmdb_token():
    if os.environ.get("TMDB_TOKEN"):
        return os.environ["TMDB_TOKEN"]
    env = ROOT / ".env"
    if env.exists():
        match = re.search(r"^TMDB_TOKEN=[\"']?([^\"'\s]+)", env.read_text(), re.M)
        if match:
            return match.group(1)
    return None


# ---------- facts ----------

def entities(items, props):
    """Wikidata entries by number, with names in English and simplified Chinese."""
    if not items:
        return {}
    return fetch_json("https://www.wikidata.org/w/api.php", {
        "action": "wbgetentities", "format": "json", "ids": "|".join(items), "props": props,
        "languages": "en|zh-cn", "languagefallback": 1, "sitefilter": "enwiki|zhwiki"})["entities"]


def label(entity, lang):
    found = entity.get("labels", {}).get(lang, {})
    # Without a Chinese name Wikidata falls back to the English one: treat that as missing.
    return found.get("value", "") if lang == "en" or found.get("language", "").startswith("zh") else ""


def claims(entity, prop):
    values = [claim["mainsnak"].get("datavalue", {}).get("value")
              for claim in entity.get("claims", {}).get(prop, []) if claim["rank"] != "deprecated"]
    return [value for value in values if value]


def makers(entity):
    """The director of a film, the creator of a series (those have many directors)."""
    series = claims(entity, "P4983") and claims(entity, "P170")
    return series or claims(entity, "P57")


def film_facts(items):
    found = entities(items, "labels|claims|sitelinks")
    directors = {person["id"] for film in found.values() for person in makers(film)}
    people = entities(sorted(directors)[:50], "labels")
    films = []
    for item in items:
        entity = found.get(item, {})
        if not entity.get("claims"):
            continue
        by = [people.get(person["id"], {}) for person in makers(entity)]
        years = [int(date["time"][1:5]) for date in claims(entity, "P577") + claims(entity, "P580")]
        film = {
            "item": item,
            "title": label(entity, "en"),
            "title_zh": label(entity, "zh-cn"),
            "by": " & ".join(filter(None, (label(person, "en") for person in by))),
            "by_zh": "、".join(filter(None, (label(person, "zh-cn") for person in by))),
            "year": min(years) if years else None,
            "imdb": (claims(entity, "P345") or [None])[0],
            "douban": (claims(entity, "P4529") or [None])[0],
            "tmdb": (claims(entity, "P4947") or [None])[0],
            "tmdb_series": (claims(entity, "P4983") or [None])[0],
        }
        for lang in ("en", "zh"):
            film[f"{lang}wiki"] = entity.get("sitelinks", {}).get(f"{lang}wiki", {}).get("title")
        films.append(film)
    return films


def find(args):
    hits = fetch_json("https://www.wikidata.org/w/api.php", {
        "action": "query", "list": "search", "format": "json", "srlimit": 15,
        "srsearch": f"{args.title} haswbstatement:P4947|P4983"})["query"]["search"]
    films = film_facts([hit["title"] for hit in hits]) if hits else []
    if args.year:
        films = [film for film in films if film["year"] and abs(film["year"] - args.year) <= 1]
    if not films:
        die("nothing found. Try the title in the other language, or without --year")
    for film in films:
        print(f"{film['item']:<11} {film['year'] or '?'}  {film['title']} / {film['title_zh'] or '?'}"
              f"{'' if film['tmdb'] else ' (series)'}  by {film['by'] or '?'}  imdb={film['imdb'] or '-'} douban={film['douban'] or '-'}")


# ---------- covers ----------

LOCALE = {"en": "en-US", "zh": "zh-CN"}
IMAGE = "https://image.tmdb.org/t/p/w500"


def tmdb(path, **params):
    return fetch_json(f"https://api.themoviedb.org/3/{path}", params or None,
                      {"Authorization": f"Bearer {tmdb_token()}", "Accept": "application/json"})


def tmdb_find(imdb):
    """TMDB's number for an IMDb number: ("movie" or "tv", number)."""
    found = tmdb(f"find/{imdb}", external_source="imdb_id")
    for kind in ("movie", "tv"):
        if found[f"{kind}_results"]:
            return kind, found[f"{kind}_results"][0]["id"]
    return None, None


def tmdb_posters(kind, number, lang, season=None):
    """Posters in one language: the one TMDB itself shows in that language first,
    then the rest by votes. English falls back to posters without any text."""
    if not tmdb_token() or not number:
        return []
    path = f"{kind}/{number}" + (f"/season/{season}" if season else "")
    posters = tmdb(f"{path}/images", include_image_language=f"{lang},null")["posters"]
    primary = tmdb(path, language=LOCALE[lang]).get("poster_path")

    def rank(poster):  # for Chinese, mainland posters first: they match the simplified titles
        return (poster["file_path"] != primary,
                lang == "zh" and poster.get("iso_3166_1") not in (None, "CN"),
                -poster.get("vote_average", 0), -poster.get("vote_count", 0))

    chosen = [poster for poster in posters if poster["iso_639_1"] == lang]
    if not chosen and lang == "en":
        chosen = [poster for poster in posters if poster["iso_639_1"] is None]
    return [IMAGE + poster["file_path"] for poster in sorted(chosen, key=rank)]


def wikipedia_poster(film, lang):
    title = film[f"{lang}wiki"]
    if not title:
        return []
    pages = fetch_json(f"https://{lang}.wikipedia.org/w/api.php", {
        "action": "query", "format": "json", "prop": "pageimages", "piprop": "original",
        "pilicense": "any", "redirects": 1, "titles": title})["query"]["pages"]
    return [page["original"]["source"] for page in pages.values() if "original" in page]


def install(image, review_id, lang):
    """Convert to a real JPEG, at most 780px wide, under the name the templates look for."""
    COVERS.mkdir(parents=True, exist_ok=True)
    target = COVERS / (f"{review_id}.jpg" if lang == "both" else f"{review_id}.{lang}.jpg")
    info = subprocess.run(["sips", "-g", "pixelWidth", "-g", "pixelHeight", str(image)],
                          capture_output=True, text=True).stdout
    size = [int(n) for n in re.findall(r"pixel(?:Width|Height): (\d+)", info)]
    if len(size) != 2:
        die(f"{image} is not an image")
    resize = ["--resampleWidth", "780"] if size[0] > 780 else []
    subprocess.run(["sips", "-s", "format", "jpeg", "-s", "formatOptions", "88", *resize,
                    str(image), "--out", str(target)], check=True, capture_output=True)
    print(f"cover  {target.relative_to(ROOT)}  from {size[0]}x{size[1]}")
    if size[0] < 300:
        print("       small: it will look a little soft on sharp screens")
    if not 0.6 <= size[0] / size[1] <= 0.75:
        print("       not 2:3, the sides or top and bottom will be cropped")


def download(url, review_id, lang):
    with tempfile.TemporaryDirectory() as folder:
        image = Path(folder) / "image"
        image.write_bytes(fetch(url))
        install(image, review_id, lang)


def film_number(film):
    return ("movie", film["tmdb"]) if film["tmdb"] else ("tv", film["tmdb_series"])


def film_covers(film, review_id, season=None):
    if not tmdb_token():
        print("note   no TMDB_TOKEN, using Wikipedia's posters (see --help)")
    picked = {}
    for lang in ("en", "zh"):
        found = tmdb_posters(*film_number(film), lang, season) or wikipedia_poster(film, lang)
        if not found:
            print(f"cover  none found for {lang}")
        elif found[0] == picked.get("en"):
            print(f"cover  {lang}: the same poster as en, shared")
        else:
            picked[lang] = found[0]
            download(found[0], review_id, lang)


def posters(args):
    film = (film_facts([args.item]) or die("unknown Wikidata number"))[0]
    folder = Path(tempfile.mkdtemp(prefix="posters-"))
    for number, url in enumerate((tmdb_posters(*film_number(film), args.lang, args.season) or wikipedia_poster(film, args.lang))[:8], 1):
        image = folder / f"{number}{Path(urllib.parse.urlparse(url).path).suffix}"
        image.write_bytes(fetch(url))
        print(image)


def width(image):
    info = subprocess.run(["sips", "-g", "pixelWidth", str(image)], capture_output=True, text=True).stdout
    return int(re.search(r"pixelWidth: (\d+)", info).group(1))


def entries():
    for block in re.split(r"\n(?=- id: )", DATA.read_text())[1:]:
        yield dict(re.findall(r"^[- ] (\w+): \"?(.*?)\"?$", block, re.M))


def refresh(args):
    """Fetch TMDB posters where a film has none in a language, or only a small one."""
    if not tmdb_token():
        die("needs TMDB_TOKEN (see --help)")
    for entry in entries():
        if entry.get("kind") != "film" or not entry.get("imdb") or (args.ids and entry["id"] not in args.ids):
            continue
        review_id = entry["id"]
        due = [lang for lang in ("en", "zh") if args.force or not (COVERS / f"{review_id}.{lang}.jpg").exists()
               or width(COVERS / f"{review_id}.{lang}.jpg") < 400]
        if not due:
            continue
        print(f"\n{review_id}")
        kind, number = tmdb_find(entry["imdb"])
        season = re.search(r"Season (\d+)$", entry.get("title", ""))
        season = int(season.group(1)) if season else None
        if not number:
            print("       not on TMDB")
            continue
        en = tmdb_posters(kind, number, "en", season)
        zh = [url for url in tmdb_posters(kind, number, "zh", season) if url not in en[:1]]
        installed = False
        for lang, found in (("en", en), ("zh", zh)):
            target = COVERS / f"{review_id}.{lang}.jpg"
            if lang not in due:
                continue
            if found:
                download(found[0], review_id, lang)
                installed = True
            elif target.exists() and lang == "zh" and en:
                target.unlink()  # a small stand-in: the English poster is better
                print(f"cover  {lang}: none on TMDB, shares the English one")
            else:
                print(f"cover  {lang}: none on TMDB, kept as it was")
        shared = COVERS / f"{review_id}.jpg"
        if installed and shared.exists():
            shared.unlink()
            print(f"cover  removed the old shared {shared.name}")
        time.sleep(0.3)


def ratings(args):
    """Write imdb_rating under each imdb number, from IMDb's daily ratings file."""
    wanted = {entry["imdb"]: entry["id"] for entry in entries()
              if entry.get("imdb") and (not args.ids or entry["id"] in args.ids)}
    if not wanted:
        die("no entry with an imdb number")
    print("fetch  IMDb ratings file (about 9 MB)")
    found = {}
    for line in gzip.decompress(fetch(IMDB_RATINGS)).decode().splitlines()[1:]:
        number, rating, votes = line.split("\t")
        if number in wanted:
            found[number] = (rating, votes)
    text = DATA.read_text()
    for number, review_id in wanted.items():
        if number not in found:
            print(f"{review_id:40} no IMDb rating yet")
            continue
        rating, votes = found[number]
        text = re.sub(rf"(^  imdb: \"?{number}\"?\n)(  imdb_rating: .*\n)?",
                      lambda match: f"{match.group(1)}  imdb_rating: {rating}\n", text, flags=re.M)
        print(f"{review_id:40} {rating}  ({int(votes):,} votes)")
    DATA.write_text(text)


def cover(args):
    if args.image.startswith("https://"):
        download(args.image, args.id, args.lang)
    else:
        install(Path(args.image).expanduser(), args.id, args.lang)


# ---------- data/reviews.yml ----------

def quoted(value):
    text = str(value)
    plain = re.fullmatch(r"[^\W\d_][^:#&*!|>'\"%@`{}\[\],]*", text)
    return text if plain and text.lower() not in ("yes", "no", "on", "off", "true", "false", "null") \
        else json.dumps(text, ensure_ascii=False)


def check_id(review_id):
    if not re.fullmatch(r"[a-z0-9]+(-[a-z0-9]+)*", review_id):
        die("--id must be lowercase letters, digits and dashes: it becomes the page address")
    if re.search(rf"^- id: {re.escape(review_id)}$", DATA.read_text(), re.M):
        die(f"{review_id} is already in data/reviews.yml. Edit it there; use `cover` to change its cover")


def add_entry(fields, status):
    """Append to the section for this status, leaving the rest of the file untouched."""
    entry = "\n".join(f"{'- ' if i == 0 else '  '}{key}: {value}" for i, (key, value) in enumerate(fields)) + "\n"
    text = DATA.read_text().rstrip("\n") + "\n"
    header = f"# ---------- {SECTIONS[status]} ----------\n"
    if header not in text:
        text += f"\n{header}"
    start = text.index(header) + len(header)
    following = text.find("\n# ----------", start)
    if following == -1:
        text += "\n" + entry
    else:
        text = text[:following] + "\n" + entry + text[following:]
    DATA.write_text(text)
    print(f"entry  data/reviews.yml\n\n{entry}")


def film(args):
    check_id(args.id)
    facts = (film_facts([args.item]) or die("unknown Wikidata number"))[0]
    if args.season:
        facts["title"] += f": Season {args.season}"
        facts["title_zh"] += f" 第{'零一二三四五六七八九十'[args.season] if args.season <= 10 else args.season}季"
        facts["year"] = None  # the series' first year, not this season's
        if args.season > 1:
            facts["douban"] = None  # Douban lists every season separately
    film_covers(facts, args.id, args.season)
    fields = [("id", args.id), ("kind", "film"),
              ("title", quoted(args.title or facts["title"])),
              ("title_zh", quoted(args.title_zh or facts["title_zh"] or facts["title"])),
              ("by", quoted(args.by or facts["by"] or "?")),
              ("by_zh", quoted(args.by_zh or facts["by_zh"] or facts["by"] or "?")),
              ("year", args.year or facts["year"] or "?")]
    fields += [(key, facts[key]) for key in ("douban", "imdb") if facts[key]]
    if args.date:
        fields.append(("date", json.dumps(args.date)))
    add_entry(fields + [("status", args.status)], args.status)


def book(args):
    check_id(args.id)
    for lang, isbn in (("en", args.isbn_en), ("zh", args.isbn_zh)):
        if isbn:
            try:
                download(f"https://covers.openlibrary.org/b/isbn/{isbn}-L.jpg?default=false", args.id, lang)
            except urllib.error.HTTPError:
                print(f"cover  Open Library has none for {isbn}")
    fields = [("id", args.id), ("kind", "book"), ("title", quoted(args.title)),
              ("title_zh", quoted(args.title_zh)), ("by", quoted(args.by)),
              ("by_zh", quoted(args.by_zh)), ("year", args.year)]
    if args.douban:
        fields.append(("douban", args.douban))
    add_entry(fields + [("status", args.status)], args.status)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    commands = parser.add_subparsers(required=True)

    command = commands.add_parser("find")
    command.add_argument("title")
    command.add_argument("--year", type=int)
    command.set_defaults(run=find)

    command = commands.add_parser("film")
    command.add_argument("item", help="Wikidata number from `find`")
    command.add_argument("--id", required=True)
    command.add_argument("--status", required=True, choices=SECTIONS)
    for name in ("--title", "--title-zh", "--by", "--by-zh", "--year"):
        command.add_argument(name, help="replaces what Wikidata says")
    command.add_argument("--season", type=int, help="for a series")
    command.add_argument("--date", help="day it was watched, YYYY-MM-DD")
    command.set_defaults(run=film)

    command = commands.add_parser("book")
    for name in ("--id", "--title", "--title-zh", "--by", "--by-zh", "--year"):
        command.add_argument(name, required=True)
    command.add_argument("--status", required=True, choices=SECTIONS)
    for name in ("--douban", "--isbn-en", "--isbn-zh"):
        command.add_argument(name)
    command.set_defaults(run=book)

    command = commands.add_parser("posters")
    command.add_argument("item")
    command.add_argument("lang", choices=("en", "zh"))
    command.add_argument("--season", type=int)
    command.set_defaults(run=posters)

    command = commands.add_parser("refresh", help="TMDB posters where a film has none or a small one")
    command.add_argument("ids", nargs="*", help="only these entries")
    command.add_argument("--force", action="store_true", help="replace good covers too")
    command.set_defaults(run=refresh)

    command = commands.add_parser("ratings", help="IMDb ratings from IMDb's daily file")
    command.add_argument("ids", nargs="*", help="only these entries")
    command.set_defaults(run=ratings)

    command = commands.add_parser("cover")
    command.add_argument("id")
    command.add_argument("lang", choices=("en", "zh", "both"))
    command.add_argument("image", help="file or https address")
    command.set_defaults(run=cover)

    args = parser.parse_args()
    try:
        args.run(args)
    except urllib.error.HTTPError as error:
        die(f"{urllib.parse.urlparse(error.url).netloc} answered {error.code} {error.reason}")


if __name__ == "__main__":
    main()
