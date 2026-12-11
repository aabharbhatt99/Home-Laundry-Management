// One small database interface that works with both Cloudflare D1 and SQLite on a home PC.
// all(sql, params) -> rows, get(sql, params) -> row|null, run(sql, params) -> {lastId}, exec(sqlScript)

export function d1Adapter(d1) {
  return {
    async all(sql, p = []) { return (await d1.prepare(sql).bind(...p).all()).results || []; },
    async get(sql, p = []) { return (await d1.prepare(sql).bind(...p).first()) || null; },
    async run(sql, p = []) { const r = await d1.prepare(sql).bind(...p).run(); return { lastId: r.meta?.last_row_id }; },
    async exec(script) {
      // D1's exec wants one statement per line, so run them one by one
      const stmts = script.split(';').map((s) => s.trim()).filter(Boolean);
      await d1.batch(stmts.map((s) => d1.prepare(s)));
    }
  };
}

export function sqliteAdapter(db) {
  return {
    async all(sql, p = []) { return db.prepare(sql).all(...p); },
    async get(sql, p = []) { return db.prepare(sql).get(...p) || null; },
    async run(sql, p = []) { const r = db.prepare(sql).run(...p); return { lastId: Number(r.lastInsertRowid) }; },
    async exec(script) { db.exec(script); }
  };
}
