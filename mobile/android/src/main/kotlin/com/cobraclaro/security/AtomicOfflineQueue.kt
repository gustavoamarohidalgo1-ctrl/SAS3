package com.cobraclaro.security

import android.content.Context
import android.content.ContentValues
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper

data class QueuedCommand(
    val id: String,
    val accountId: String,
    val region: String,
    val encryptedPayload: ByteArray,
    val nonce: ByteArray,
    val fencingToken: Long,
    val createdAt: Long = System.currentTimeMillis(),
)

data class LeasedCommand(
    val command: QueuedCommand,
    val attempts: Int,
    val leaseGeneration: Long,
)

class AtomicOfflineQueue(context: Context) :
    SQLiteOpenHelper(context, "cobraclaro-offline.db", null, 2) {
    override fun onConfigure(database: SQLiteDatabase) {
        database.enableWriteAheadLogging()
        database.execSQL("PRAGMA foreign_keys = ON")
    }

    override fun onCreate(database: SQLiteDatabase) {
        database.execSQL(
            """
            CREATE TABLE queued_commands (
              id TEXT PRIMARY KEY,
              account_id TEXT NOT NULL,
              region TEXT NOT NULL,
              encrypted_payload BLOB NOT NULL,
              nonce BLOB NOT NULL,
              fencing_token INTEGER NOT NULL,
              created_at INTEGER NOT NULL,
              available_at INTEGER NOT NULL DEFAULT 0,
              attempts INTEGER NOT NULL DEFAULT 0,
              lease_owner TEXT,
              lease_until INTEGER,
              lease_generation INTEGER NOT NULL DEFAULT 0,
              last_error TEXT
            )
            """.trimIndent(),
        )
        database.execSQL(
            """
            CREATE TABLE account_fences (
              account_id TEXT NOT NULL,
              region TEXT NOT NULL,
              fencing_token INTEGER NOT NULL,
              PRIMARY KEY (account_id, region)
            )
            """.trimIndent(),
        )
        database.execSQL(
            "CREATE INDEX queued_commands_account_idx " +
                "ON queued_commands(account_id, region, available_at, " +
                "lease_until, created_at)",
        )
    }

    override fun onUpgrade(
        database: SQLiteDatabase,
        oldVersion: Int,
        newVersion: Int,
    ) {
        if (oldVersion < 2) {
            database.execSQL(
                "ALTER TABLE queued_commands ADD COLUMN " +
                    "available_at INTEGER NOT NULL DEFAULT 0",
            )
            database.execSQL(
                "ALTER TABLE queued_commands ADD COLUMN " +
                    "attempts INTEGER NOT NULL DEFAULT 0",
            )
            database.execSQL(
                "ALTER TABLE queued_commands ADD COLUMN lease_owner TEXT",
            )
            database.execSQL(
                "ALTER TABLE queued_commands ADD COLUMN lease_until INTEGER",
            )
            database.execSQL(
                "ALTER TABLE queued_commands ADD COLUMN " +
                    "lease_generation INTEGER NOT NULL DEFAULT 0",
            )
            database.execSQL(
                "ALTER TABLE queued_commands ADD COLUMN last_error TEXT",
            )
            database.execSQL(
                """
                CREATE TABLE account_fences (
                  account_id TEXT NOT NULL,
                  region TEXT NOT NULL,
                  fencing_token INTEGER NOT NULL,
                  PRIMARY KEY (account_id, region)
                )
                """.trimIndent(),
            )
            database.execSQL(
                """
                INSERT INTO account_fences (account_id, region, fencing_token)
                SELECT account_id, region, MAX(fencing_token)
                FROM queued_commands
                GROUP BY account_id, region
                """.trimIndent(),
            )
            database.execSQL(
                "CREATE INDEX IF NOT EXISTS queued_commands_available_idx " +
                    "ON queued_commands(account_id, region, available_at, " +
                    "lease_until, created_at)",
            )
        }
    }

    fun enqueue(command: QueuedCommand) {
        writableDatabase.transaction {
            val currentFence = rawQuery(
                "SELECT fencing_token FROM account_fences " +
                    "WHERE account_id = ? AND region = ?",
                arrayOf(command.accountId, command.region),
            ).use { cursor ->
                if (cursor.moveToFirst()) cursor.getLong(0) else null
            }
            require(currentFence == null || command.fencingToken >= currentFence) {
                "El comando pertenece a una sesión obsoleta."
            }
            if (currentFence != null && command.fencingToken > currentFence) {
                delete(
                    "queued_commands",
                    "account_id = ? AND region = ? AND fencing_token < ?",
                    arrayOf(
                        command.accountId,
                        command.region,
                        command.fencingToken.toString(),
                    ),
                )
            }
            val fence = ContentValues().apply {
                put("account_id", command.accountId)
                put("region", command.region)
                put("fencing_token", command.fencingToken)
            }
            insertWithOnConflict(
                "account_fences",
                null,
                fence,
                SQLiteDatabase.CONFLICT_IGNORE,
            )
            update(
                "account_fences",
                fence,
                "account_id = ? AND region = ? AND fencing_token < ?",
                arrayOf(
                    command.accountId,
                    command.region,
                    command.fencingToken.toString(),
                ),
            )
            val values = ContentValues().apply {
                put("id", command.id)
                put("account_id", command.accountId)
                put("region", command.region)
                put("encrypted_payload", command.encryptedPayload)
                put("nonce", command.nonce)
                put("fencing_token", command.fencingToken)
                put("created_at", command.createdAt)
            }
            insertOrThrow("queued_commands", null, values)
        }
    }

    fun claim(
        accountId: String,
        region: String,
        workerId: String,
        leaseMillis: Long = 60_000,
        now: Long = System.currentTimeMillis(),
    ): LeasedCommand? = writableDatabase.transaction {
        require(workerId.isNotBlank() && leaseMillis in 1_000..300_000)
        val command = rawQuery(
            """
            SELECT id, encrypted_payload, nonce, fencing_token, created_at,
                   attempts, lease_generation
            FROM queued_commands
            WHERE account_id = ? AND region = ? AND available_at <= ?
              AND (lease_until IS NULL OR lease_until <= ?)
              AND fencing_token = (
                SELECT fencing_token FROM account_fences
                WHERE account_id = ? AND region = ?
              )
            ORDER BY created_at, id
            LIMIT 1
            """.trimIndent(),
            arrayOf(
                accountId,
                region,
                now.toString(),
                now.toString(),
                accountId,
                region,
            ),
        ).use { cursor ->
            if (!cursor.moveToFirst()) return@transaction null
            QueuedCommand(
                id = cursor.getString(0),
                accountId = accountId,
                region = region,
                encryptedPayload = cursor.getBlob(1),
                nonce = cursor.getBlob(2),
                fencingToken = cursor.getLong(3),
                createdAt = cursor.getLong(4),
            ) to Pair(cursor.getInt(5), cursor.getLong(6))
        }
        val generation = command.second.second + 1
        val values = ContentValues().apply {
            put("lease_owner", workerId)
            put("lease_until", now + leaseMillis)
            put("lease_generation", generation)
            put("attempts", command.second.first + 1)
        }
        val updated = update(
            "queued_commands",
            values,
            "id = ? AND lease_generation = ? " +
                "AND (lease_until IS NULL OR lease_until <= ?)",
            arrayOf(
                command.first.id,
                command.second.second.toString(),
                now.toString(),
            ),
        )
        if (updated != 1) return@transaction null
        LeasedCommand(command.first, command.second.first + 1, generation)
    }

    fun acknowledge(
        id: String,
        workerId: String,
        leaseGeneration: Long,
    ): Boolean = writableDatabase.transaction {
        delete(
            "queued_commands",
            "id = ? AND lease_owner = ? AND lease_generation = ?",
            arrayOf(id, workerId, leaseGeneration.toString()),
        ) == 1
    }

    fun release(
        id: String,
        workerId: String,
        leaseGeneration: Long,
        retryAt: Long,
        error: String,
    ): Boolean = writableDatabase.transaction {
        val values = ContentValues().apply {
            putNull("lease_owner")
            putNull("lease_until")
            put("available_at", retryAt)
            put("last_error", error.take(500))
        }
        update(
            "queued_commands",
            values,
            "id = ? AND lease_owner = ? AND lease_generation = ?",
            arrayOf(id, workerId, leaseGeneration.toString()),
        ) == 1
    }

    fun countForAccount(accountId: String): Int =
        readableDatabase.rawQuery(
            "SELECT COUNT(*) FROM queued_commands WHERE account_id = ?",
            arrayOf(accountId),
        ).use { cursor ->
            cursor.moveToFirst()
            cursor.getInt(0)
        }

    fun removeAccount(accountId: String) {
        writableDatabase.transaction {
            delete(
                "queued_commands",
                "account_id = ?",
                arrayOf(accountId),
            )
        }
    }
}

private inline fun <T> SQLiteDatabase.transaction(
    block: SQLiteDatabase.() -> T,
): T {
    beginTransaction()
    try {
        val result = block()
        setTransactionSuccessful()
        return result
    } finally {
        endTransaction()
    }
}
