import { DatabaseSync } from "node:sqlite";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { randomBytes, createCipheriv, createDecipheriv } from "node:crypto";
import { AsyncLocalStorage } from "node:async_hooks";
import pg from "pg";

function connection(query, close, transactionConnection, serialize = true) {
  const context = new AsyncLocalStorage();
  let waiting = Promise.resolve();
  const locked = (work) => {
    const result = waiting.then(work);
    waiting = result.catch(() => {});
    return result;
  };
  const execute = (sql, values = []) => {
    const active = context.getStore();
    return active
      ? active(sql, values)
      : serialize
        ? locked(() => query(sql, values))
        : query(sql, values);
  };
  const statements = new Map();
  return {
    prepare(sql) {
      if (!statements.has(sql))
        statements.set(sql, {
          async all(...values) {
            return (await execute(sql, values)).rows;
          },
          async get(...values) {
            return (await execute(sql, values)).rows[0];
          },
          async run(...values) {
            return { changes: (await execute(sql, values)).rowCount };
          },
        });
      return statements.get(sql);
    },
    async exec(sql) {
      await execute(sql);
    },
    async transaction(work) {
      if (context.getStore())
        throw Error("İç içe veritabanı işlemi desteklenmiyor.");
      return locked(async () => {
        const acquired = await transactionConnection();
        try {
          await acquired.query("BEGIN", []);
          const result = await context.run(acquired.query, work);
          await acquired.query("COMMIT", []);
          return result;
        } catch (error) {
          try {
            await acquired.query("ROLLBACK", []);
          } catch {}
          throw error;
        } finally {
          acquired.release();
        }
      });
    },
    async close() {
      await waiting;
      statements.clear();
      await close();
    },
  };
}

export function openDatabase(file) {
  if (file !== ":memory:") mkdirSync(dirname(file), { recursive: true });
  const database = new DatabaseSync(file, {
    enableForeignKeyConstraints: true,
  });
  database.exec(
    "PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON;",
  );
  const statements = new Map();
  const query = (sql, values) => {
    if (
      !values.length &&
      (sql.includes(";") ||
        /^(BEGIN|COMMIT|ROLLBACK|ALTER|CREATE|DROP)/i.test(sql.trim()))
    ) {
      database.exec(sql);
      return { rows: [], rowCount: 0 };
    }
    if (!statements.has(sql)) statements.set(sql, database.prepare(sql));
    const statement = statements.get(sql);
    return statement.columns().length
      ? { rows: statement.all(...values), rowCount: 0 }
      : { rows: [], rowCount: statement.run(...values).changes };
  };
  const db = connection(
    query,
    () => {
      statements.clear();
      database.close();
    },
    async () => ({ query, release() {} }),
  );
  db.columns = async (table) =>
    (await db.prepare(`PRAGMA table_info(${table})`).all()).map((c) => c.name);
  return db;
}

export async function openPostgres(url) {
  const address = new URL(url);
  for (const name of ["ssl", "sslmode", "sslcert", "sslkey", "sslrootcert"])
    address.searchParams.delete(name);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(address.hostname);
  const pool = new pg.Pool({
    connectionString: address.toString(),
    max: 4,
    connectionTimeoutMillis: 10000,
    ssl: local ? false : { rejectUnauthorized: true },
    application_name: "sesli",
    types: {
      getTypeParser(oid, format) {
        if (oid !== 20) return pg.types.getTypeParser(oid, format);
        return (value) => {
          const number = Number(value);
          if (!Number.isSafeInteger(number))
            throw Error("Tamsayı sınırı aşıldı.");
          return number;
        };
      },
    },
  });
  pool.on("error", () => console.error("PostgreSQL bağlantısı kesildi."));
  const parameters = (sql) => {
    let index = 0;
    return sql.replace(/'(?:''|[^'])*'|"(?:""|[^"])*"|\?/g, (part) =>
      part === "?" ? "$" + ++index : part,
    );
  };
  try {
    const schema = await pool.query(
      "SELECT 1 FROM pg_namespace WHERE nspname='sesli'",
    );
    if (!schema.rows.length)
      await pool.query(
        "CREATE SCHEMA sesli; REVOKE ALL ON SCHEMA sesli FROM PUBLIC",
      );
  } catch (error) {
    await pool.end();
    throw error;
  }
  const configured = new WeakSet();
  const queryNames = new Map();
  const acquire = async () => {
    const client = await pool.connect();
    try {
      if (!configured.has(client)) {
        await client.query("SET search_path=sesli,pg_catalog");
        configured.add(client);
      }
      return client;
    } catch (error) {
      client.release(true);
      throw error;
    }
  };
  const run = (client, sql, values) => {
    if (!queryNames.has(sql)) queryNames.set(sql, "sesli_" + queryNames.size);
    return client.query(
      values.length
        ? { name: queryNames.get(sql), text: parameters(sql), values }
        : { text: parameters(sql), values },
    );
  };
  const query = async (sql, values) => {
    const client = await acquire();
    try {
      return await run(client, sql, values);
    } finally {
      client.release();
    }
  };
  const db = connection(
    query,
    () => pool.end(),
    async () => {
      const client = await acquire();
      return {
        query: (sql, values) => run(client, sql, values),
        release: () => client.release(),
      };
    },
    false,
  );
  db.columns = async (table) =>
    (
      await db
        .prepare(
          "SELECT column_name AS name FROM information_schema.columns WHERE table_schema='sesli' AND table_name=?",
        )
        .all(table)
    ).map((c) => c.name);
  return db;
}

export function secretVault(file) {
  let key;
  if (process.env.SESLI_MASTER_KEY)
    key = Buffer.from(process.env.SESLI_MASTER_KEY, "base64");
  else if (file === ":memory:") key = randomBytes(32);
  else {
    const path = join(dirname(file), "sesli.key");
    try {
      key = readFileSync(path);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
      key = randomBytes(32);
      writeFileSync(path, key, { mode: 0o600, flag: "wx" });
    }
  }
  if (key.length !== 32)
    throw Error("SESLI_MASTER_KEY base64 biçiminde 32 bayt olmalı.");
  return {
    seal(text) {
      const nonce = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", key, nonce);
      const encrypted = Buffer.concat([
        cipher.update(text, "utf8"),
        cipher.final(),
      ]);
      return [
        "v1",
        nonce.toString("base64"),
        cipher.getAuthTag().toString("base64"),
        encrypted.toString("base64"),
      ].join(":");
    },
    open(text) {
      const [version, nonce, tag, encrypted] = text.split(":");
      if (version !== "v1") throw Error("Geçersiz 2FA anahtar biçimi.");
      const cipher = createDecipheriv(
        "aes-256-gcm",
        key,
        Buffer.from(nonce, "base64"),
      );
      cipher.setAuthTag(Buffer.from(tag, "base64"));
      return Buffer.concat([
        cipher.update(Buffer.from(encrypted, "base64")),
        cipher.final(),
      ]).toString("utf8");
    },
  };
}
