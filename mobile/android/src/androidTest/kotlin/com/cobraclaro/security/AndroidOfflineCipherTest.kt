package com.cobraclaro.security

import androidx.test.ext.junit.runners.AndroidJUnit4
import javax.crypto.AEADBadTagException
import org.junit.Assert.assertArrayEquals
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class AndroidOfflineCipherTest {
    @Test
    fun encryptsForOneAccountAndRejectsAnotherAccount() {
        val cipher = AndroidOfflineCipher(
            "instrumentation-${System.nanoTime()}",
        )
        val plaintext = "offline-command".toByteArray()
        val payload = cipher.encrypt(plaintext, "account-a".toByteArray())

        assertArrayEquals(
            plaintext,
            cipher.decrypt(payload, "account-a".toByteArray()),
        )
        org.junit.Assert.assertThrows(AEADBadTagException::class.java) {
            cipher.decrypt(payload, "account-b".toByteArray())
        }
    }
}
