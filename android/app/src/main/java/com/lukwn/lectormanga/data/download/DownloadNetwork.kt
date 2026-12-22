package com.lukwn.lectormanga.data.download

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.flow.distinctUntilChanged

/** What downloading to this device needs to know about the connection. */
class DownloadNetwork(context: Context) {
    private val connectivity = context.getSystemService(ConnectivityManager::class.java)

    /** True with no network too. */
    fun isMetered(): Boolean = connectivity.activeNetwork == null || connectivity.isActiveNetworkMetered

    /** Whether there is a network downloads may use. */
    fun canDownload(wifiOnly: Boolean): Boolean =
        connectivity.activeNetwork != null && !(wifiOnly && connectivity.isActiveNetworkMetered)

    val metered: Flow<Boolean> = callbackFlow {
        val callback = object : ConnectivityManager.NetworkCallback() {
            override fun onCapabilitiesChanged(network: Network, capabilities: NetworkCapabilities) {
                trySend(!capabilities.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_METERED))
            }

            override fun onLost(network: Network) {
                trySend(true)
            }
        }
        trySend(isMetered())
        connectivity.registerDefaultNetworkCallback(callback)
        awaitClose { connectivity.unregisterNetworkCallback(callback) }
    }.distinctUntilChanged()
}
