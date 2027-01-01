package com.inversioneswilliansmarte.app.hardware

import android.Manifest
import android.annotation.SuppressLint
import android.bluetooth.BluetoothAdapter
import android.bluetooth.BluetoothDevice
import android.bluetooth.BluetoothManager
import android.bluetooth.BluetoothSocket
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import java.io.IOException
import java.util.UUID

data class PairedPrinterDevice(
    val name: String,
    val address: String,
)

object BluetoothPrinterManager {

    private val SPP_UUID: UUID = UUID.fromString("00001101-0000-1000-8000-00805F9B34FB")
    private const val CHUNK_SIZE_BYTES = 512
    private const val CHUNK_DELAY_MS = 20L
    private const val POST_FLUSH_DELAY_MS = 250L

    fun requiredPermissions(): Array<String> {
        return if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            arrayOf(
                Manifest.permission.BLUETOOTH_CONNECT,
                Manifest.permission.BLUETOOTH_SCAN,
            )
        } else {
            emptyArray()
        }
    }

    fun hasBluetoothPermissions(context: Context): Boolean {
        val required = requiredPermissions()
        if (required.isEmpty()) return true
        return required.all { permission ->
            ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED
        }
    }

    @SuppressLint("MissingPermission")
    fun getPairedDevices(context: Context): Result<List<PairedPrinterDevice>> {
        if (!hasBluetoothPermissions(context)) {
            return Result.failure(
                SecurityException("Faltan permisos de Bluetooth. Autorízalos para listar impresoras vinculadas.")
            )
        }

        val adapter = getBluetoothAdapter(context)
            ?: return Result.failure(IllegalStateException("Este dispositivo no cuenta con Bluetooth."))

        if (!adapter.isEnabled) {
            return Result.failure(IllegalStateException("El Bluetooth está apagado. Actívalo para continuar."))
        }

        return try {
            val devices = adapter.bondedDevices
                .orEmpty()
                .map { device ->
                    PairedPrinterDevice(
                        name = device.name?.trim().takeUnless { it.isNullOrEmpty() } ?: "Impresora Bluetooth",
                        address = device.address,
                    )
                }
                .sortedWith(
                    compareByDescending<PairedPrinterDevice> { looksLikeThermalPrinter(it.name) }
                        .thenBy { it.name.lowercase() }
                )
            Result.success(devices)
        } catch (_: SecurityException) {
            Result.failure(
                SecurityException("No se concedió permiso para leer dispositivos Bluetooth vinculados.")
            )
        } catch (e: Exception) {
            Result.failure(
                IOException("No se pudieron cargar las impresoras Bluetooth: ${e.message ?: "error desconocido"}")
            )
        }
    }

    suspend fun printBytes(
        context: Context,
        macAddress: String,
        data: ByteArray,
    ): Result<Unit> = withContext(Dispatchers.IO) {
        val normalizedAddress = macAddress.trim().uppercase()
        if (normalizedAddress.isEmpty()) {
            return@withContext Result.failure(
                IllegalArgumentException("Selecciona una impresora Bluetooth antes de imprimir.")
            )
        }
        if (data.isEmpty()) {
            return@withContext Result.failure(
                IllegalArgumentException("No hay datos para enviar a la impresora.")
            )
        }
        if (!hasBluetoothPermissions(context)) {
            return@withContext Result.failure(
                SecurityException("Faltan permisos de Bluetooth para imprimir.")
            )
        }

        val adapter = getBluetoothAdapter(context)
            ?: return@withContext Result.failure(
                IllegalStateException("Este dispositivo no cuenta con Bluetooth.")
            )

        if (!adapter.isEnabled) {
            return@withContext Result.failure(
                IllegalStateException("El Bluetooth está apagado. Actívalo e intenta de nuevo.")
            )
        }

        if (!BluetoothAdapter.checkBluetoothAddress(normalizedAddress)) {
            return@withContext Result.failure(
                IllegalArgumentException("La dirección Bluetooth de la impresora no es válida.")
            )
        }

        sendBytesOverRfcomm(adapter, normalizedAddress, data)
    }

    @SuppressLint("MissingPermission")
    private suspend fun sendBytesOverRfcomm(
        adapter: BluetoothAdapter,
        macAddress: String,
        data: ByteArray,
    ): Result<Unit> {
        var socket: BluetoothSocket? = null
        return try {
            val device: BluetoothDevice = adapter.getRemoteDevice(macAddress)

            runCatching {
                if (adapter.isDiscovering) {
                    adapter.cancelDiscovery()
                }
            }

            socket = connectWithFallback(device)
            val outputStream = socket.outputStream

            var offset = 0
            while (offset < data.size) {
                val end = (offset + CHUNK_SIZE_BYTES).coerceAtMost(data.size)
                outputStream.write(data, offset, end - offset)
                outputStream.flush()
                offset = end
                if (offset < data.size) {
                    delay(CHUNK_DELAY_MS)
                }
            }

            outputStream.flush()
            delay(POST_FLUSH_DELAY_MS)
            Result.success(Unit)
        } catch (_: SecurityException) {
            Result.failure(
                SecurityException("No se concedió permiso para conectarse a la impresora Bluetooth.")
            )
        } catch (_: IOException) {
            Result.failure(
                IOException("No se pudo imprimir. Verifica que la impresora esté encendida, vinculada y cerca del teléfono.")
            )
        } catch (e: Exception) {
            Result.failure(
                IOException("Error al enviar el recibo a la impresora: ${e.message ?: "error inesperado"}")
            )
        } finally {
            runCatching { socket?.outputStream?.close() }
            runCatching { socket?.close() }
        }
    }

    @SuppressLint("MissingPermission")
    @Throws(IOException::class)
    private fun connectWithFallback(device: BluetoothDevice): BluetoothSocket {
        val secureSocket = device.createRfcommSocketToServiceRecord(SPP_UUID)
        return try {
            secureSocket.connect()
            secureSocket
        } catch (secureError: IOException) {
            runCatching { secureSocket.close() }
            val insecureSocket = device.createInsecureRfcommSocketToServiceRecord(SPP_UUID)
            try {
                insecureSocket.connect()
                insecureSocket
            } catch (insecureError: IOException) {
                runCatching { insecureSocket.close() }
                throw insecureError.also { it.addSuppressed(secureError) }
            }
        }
    }

    private fun getBluetoothAdapter(context: Context): BluetoothAdapter? {
        return context.getSystemService(BluetoothManager::class.java)?.adapter
    }

    private fun looksLikeThermalPrinter(name: String): Boolean {
        val lower = name.lowercase()
        val keywords = listOf(
            "printer",
            "impresora",
            "pos",
            "mpt",
            "mtp",
            "pt-",
            "rpp",
            "btp",
            "gp-",
            "xp-",
            "58",
            "80",
            "thermal",
            "termica",
            "innerprinter",
            "sunmi",
        )
        return keywords.any { lower.contains(it) }
    }
}
