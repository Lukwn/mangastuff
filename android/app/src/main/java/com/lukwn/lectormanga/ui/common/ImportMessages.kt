package com.lukwn.lectormanga.ui.common

import android.content.Context
import android.widget.Toast
import com.lukwn.lectormanga.R
import com.lukwn.lectormanga.data.download.ImportResult

object ImportMessages {
    /** Tells the outcome of a folder scan. [quiet] skips it when there was nothing to import. */
    fun show(context: Context, result: Result<ImportResult>, quiet: Boolean = false) {
        val text = result.fold(
            onSuccess = { describe(context, it) ?: if (quiet) return else context.getString(R.string.import_nothing) },
            onFailure = { context.getString(R.string.import_failed, it.message.orEmpty()) },
        )
        Toast.makeText(context, text, Toast.LENGTH_LONG).show()
    }

    private fun describe(context: Context, result: ImportResult): String? {
        val res = context.resources
        return listOfNotNull(
            result.imported.takeIf { it > 0 }?.let { res.getQuantityString(R.plurals.import_recovered, it, it) },
            result.needServer.takeIf { it > 0 }?.let { res.getQuantityString(R.plurals.import_need_server, it, it) },
            result.unrecognized.takeIf { it > 0 }?.let { res.getQuantityString(R.plurals.import_unrecognized, it, it) },
        ).takeIf { it.isNotEmpty() }?.joinToString("\n")
    }
}
