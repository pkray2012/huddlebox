package hub.server

import java.net.Inet4Address
import java.net.NetworkInterface

/** Finds the address phones on the same Wi-Fi (or Ethernet) can reach this device at. */
object Lan {
    fun address(): String? {
        val candidates = try {
            NetworkInterface.getNetworkInterfaces()?.toList().orEmpty()
                .filter { it.isUp && !it.isLoopback && !it.isVirtual }
                .flatMap { nic -> nic.inetAddresses.toList().filterIsInstance<Inet4Address>().map { nic.name to it } }
        } catch (_: Exception) {
            return null
        }
        // Prefer home-network addresses (192.168.x, 10.x, 172.16-31.x) on Wi-Fi or Ethernet.
        return candidates.sortedBy { (name, addr) ->
            val lan = if (addr.isSiteLocalAddress) 0 else 2
            val nic = if (name.startsWith("wlan") || name.startsWith("eth") || name.startsWith("en")) 0 else 1
            lan + nic
        }.firstOrNull()?.second?.hostAddress
    }
}
