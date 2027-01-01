package com.inversioneswilliansmarte.app.data

import android.content.Context
import android.content.SharedPreferences
import com.inversioneswilliansmarte.app.BuildConfig
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json

class SessionManager(context: Context) {

    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private val json = Json {
        ignoreUnknownKeys = true
        isLenient = true
    }

    private val _userFlow = MutableStateFlow(loadStoredUser())
    val userFlow: StateFlow<AuthUser?> = _userFlow.asStateFlow()

    val currentUser: AuthUser?
        get() = _userFlow.value

    var accessToken: String?
        get() = prefs.getString(KEY_ACCESS_TOKEN, null)
        set(value) {
            prefs.edit().putNullableString(KEY_ACCESS_TOKEN, value).apply()
        }

    var refreshToken: String?
        get() = prefs.getString(KEY_REFRESH_TOKEN, null)
        set(value) {
            prefs.edit().putNullableString(KEY_REFRESH_TOKEN, value).apply()
        }

    var userId: String?
        get() = prefs.getString(KEY_USER_ID, null)
        set(value) {
            prefs.edit().putNullableString(KEY_USER_ID, value).apply()
        }

    var userName: String?
        get() = prefs.getString(KEY_USER_NAME, null)
        set(value) {
            prefs.edit().putNullableString(KEY_USER_NAME, value).apply()
        }

    var userUsername: String?
        get() = prefs.getString(KEY_USER_USERNAME, null)
        set(value) {
            prefs.edit().putNullableString(KEY_USER_USERNAME, value).apply()
        }

    var userRole: String?
        get() = prefs.getString(KEY_USER_ROLE, null)
        set(value) {
            prefs.edit().putNullableString(KEY_USER_ROLE, value).apply()
        }

    var apiBaseUrl: String
        get() = normalizeApiBaseUrl(prefs.getString(KEY_API_BASE_URL, null) ?: BuildConfig.DEFAULT_API_BASE_URL)
        set(value) {
            val normalized = normalizeApiBaseUrl(value)
            prefs.edit().putString(KEY_API_BASE_URL, normalized).apply()
        }

    var printerAddress: String?
        get() = prefs.getString(KEY_PRINTER_ADDRESS, null)
        set(value) {
            prefs.edit().putNullableString(KEY_PRINTER_ADDRESS, value).apply()
        }

    var printerName: String?
        get() = prefs.getString(KEY_PRINTER_NAME, null)
        set(value) {
            prefs.edit().putNullableString(KEY_PRINTER_NAME, value).apply()
        }

    var printerWidthChars: Int
        get() = normalizePrinterWidth(prefs.getInt(KEY_PRINTER_WIDTH_CHARS, DEFAULT_PRINTER_WIDTH_CHARS))
        set(value) {
            val normalized = normalizePrinterWidth(value)
            prefs.edit().putInt(KEY_PRINTER_WIDTH_CHARS, normalized).apply()
        }

    val printMode: String
        get() {
            val stored = prefs.getString(KEY_PRINT_MODE, null)
            return normalizePrintMode(stored)
        }

    fun setPrintMode(mode: String) {
        val normalized = normalizePrintMode(mode)
        prefs.edit().putString(KEY_PRINT_MODE, normalized).apply()
    }

    fun isOfficePcPrintMode(): Boolean = printMode == PRINT_MODE_OFFICE_PC

    val isLoggedIn: Boolean
        get() = !accessToken.isNullOrBlank()

    val isAdmin: Boolean
        get() = userRole?.trim().equals("ADMIN", ignoreCase = true)

    val isOfficeStaff: Boolean
        get() {
            val role = userRole?.trim()?.uppercase()
            return role == "SECRETARIA" || role == "SECRETARIO"
        }

    val isCollector: Boolean
        get() = userRole?.trim().equals("COLLECTOR", ignoreCase = true)

    fun can(permission: String): Boolean {
        val role = (currentUser?.role ?: userRole ?: "COLLECTOR").trim().uppercase()
        if (role == "ADMIN") return true
        val explicit = currentUser?.permissions?.get(permission)
        if (explicit != null) return explicit
        return IwmPermissions.defaultForRole(role)[permission] ?: false
    }

    fun canAny(vararg keys: String): Boolean = keys.any { can(it) }

    fun saveAuth(response: LoginResponse) {
        saveAuth(response.accessToken, response.refreshToken, response.user)
    }

    fun saveAuth(accessToken: String, refreshToken: String, user: AuthUser) {
        val serializedUser = encodeUser(user)
        prefs.edit()
            .putString(KEY_ACCESS_TOKEN, accessToken)
            .putString(KEY_REFRESH_TOKEN, refreshToken)
            .putString(KEY_USER_ID, user.id)
            .putNullableString(KEY_USER_NAME, user.name)
            .putNullableString(KEY_USER_USERNAME, user.username)
            .putNullableString(KEY_USER_ROLE, user.role)
            .putNullableString(KEY_USER_JSON, serializedUser)
            .apply()
        _userFlow.value = user
    }

    fun updateUser(user: AuthUser) {
        val serializedUser = encodeUser(user)
        prefs.edit()
            .putString(KEY_USER_ID, user.id)
            .putNullableString(KEY_USER_NAME, user.name)
            .putNullableString(KEY_USER_USERNAME, user.username)
            .putNullableString(KEY_USER_ROLE, user.role)
            .putNullableString(KEY_USER_JSON, serializedUser)
            .apply()
        _userFlow.value = user
    }

    fun updateTokens(access: String, refresh: String) {
        prefs.edit()
            .putString(KEY_ACCESS_TOKEN, access)
            .putString(KEY_REFRESH_TOKEN, refresh)
            .apply()
    }

    fun clearSession() {
        prefs.edit()
            .remove(KEY_ACCESS_TOKEN)
            .remove(KEY_REFRESH_TOKEN)
            .remove(KEY_USER_ID)
            .remove(KEY_USER_NAME)
            .remove(KEY_USER_USERNAME)
            .remove(KEY_USER_ROLE)
            .remove(KEY_USER_JSON)
            .apply()
        _userFlow.value = null
    }

    fun savePrinter(address: String, name: String?, widthChars: Int) {
        val normalizedWidth = normalizePrinterWidth(widthChars)


        prefs.edit()
            .putString(KEY_PRINTER_ADDRESS, address)
            .putNullableString(KEY_PRINTER_NAME, name)
            .putInt(KEY_PRINTER_WIDTH_CHARS, normalizedWidth)
            .apply()
    }

    private fun normalizeApiBaseUrl(value: String): String =
        value.trim().trimEnd('/')

    private fun normalizePrinterWidth(value: Int): Int =
        if (value == PRINTER_WIDTH_48) PRINTER_WIDTH_48 else DEFAULT_PRINTER_WIDTH_CHARS

    private fun normalizePrintMode(value: String?): String = when (value?.trim()?.uppercase()) {
        PRINT_MODE_OFFICE_PC -> PRINT_MODE_OFFICE_PC
        PRINT_MODE_BLUETOOTH -> PRINT_MODE_BLUETOOTH
        else -> if (printerAddress.isNullOrBlank()) PRINT_MODE_OFFICE_PC else PRINT_MODE_BLUETOOTH
    }

    private fun loadStoredUser(): AuthUser? {
        val rawJson = prefs.getString(KEY_USER_JSON, null)
        if (!rawJson.isNullOrBlank()) {
            runCatching { json.decodeFromString<AuthUser>(rawJson) }.getOrNull()?.let { return it }
        }
        val id = prefs.getString(KEY_USER_ID, null) ?: return null
        return AuthUser(
            id = id,
            name = prefs.getString(KEY_USER_NAME, "").orEmpty(),
            username = prefs.getString(KEY_USER_USERNAME, "").orEmpty(),
            role = prefs.getString(KEY_USER_ROLE, "USER").orEmpty(),
        )
    }

    private fun encodeUser(user: AuthUser): String = json.encodeToString(user)

    private fun SharedPreferences.Editor.putNullableString(key: String, value: String?): SharedPreferences.Editor =
        if (value == null) remove(key) else putString(key, value)

    companion object {
        private const val PREFS_NAME = "iwm_native_session"

        private const val KEY_ACCESS_TOKEN = "access_token"
        private const val KEY_REFRESH_TOKEN = "refresh_token"
        private const val KEY_USER_ID = "user_id"
        private const val KEY_USER_NAME = "user_name"
        private const val KEY_USER_USERNAME = "user_username"
        private const val KEY_USER_ROLE = "user_role"
        private const val KEY_USER_JSON = "user_json"

        private const val KEY_API_BASE_URL = "api_base_url"
        private const val KEY_PRINTER_ADDRESS = "printer_address"
        private const val KEY_PRINTER_NAME = "printer_name"
        private const val KEY_PRINTER_WIDTH_CHARS = "printer_width_chars"
        private const val KEY_PRINT_MODE = "print_mode"

        const val PRINT_MODE_OFFICE_PC = "OFFICE_PC"
        const val PRINT_MODE_BLUETOOTH = "BLUETOOTH"

        private const val DEFAULT_PRINTER_WIDTH_CHARS = 32
        private const val PRINTER_WIDTH_48 = 48
    }
}
