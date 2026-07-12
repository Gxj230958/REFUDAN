import mysql from "mysql2/promise";
import { dbEnv } from "../env";

type MysqlPool = mysql.Pool;

const globalForMysql = globalThis as typeof globalThis & {
  __refudanMysqlPool?: MysqlPool;
  __refudanMysqlBootstrapPromise?: Promise<void>;
};

export function mysqlConfigured() {
  return dbEnv.configured();
}

function parseDatabaseUrl(databaseUrl: string) {
  const parsed = new URL(databaseUrl);
  const database = parsed.pathname.replace(/^\//, "");
  const adminPath = parsed.pathname;
  parsed.pathname = "/";

  return {
    adminUrl: parsed.toString(),
    database,
    originalPath: adminPath,
  };
}

async function ensureDatabaseExists() {
  const databaseUrl = dbEnv.url();
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not configured.");
  }

  const { adminUrl, database } = parseDatabaseUrl(databaseUrl);
  if (!database) {
    throw new Error("DATABASE_URL must include a database name.");
  }

  const connection = await mysql.createConnection({
    uri: adminUrl,
    multipleStatements: false,
    charset: "utf8mb4",
  });

  try {
    await connection.query(
      `CREATE DATABASE IF NOT EXISTS \`${database.replace(/`/g, "``")}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci`,
    );
  } finally {
    await connection.end();
  }
}

export async function ensureMysqlDatabase() {
  if (!globalForMysql.__refudanMysqlBootstrapPromise) {
    globalForMysql.__refudanMysqlBootstrapPromise = ensureDatabaseExists().catch((error) => {
      delete globalForMysql.__refudanMysqlBootstrapPromise;
      throw error;
    });
  }
  return globalForMysql.__refudanMysqlBootstrapPromise;
}

export function getMysqlPool() {
  const databaseUrl = dbEnv.url();
  if (!databaseUrl) {
    throw new Error("DATABASE_URL is not configured.");
  }

  if (!globalForMysql.__refudanMysqlPool) {
    globalForMysql.__refudanMysqlPool = mysql.createPool({
      uri: databaseUrl,
      waitForConnections: true,
      connectionLimit: 10,
      namedPlaceholders: false,
      dateStrings: true,
      charset: "utf8mb4",
    });
  }

  return globalForMysql.__refudanMysqlPool;
}
