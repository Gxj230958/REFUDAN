import fs from "node:fs";
import path from "node:path";
import type { RefudanStore } from "./domain";
import { hashPassword } from "./auth";
import { IMPORTED_ACCOUNT_DEFAULT_PASSWORD } from "./auth-constants";
import {
  clearMysqlBusinessData,
  ensureMysqlSchema,
  mysqlDatabasePreview,
  mysqlConfigured,
  readStoreFromMysql,
  upsertAuthUser,
  writeStoreToMysql,
} from "./mysql";

export type PersistenceMode = "file" | "mysql";

export interface PersistenceSummary {
  mode: PersistenceMode;
  fileStorePath: string;
  databaseConfigured: boolean;
  databaseUrlPreview: string;
  databaseEngine: "mysql";
  message: string;
}

export interface StoreRepository {
  mode: PersistenceMode;
  readStore: () => Promise<RefudanStore | null>;
  writeStore: (store: RefudanStore) => Promise<void>;
}

export interface PersistenceImportResult {
  ok: boolean;
  sourceMode: PersistenceMode;
  targetMode: PersistenceMode;
  reason: string;
  defaultPassword?: string;
  counts?: {
    users: number;
    profiles: number;
    buildJobs: number;
    sessions: number;
    handoffRequests: number;
    ratings: number;
    profileVersions: number;
  };
}

export function getPersistenceMode(): PersistenceMode {
  if (mysqlConfigured()) {
    return "mysql";
  }
  return "file";
}

export function resolveFileStorePath() {
  const root = path.resolve(process.cwd(), "..", "..");
  const dir = path.join(root, ".refudan-dev");
  const file = path.join(dir, "store.json");
  return { dir, file };
}

function ensureFileStoreDir() {
  const { dir } = resolveFileStorePath();
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
}

function fileRepository(): StoreRepository {
  return {
    mode: "file",
    async readStore() {
      const { file } = resolveFileStorePath();
      if (!fs.existsSync(file)) return null;
      return JSON.parse(fs.readFileSync(file, "utf8")) as RefudanStore;
    },
    async writeStore(store) {
      ensureFileStoreDir();
      const { file } = resolveFileStorePath();
      fs.writeFileSync(file, JSON.stringify(store, null, 2), "utf8");
    },
  };
}

function mysqlRepository(): StoreRepository {
  return {
    mode: "mysql",
    readStore: readStoreFromMysql,
    async writeStore(store) {
      await writeStoreToMysql(store);
    },
  };
}

export function createStoreRepository(): StoreRepository {
  return getPersistenceMode() === "mysql" ? mysqlRepository() : fileRepository();
}

export function getPersistenceSummary(): PersistenceSummary {
  const mode = getPersistenceMode();
  return {
    mode,
    fileStorePath: ".refudan-dev/store.json",
    databaseConfigured: mysqlConfigured(),
    databaseUrlPreview: mysqlDatabasePreview(process.env.DATABASE_URL),
    databaseEngine: "mysql",
    message:
      mode === "mysql"
        ? "MySQL mode is active. REFUDAN business data is loaded from MySQL 8."
        : "File mode is active for local fallback. Set a MySQL DATABASE_URL to enable the V1 data layer.",
  };
}

export async function importFileStoreToMysql(): Promise<PersistenceImportResult> {
  const source = fileRepository();
  const store = await source.readStore();

  if (!store) {
    return {
      ok: false,
      sourceMode: "file",
      targetMode: "mysql",
      reason: "File store does not exist yet.",
    };
  }

  const schema = await ensureMysqlSchema();
  if (!schema.ok) {
    return {
      ok: false,
      sourceMode: "file",
      targetMode: "mysql",
      reason: schema.reason,
    };
  }

  await clearMysqlBusinessData();
  await writeStoreToMysql(store);
  const passwordHash = await hashPassword(IMPORTED_ACCOUNT_DEFAULT_PASSWORD);
  const mysqlStore = await readStoreFromMysql();

  if (mysqlStore) {
    const enrichedStore = {
      ...mysqlStore,
      users: mysqlStore.users.map((user) => ({
        ...user,
      })),
    };

    for (const user of enrichedStore.users) {
      await upsertAuthUser({
        id: user.id,
        role: user.role,
        displayName: user.displayName,
        email: user.email,
        passwordHash,
        school: user.school || null,
        major: user.major || null,
        graduationYear: user.graduationYear || null,
      });
    }
  }

  return {
    ok: true,
    sourceMode: "file",
    targetMode: "mysql",
    reason: "Imported the current file-backed REFUDAN store into MySQL.",
    defaultPassword: IMPORTED_ACCOUNT_DEFAULT_PASSWORD,
    counts: {
      users: store.users.length,
      profiles: store.profiles.length,
      buildJobs: store.buildJobs.length,
      sessions: store.sessions.length,
      handoffRequests: store.handoffRequests.length,
      ratings: store.ratings.length,
      profileVersions: store.profileVersions.length,
    },
  };
}
