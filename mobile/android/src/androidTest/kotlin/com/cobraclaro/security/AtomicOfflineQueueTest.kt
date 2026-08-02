package com.cobraclaro.security

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class AtomicOfflineQueueTest {
    @Test
    fun accountRemovalCannotDeleteAnotherAccountsCommands() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        context.deleteDatabase("cobraclaro-offline.db")
        val queue = AtomicOfflineQueue(context)
        queue.enqueue(QueuedCommand(
            "one", "account-a", "PE", byteArrayOf(1), byteArrayOf(2), 1,
        ))
        queue.enqueue(QueuedCommand(
            "two", "account-b", "PE", byteArrayOf(3), byteArrayOf(4), 2,
        ))

        queue.removeAccount("account-a")

        assertEquals(0, queue.countForAccount("account-a"))
        assertEquals(1, queue.countForAccount("account-b"))
        queue.close()
    }

    @Test
    fun leaseFencingPreventsStaleAcknowledgementAndRecoversAfterExpiry() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        context.deleteDatabase("cobraclaro-offline.db")
        val queue = AtomicOfflineQueue(context)
        queue.enqueue(QueuedCommand(
            "one", "account-a", "PE", byteArrayOf(1), byteArrayOf(2), 4, 100,
        ))

        val first = queue.claim("account-a", "PE", "worker-a", 1_000, 200)
        assertNotNull(first)
        assertNull(queue.claim("account-a", "PE", "worker-b", 1_000, 500))
        val second = queue.claim("account-a", "PE", "worker-b", 1_000, 1_201)
        assertNotNull(second)
        assertFalse(queue.acknowledge("one", "worker-a", first!!.leaseGeneration))
        assertTrue(queue.acknowledge("one", "worker-b", second!!.leaseGeneration))
        assertEquals(0, queue.countForAccount("account-a"))
        queue.close()
    }

    @Test
    fun newerSessionFenceMakesOlderCommandsIneligible() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        context.deleteDatabase("cobraclaro-offline.db")
        val queue = AtomicOfflineQueue(context)
        queue.enqueue(QueuedCommand(
            "old", "account-a", "PE", byteArrayOf(1), byteArrayOf(2), 5, 100,
        ))
        queue.enqueue(QueuedCommand(
            "new", "account-a", "PE", byteArrayOf(3), byteArrayOf(4), 6, 101,
        ))
        assertThrows(IllegalArgumentException::class.java) {
            queue.enqueue(QueuedCommand(
                "stale", "account-a", "PE",
                byteArrayOf(5), byteArrayOf(6), 5, 102,
            ))
        }

        val lease = queue.claim("account-a", "PE", "worker", now = 200)
        assertEquals("new", lease?.command?.id)
        queue.close()
    }

    @Test
    fun retryReleaseIsAlsoFenced() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        context.deleteDatabase("cobraclaro-offline.db")
        val queue = AtomicOfflineQueue(context)
        queue.enqueue(QueuedCommand(
            "one", "account-a", "PE", byteArrayOf(1), byteArrayOf(2), 1, 100,
        ))
        val lease = queue.claim("account-a", "PE", "worker", now = 200)!!
        assertFalse(queue.release(
            "one", "wrong-worker", lease.leaseGeneration, 400, "fallo",
        ))
        assertTrue(queue.release(
            "one", "worker", lease.leaseGeneration, 400, "fallo",
        ))
        assertNull(queue.claim("account-a", "PE", "worker-2", now = 399))
        assertNotNull(queue.claim("account-a", "PE", "worker-2", now = 400))
        queue.close()
    }

    @Test
    fun versionOneMigrationPreservesAndMakesCommandsClaimable() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        context.deleteDatabase("cobraclaro-offline.db")
        context.openOrCreateDatabase("cobraclaro-offline.db", 0, null).use {
            it.execSQL(
                """
                CREATE TABLE queued_commands (
                  id TEXT PRIMARY KEY,
                  account_id TEXT NOT NULL,
                  region TEXT NOT NULL,
                  encrypted_payload BLOB NOT NULL,
                  nonce BLOB NOT NULL,
                  fencing_token INTEGER NOT NULL,
                  created_at INTEGER NOT NULL
                )
                """.trimIndent(),
            )
            it.execSQL(
                """
                INSERT INTO queued_commands VALUES (
                  'legacy', 'account-a', 'PE', X'01', X'02', 7, 100
                )
                """.trimIndent(),
            )
            it.version = 1
        }

        val queue = AtomicOfflineQueue(context)
        val lease = queue.claim("account-a", "PE", "migration-worker", now = 200)
        assertEquals("legacy", lease?.command?.id)
        assertEquals(7L, lease?.command?.fencingToken)
        queue.close()
    }
}
