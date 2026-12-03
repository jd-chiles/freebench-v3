"""Compare pinned Supabase CLI output with the checked-out migration files."""

import argparse
from pathlib import Path
import re


def pending_migrations(files: list[str], ledger: str) -> list[str]:
    versions = [file.split("_", 1)[0] for file in files]
    if (
        not versions
        or len(set(versions)) != len(versions)
        or any(not re.fullmatch(r"\d{4,}_[a-zA-Z0-9_-]+\.sql", file) for file in files)
    ):
        raise ValueError("Invalid or duplicate local migration names.")

    rows = []
    for line in ledger.splitlines():
        cells = [cell.strip() for cell in re.split(r"[│|]", line)]
        if len(cells) >= 3 and any(re.fullmatch(r"\d{4,}", cell) for cell in cells[:2]):
            rows.append(cells[:2])
    local = [first for first, _ in rows if first]
    remote = [second for _, second in rows if second]
    if local != versions or remote != versions[:len(remote)] or remote[:4] != ["0001", "0002", "0003", "0004"]:
        raise ValueError("Production migration history diverges from the reviewed local sequence.")
    return files[len(remote):]


def validate_dry_run(expected: list[str], output: str) -> None:
    planned = re.findall(r"^\s*[•*-]\s+(\d{4,}_[a-zA-Z0-9_-]+\.sql)\s*$", output, re.MULTILINE)
    if planned != expected or (
        expected and "Would push these migrations:" not in output
    ) or (
        not expected and "Remote database is up to date." not in output
    ):
        raise ValueError("Supabase dry run differs from the reviewed migration plan.")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("ledger", type=Path)
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--dry-run", type=Path)
    group.add_argument("--verify", action="store_true")
    args = parser.parse_args()
    try:
        plan = pending_migrations(
            sorted(path.name for path in Path("supabase/migrations").glob("*.sql")),
            args.ledger.read_text(encoding="utf-8"),
        )
        if args.dry_run:
            validate_dry_run(plan, args.dry_run.read_text(encoding="utf-8"))
        elif args.verify:
            if plan:
                raise ValueError("Expected all migrations to be recorded in production.")
        else:
            print("\n".join(plan), end="\n" if plan else "")
    except ValueError as error:
        parser.exit(1, f"{error}\n")
