package com.cobraclaro

import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.TextView
import androidx.test.core.app.ActivityScenario
import androidx.test.ext.junit.runners.AndroidJUnit4
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class MainActivityTest {
    @Test
    fun rendersOperationalSummaryAndQueuesAnAction() {
        ActivityScenario.launch(MainActivity::class.java).use { scenario ->
            scenario.onActivity { activity ->
                val root = activity.window.decorView
                val texts = descendants(root)
                    .filterIsInstance<TextView>()
                    .map { it.text.toString() }
                assertTrue(texts.contains("CobraClaro"))
                assertTrue(texts.contains("Cartera total"))
                assertTrue(texts.contains("3 cobros prioritarios"))

                val action = descendants(root)
                    .filterIsInstance<Button>()
                    .first { it.text == "Registrar gestión" }
                action.performClick()

                assertTrue(action.text == "Gestión lista para sincronizar")
                assertTrue(!action.isEnabled)
            }
        }
    }

    private fun descendants(root: View): Sequence<View> = sequence {
        yield(root)
        if (root is ViewGroup) {
            for (index in 0 until root.childCount) {
                yieldAll(descendants(root.getChildAt(index)))
            }
        }
    }
}
