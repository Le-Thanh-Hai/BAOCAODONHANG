from pathlib import Path
import json
import sqlite3

project = Path(__file__).resolve().parent.parent
migrations = []
with sqlite3.connect(":memory:") as database:
    for path in sorted((project / "migrations").glob("*.sql")):
        statements = []
        pending = ""
        for line in path.read_text().splitlines(keepends=True):
            pending += line
            if sqlite3.complete_statement(pending):
                statement = pending.strip()
                database.execute(statement)
                statements.append(statement)
                pending = ""
        assert not pending.strip(), f"Missing statement terminator in {path.name}"
        migrations.append({"name": path.name, "statements": statements})
(project / "backend/setup-schema.json").write_text(json.dumps(migrations, ensure_ascii=False, indent=2) + "\n")
print("Setup schema:", len(migrations), "migrations,", sum(len(entry["statements"]) for entry in migrations), "statements")
