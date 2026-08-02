package com.cobraclaro

import android.app.Activity
import android.graphics.Color
import android.graphics.Typeface
import android.os.Bundle
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView

class MainActivity : Activity() {
    private val forest = Color.rgb(12, 57, 51)
    private val teal = Color.rgb(20, 132, 116)
    private val lime = Color.rgb(200, 235, 104)
    private val ink = Color.rgb(21, 41, 37)
    private val muted = Color.rgb(102, 124, 118)
    private val surface = Color.WHITE

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.statusBarColor = forest
        window.navigationBarColor = Color.rgb(243, 247, 243)
        setContentView(buildWorkspace())
    }

    private fun buildWorkspace(): View {
        val content = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(22), dp(24), dp(22), dp(32))
            setBackgroundColor(Color.rgb(243, 247, 243))
        }
        content.addView(brand())
        content.addView(label("MIÉRCOLES, 29 DE JULIO", 10, teal).apply {
            setPadding(0, dp(32), 0, dp(8))
            letterSpacing = 0.12f
        })
        content.addView(label("Buenos días, Gustavo", 28, ink, Typeface.BOLD))
        content.addView(label("Así se mueve tu dinero hoy.", 14, muted).apply {
            setPadding(0, dp(6), 0, dp(24))
        })

        content.addView(summaryCard())
        content.addView(sectionTitle("Resumen de cartera"))
        content.addView(metricCard("Cartera total", "S/ 69,820.00", "Saldo abierto actualizado", teal))
        content.addView(metricCard("Monto vencido", "S/ 31,200.00", "4 facturas requieren acción", Color.rgb(226, 100, 79)))
        content.addView(metricCard("Promesas activas", "S/ 6,380.00", "1 compromiso activo", Color.rgb(196, 139, 43)))

        content.addView(sectionTitle("Acciones rápidas"))
        content.addView(actionButton("Registrar gestión").apply {
            setOnClickListener {
                text = "Gestión lista para sincronizar"
                isEnabled = false
            }
        })
        content.addView(label(
            "Los comandos pendientes se conservan cifrados y separados por cuenta.",
            11,
            muted,
        ).apply {
            setPadding(0, dp(12), 0, 0)
        })

        return ScrollView(this).apply {
            isFillViewport = true
            addView(
                content,
                ViewGroup.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT,
                ),
            )
        }
    }

    private fun brand() = LinearLayout(this).apply {
        gravity = Gravity.CENTER_VERTICAL
        addView(label("▥", 21, forest, Typeface.BOLD).apply {
            gravity = Gravity.CENTER
            setBackgroundColor(lime)
        }, LinearLayout.LayoutParams(dp(40), dp(40)))
        addView(LinearLayout(this@MainActivity).apply {
            orientation = LinearLayout.VERTICAL
            setPadding(dp(12), 0, 0, 0)
            addView(label("CobraClaro", 20, ink, Typeface.BOLD))
            addView(label("COBRANZA INTELIGENTE", 9, muted).apply {
                letterSpacing = 0.1f
            })
        })
    }

    private fun summaryCard() = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(20), dp(18), dp(20), dp(18))
        background = rounded(forest, 18f)
        addView(label("FOCO DE HOY", 9, lime, Typeface.BOLD).apply {
            letterSpacing = 0.12f
        })
        addView(label("3 cobros prioritarios", 21, Color.WHITE, Typeface.BOLD).apply {
            setPadding(0, dp(6), 0, dp(4))
        })
        addView(label("S/ 24,820 concentrados en cuentas vencidas.", 12, Color.rgb(186, 207, 201)))
    }.withSpacing(bottom = 8)

    private fun metricCard(
        title: String,
        value: String,
        helper: String,
        accent: Int,
    ) = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL
        setPadding(dp(18), dp(16), dp(18), dp(16))
        background = rounded(surface, 16f)
        addView(label(title, 12, muted, Typeface.BOLD))
        addView(label(value, 23, ink, Typeface.BOLD).apply {
            setPadding(0, dp(5), 0, dp(5))
        })
        addView(label(helper, 11, accent, Typeface.BOLD))
    }.withSpacing(bottom = 10)

    private fun sectionTitle(value: String) = label(value, 16, ink, Typeface.BOLD).apply {
        setPadding(0, dp(24), 0, dp(12))
    }

    private fun actionButton(value: String) = Button(this).apply {
        text = value
        textSize = 13f
        setTextColor(forest)
        isAllCaps = false
        typeface = Typeface.DEFAULT_BOLD
        background = rounded(lime, 14f)
        minHeight = dp(52)
    }

    private fun label(
        value: String,
        size: Int,
        color: Int,
        style: Int = Typeface.NORMAL,
    ) = TextView(this).apply {
        text = value
        textSize = size.toFloat()
        setTextColor(color)
        typeface = Typeface.create("sans-serif", style)
    }

    private fun View.withSpacing(bottom: Int): View = apply {
        layoutParams = LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT,
            ViewGroup.LayoutParams.WRAP_CONTENT,
        ).apply { bottomMargin = dp(bottom) }
    }

    private fun rounded(color: Int, radius: Float) =
        android.graphics.drawable.GradientDrawable().apply {
            setColor(color)
            cornerRadius = dp(radius.toInt()).toFloat()
        }

    private fun dp(value: Int): Int =
        (value * resources.displayMetrics.density).toInt()
}
