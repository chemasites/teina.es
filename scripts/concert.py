#!/usr/bin/env python3
"""Manage Teína concerts in content/conciertos/ without AI.

Usage:
  concert.py add --date YYYY-MM-DD --city CITY [--venue VENUE] [--time HH:MM]
             [--ticket URL] [--region REGION] [--price EUR] [--private]
  concert.py remove (--date YYYY-MM-DD | --id N)
  concert.py update --id N [--time HH:MM | --clear-time] [--ticket URL |
             --clear-ticket] [--venue VENUE] [--city CITY] [--region REGION]
             [--price EUR] [--private | --public]
  concert.py list

Each concert is one file, the same that the band's panel (/admin/) writes.
folio.json names its fields. Run `zola build` afterwards to verify.
"""

import argparse
import json
import re
import sys
import tomllib
import unicodedata
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FOLDER = ROOT / "content" / "conciertos"
FIELD_ORDER = ["source_issue", "unpublished", "city", "access", "venue",
               "time", "region", "url", "price"]


def load():
    """Every concert in order of date, with its file under `path`."""
    concerts = []
    for path in sorted(FOLDER.glob("[0-9]*.md")):
        front = tomllib.loads(path.read_text(encoding="utf-8").split("+++")[1])
        concerts.append({**front["extra"], "path": path,
                         "date": front["date"].isoformat(),
                         "draft": front.get("draft", False)})
    return sorted(concerts, key=lambda c: (c["date"], c["path"].name))


def slugify(text):
    plain = "".join(ch for ch in unicodedata.normalize("NFD", text)
                    if not unicodedata.combining(ch))
    return re.sub(r"[^a-z0-9]+", "-", plain.lower()).strip("-")


def toml_value(value):
    # Numbers, booleans and escapes are written the same in JSON and TOML
    return json.dumps(value, ensure_ascii=False)


def make_title(c):
    return ", ".join(x for x in (c["city"], c.get("venue")) if x)


def save(c):
    title = toml_value(make_title(c))
    lines = ["+++", f"title = {title}", f"description = {title}",
             f"date = {c['date']}"]
    if c.get("draft"):
        lines.append("draft = true")
    lines += ["", "[extra]"]
    lines += [f"{k} = {toml_value(c[k])}" for k in FIELD_ORDER if c.get(k)]
    c["path"].write_text("\n".join(lines) + "\n+++\n", encoding="utf-8")


def is_private(c):
    return c.get("access") == "Privado"


def cmd_add(args):
    validate_date(args.date)
    if args.time:
        validate_time(args.time)
    if any(c["date"] == args.date for c in load()):
        sys.exit(f"error: concert on {args.date} already exists; remove first")
    c = {"date": args.date, "city": args.city, "venue": args.venue,
         "access": "Privado" if args.private else "Público",
         "time": args.time, "url": args.ticket, "region": args.region,
         "price": args.price}
    c["path"] = FOLDER / f"{args.date}-{slugify(make_title(c))}.md"
    save(c)
    print(f"added: {args.date} {make_title(c)}")


def cmd_remove(args):
    if (args.date is None) == (args.id is None):
        sys.exit("error: pass exactly one of --date or --id")
    concerts = load()
    if args.id is not None:
        found = [resolve_id(concerts, args.id)]
    else:
        validate_date(args.date)
        found = [c for c in concerts if c["date"] == args.date]
    if not found:
        sys.exit(f"error: no concert found on {args.date}")
    if len(found) > 1:
        sys.exit(f"error: {len(found)} concerts on {args.date}; use --id")
    found[0]["path"].unlink()
    print(f"removed: {found[0]['date']} {make_title(found[0])}")


def cmd_update(args):
    c = resolve_id(load(), args.id)
    if args.time is not None:
        validate_time(args.time)
    for field, value in {"city": args.city, "venue": args.venue,
                         "time": args.time, "url": args.ticket,
                         "region": args.region, "price": args.price}.items():
        if value is not None:
            c[field] = value
    if args.clear_time:
        c["time"] = None
    if args.clear_ticket:
        c["url"] = None
    if args.private:
        c["access"] = "Privado"
    if args.public:
        c["access"] = "Público"
    # The file keeps its name: the panel finds the concert by it.
    save(c)
    print(f"updated id={args.id} date={c['date']}")


def cmd_list(_args):
    rows = []
    for idx, c in enumerate(load(), start=1):
        status = "PRIVATE" if is_private(c) else c.get("time", "--:--")
        if c["draft"]:
            status = "DRAFT"
        rows.append((str(idx), c["date"], make_title(c), status,
                     c.get("url", "")))
    headers = ("ID", "DATE", "VENUE", "TIME/STATUS", "TICKET")
    widths = [max(len(h), max((len(r[i]) for r in rows), default=0))
              for i, h in enumerate(headers)]
    fmt = "  ".join("{:<" + str(w) + "}" for w in widths)
    print(fmt.format(*headers))
    print("  ".join("-" * w for w in widths))
    for r in rows:
        print(fmt.format(*r))


def resolve_id(concerts, idx):
    if idx < 1 or idx > len(concerts):
        sys.exit(f"error: invalid id {idx}; valid 1..{len(concerts)}")
    return concerts[idx - 1]


def validate_date(s):
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", s):
        sys.exit(f"error: date must be YYYY-MM-DD, got {s!r}")


def validate_time(s):
    if not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", s):
        sys.exit(f"error: time must be HH:MM, got {s!r}")


def main():
    p = argparse.ArgumentParser(
        description="Manage Teína concerts in content/conciertos/")
    sub = p.add_subparsers(dest="cmd", required=True)

    a = sub.add_parser("add", help="add a concert")
    a.add_argument("--date", required=True, help="YYYY-MM-DD")
    a.add_argument("--city", required=True)
    a.add_argument("--venue", default="", help="venue name (optional)")
    a.add_argument("--time", help="HH:MM (optional)")
    a.add_argument("--ticket", help="ticket URL (optional)")
    a.add_argument("--region", help="addressRegion, e.g. 'Región de Murcia' (optional)")
    a.add_argument("--price", help="ticket price in EUR, '0' if free; required for Event rich results")
    a.add_argument("--private", action="store_true",
                   help="mark as private event (no time, Privado badge)")
    a.set_defaults(func=cmd_add)

    r = sub.add_parser("remove", help="remove concert by date or ID")
    r.add_argument("--date", help="YYYY-MM-DD")
    r.add_argument("--id", type=int, help="ID from `list`")
    r.set_defaults(func=cmd_remove)

    u = sub.add_parser("update", help="update concert by ID (see `list`)")
    u.add_argument("--id", type=int, required=True)
    u.add_argument("--time", help="set time HH:MM")
    u.add_argument("--clear-time", action="store_true",
                   help="clear time (display --:--)")
    u.add_argument("--ticket", help="set ticket URL")
    u.add_argument("--region", help="set addressRegion")
    u.add_argument("--price", help="set ticket price in EUR")
    u.add_argument("--clear-ticket", action="store_true", help="remove ticket")
    u.add_argument("--venue", help="set venue name")
    u.add_argument("--city", help="set city")
    u.add_argument("--private", action="store_true", help="mark as private")
    u.add_argument("--public", action="store_true", help="unmark private")
    u.set_defaults(func=cmd_update)

    l = sub.add_parser("list", help="list all concerts")
    l.set_defaults(func=cmd_list)

    args = p.parse_args()
    args.func(args)


if __name__ == "__main__":
    main()
