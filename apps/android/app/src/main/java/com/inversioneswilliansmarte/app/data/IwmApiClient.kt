package com.inversioneswilliansmarte.app.data

import java.io.File
import java.net.URLConnection
import java.util.WeakHashMap
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.withContext
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.serialization.ExperimentalSerializationApi
import kotlinx.serialization.SerializationException
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.*
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.MultipartBody
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.asRequestBody
import okhttp3.RequestBody.Companion.toRequestBody

class ApiException(val statusCode: Int, message: String) : Exception(message)

@OptIn(ExperimentalSerializationApi::class)
class IwmApiClient(val session: SessionManager) {
    private val json = Json {
        ignoreUnknownKeys = true
        coerceInputValues = true
        isLenient = true
        explicitNulls = false
        encodeDefaults = true
    }
    private val http = OkHttpClient.Builder()
        .connectTimeout(20, TimeUnit.SECONDS)
        .readTimeout(90, TimeUnit.SECONDS)
        .callTimeout(120, TimeUnit.SECONDS)
        .followRedirects(false)
        .followSslRedirects(false)
        .build()
    // Multiple clients sharing a session must also share its refresh lock.
    private val authMutex = synchronized(sessionLocks) {
        sessionLocks.getOrPut(session) { Mutex() }
    }

    // ─── Fast ETag Live Sync State ───────────────────────────────────────────
    private val _syncRevision = MutableStateFlow(0)
    val syncRevision: StateFlow<Int> = _syncRevision.asStateFlow()

    @Volatile
    private var lastSyncEtag: String? = null

    @Volatile
    private var lastHeadSignature: String? = null

    fun notifyLocalMutation() {
        _syncRevision.value += 1
    }

    suspend fun pollSyncHead(): Boolean = withContext(Dispatchers.IO) {
        val token = session.accessToken
        if (token.isNullOrBlank()) return@withContext false
        val base = session.apiBaseUrl
        try {
            val url = (base.trimEnd('/') + "/sync/head").toHttpUrl()
            val req = Request.Builder()
                .url(url)
                .header("Accept", "application/json")
                .header("Cache-Control", "no-cache")
                .header("Authorization", "Bearer $token")
                .apply {
                    lastSyncEtag?.takeIf { it.isNotBlank() }?.let { header("If-None-Match", it) }
                }
                .get()
                .build()
            http.newCall(req).execute().use { response ->
                if (response.code == 304) return@withContext false
                if (!response.isSuccessful) return@withContext false
                val newEtag = response.header("ETag")?.trim()?.takeIf { it.isNotBlank() }
                val raw = response.body?.string().orEmpty()
                val parsed = if (raw.isNotBlank()) runCatching { json.parseToJsonElement(raw) }.getOrNull() as? JsonObject else null
                val dataObj = (parsed?.get("data") as? JsonObject) ?: parsed
                val latestMutation = (dataObj?.get("latestMutationAt") as? JsonPrimitive)?.contentOrNull.orEmpty()
                val countsSig = (dataObj?.get("counts") as? JsonObject)?.toString().orEmpty()
                val signature = "$latestMutation|$countsSig"
                val prevSig = lastHeadSignature
                val prevEtag = lastSyncEtag
                lastSyncEtag = newEtag ?: lastSyncEtag
                lastHeadSignature = signature
                val changed = (prevSig != null && signature != prevSig) ||
                    (prevEtag != null && newEtag != null && newEtag != prevEtag)
                if (changed) {
                    runCatching { syncProfile() }
                        .onFailure { if (it is CancellationException) throw it }
                    _syncRevision.value += 1
                    true
                } else {
                    false
                }
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            false
        }
    }

    private fun payload(vararg fields: Pair<String, Any?>): RequestBody = buildJsonObject {
        fields.forEach { (key, value) ->
            when (value) {
                null -> Unit
                is Boolean -> put(key, value)
                is Number -> put(key, value)
                is String -> put(key, value)
                else -> error("Unsupported request field: $key")
            }
        }
    }.toString().toRequestBody(JSON_MEDIA)

    private inline fun <reified T> body(value: T): RequestBody =
        json.encodeToString(value).toRequestBody(JSON_MEDIA)

    private fun pathId(value: String): String =
        "https://localhost/".toHttpUrl().newBuilder().addPathSegment(value).build().encodedPath.removePrefix("/")

    private fun makeRequest(
        base: String, path: String, method: String, body: RequestBody?,
        query: Map<String, String?>, token: String?,
    ): Request {
        val url = (base.trimEnd('/') + path).toHttpUrl().newBuilder()
        query.forEach { (key, value) -> if (value != null) url.addQueryParameter(key, value) }
        return Request.Builder().url(url.build()).header("Accept", "application/json")
            .apply {
                if (method.equals("GET", ignoreCase = true)) header("Cache-Control", "no-cache")
                if (!token.isNullOrBlank()) header("Authorization", "Bearer $token")
            }
            .method(method, body ?: if (method in listOf("POST", "PUT", "PATCH")) payload() else null)
            .build()
    }

    private fun errorText(element: JsonElement?): String? = when (element) {
        null, JsonNull -> null
        is JsonPrimitive -> element.contentOrNull?.takeIf { it.isNotBlank() }
        is JsonArray -> element.mapNotNull(::errorText).joinToString("; ").takeIf { it.isNotBlank() }
        is JsonObject -> errorText(element["message"]) ?: errorText(element["error"])
    }

    private fun readResponse(request: Request): JsonElement = http.newCall(request).execute().use { response ->
        val raw = response.body?.string().orEmpty()
        val parsed = try {
            if (raw.isBlank()) JsonNull else json.parseToJsonElement(raw)
        } catch (_: SerializationException) {
            if (!response.isSuccessful) throw ApiException(response.code, "HTTP ${response.code}: ${response.message}")
            throw ApiException(response.code, "El servidor devolvió una respuesta JSON inválida.")
        }
        val obj = parsed as? JsonObject
        val failed = (obj?.get("success") as? JsonPrimitive)?.booleanOrNull == false
        if (!response.isSuccessful || failed || (obj?.get("error")?.let { it != JsonNull } == true)) {
            throw ApiException(response.code, errorText(obj?.get("message"))
                ?: errorText(obj?.get("error")) ?: "HTTP ${response.code}: ${response.message}")
        }
        // A raw paginated object also has `data`; preserve its total and metadata.
        if (obj != null && "data" in obj && ("success" in obj || "total" !in obj)) obj.getValue("data") else parsed
    }

    private suspend fun request(
        path: String, method: String = "GET", body: RequestBody? = null,
        query: Map<String, String?> = emptyMap(), authenticated: Boolean = true,
    ): JsonElement = withContext(Dispatchers.IO) {
        val base = session.apiBaseUrl
        val token = if (authenticated) session.accessToken else null
        try {
            readResponse(makeRequest(base, path, method, body, query, token))
        } catch (failure: ApiException) {
            if (failure.statusCode != 401 || !authenticated) throw failure
            authMutex.withLock {
                if (session.apiBaseUrl != base) throw failure
                val currentToken = session.accessToken
                if (currentToken == token) {
                    val refresh = session.refreshToken
                    if (refresh.isNullOrBlank()) {
                        session.clearSession()
                        throw failure
                    }
                    try {
                        val result = readResponse(makeRequest(base, "/auth/refresh", "POST",
                            payload("refreshToken" to refresh), emptyMap(), null))
                        val tokens = json.decodeFromJsonElement<LoginResponse>(result)
                        if (tokens.accessToken.isBlank() || tokens.refreshToken.isBlank()) {
                            throw ApiException(401, "La sesión no se pudo renovar.")
                        }
                        session.updateTokens(tokens.accessToken, tokens.refreshToken)
                    } catch (cancelled: CancellationException) {
                        throw cancelled
                    } catch (refreshFailure: Exception) {
                        session.clearSession()
                        throw refreshFailure
                    }
                }
                if (session.accessToken.isNullOrBlank()) throw failure
            }
            // Exactly one retry, using the same method, encoded URL and replayable body.
            try {
                readResponse(makeRequest(base, path, method, body, query, session.accessToken))
            } catch (retryFailure: ApiException) {
                if (retryFailure.statusCode == 401) authMutex.withLock {
                    if (session.apiBaseUrl == base) session.clearSession()
                }
                throw retryFailure
            }
        }
    }

    private inline fun <reified T> decode(element: JsonElement): T = try {
        json.decodeFromJsonElement<T>(element)
    } catch (_: SerializationException) {
        throw ApiException(200, "La respuesta del servidor no tiene el formato esperado.")
    }

    private suspend inline fun <reified T> get(path: String, query: Map<String, String?> = emptyMap()): T =
        withContext(Dispatchers.IO) { decode(request(path, query = query)) }
    private suspend inline fun <reified T> post(path: String, body: RequestBody? = null): T =
        withContext(Dispatchers.IO) { decode(request(path, "POST", body)) }
    private suspend inline fun <reified T> patch(path: String, body: RequestBody? = null): T =
        withContext(Dispatchers.IO) { decode(request(path, "PATCH", body)) }
    private suspend inline fun <reified T> put(path: String, body: RequestBody? = null): T =
        withContext(Dispatchers.IO) { decode(request(path, "PUT", body)) }

    suspend fun login(username: String, password: String): LoginResponse = withContext(Dispatchers.IO) {
        authMutex.withLock {
            val result = decode<LoginResponse>(request("/auth/login", "POST",
                payload("username" to username, "password" to password), authenticated = false))
            if (result.accessToken.isBlank() || result.refreshToken.isBlank())
                throw ApiException(200, "El servidor devolvió una sesión incompleta.")
            session.saveAuth(result)
            result
        }
    }

    suspend fun logout(): Unit = withContext(Dispatchers.IO) {
        authMutex.withLock {
            try {
                session.refreshToken?.takeIf { it.isNotBlank() }?.let {
                    request("/auth/logout", "POST", payload("refreshToken" to it), authenticated = false)
                }
            } finally { session.clearSession() }
        }
    }

    suspend fun getProfile(): AuthUser = get("/auth/profile")
    suspend fun syncProfile(): AuthUser? = try {
        getProfile().also { session.updateUser(it) }
    } catch (cancelled: CancellationException) {
        throw cancelled
    } catch (_: Exception) {
        null
    }
    suspend fun getDashboardHome(date: String? = null): DashboardHomeBundle = get("/reports/home", mapOf("date" to date))
    suspend fun getClients(search: String? = null, filter: String = "ALL", take: Int = 80): PaginatedClients =
        get("/clients", mapOf("search" to search, "filter" to filter, "take" to take.toString()))
    suspend fun getClient(id: Int): ClientDetail = get("/clients/$id")
    suspend fun getClientIntelligence(id: Int): ClientIntelligenceReport = get("/clients/$id/intelligence")
    suspend fun createClient(firstName: String, lastName: String, identification: String, phone: String,
        address: String, workplace: String, notes: String): ClientListItem = post<ClientListItem>("/clients", payload(
            "firstName" to firstName, "lastName" to lastName, "identification" to identification,
            "phone" to phone, "address" to address, "workplace" to workplace, "notes" to notes))
        .also { notifyLocalMutation() }
    suspend fun addClientCard(clientId: Int, bank: String, last4: String, pin: String?): ClientCardSummary =
        post<ClientCardSummary>("/clients/$clientId/cards", payload("bank" to bank, "last4" to last4, "pin" to pin))
            .also { notifyLocalMutation() }
    suspend fun revealCardPin(clientId: Int, cardId: String, accessPin: String): RevealPinResponse =
        post("/clients/$clientId/cards/${pathId(cardId)}/reveal-pin", payload("accessPin" to accessPin))
    suspend fun getDocuments(clientId: Int): List<DocumentItem> = get("/documents", mapOf("clientId" to clientId.toString()))

    private fun upload(file: File): RequestBody {
        val mime = URLConnection.guessContentTypeFromName(file.name) ?: when (file.extension.lowercase()) {
            "webp" -> "image/webp"
            "heic" -> "image/heic"
            else -> "application/octet-stream"
        }
        return file.asRequestBody(mime.toMediaType())
    }
    suspend fun uploadClientDocument(clientId: Int, name: String, type: String, file: File): DocumentItem =
        withContext(Dispatchers.IO) {
            post("/documents", MultipartBody.Builder().setType(MultipartBody.FORM)
                .addFormDataPart("clientId", clientId.toString()).addFormDataPart("name", name)
                .addFormDataPart("category", type).addFormDataPart("file", file.name, upload(file)).build())
        }

    suspend fun getLoans(search: String? = null, status: String? = null, take: Int = 80): PaginatedLoans =
        get("/loans", mapOf("search" to search, "status" to status, "take" to take.toString()))
    suspend fun getLoan(id: String): LoanDetail = get("/loans/${pathId(id)}")
    suspend fun getLoanProducts(): List<LoanProductItem> = get("/loan-products")
    suspend fun createLoan(req: CreateLoanRequest): LoanDetail = withContext(Dispatchers.IO) {
        val created = post<LoanDetail>("/loans", body(req))
        // Creation returns a receipt stub; fetch the complete contract for callers.
        if (created.id.isBlank()) throw ApiException(200, "El préstamo creado no tiene identificador.")
        notifyLocalMutation()
        getLoan(created.id)
    }
    suspend fun createPayment(req: CreatePaymentRequest): PaymentResult = withContext(Dispatchers.IO) {
        post<PaymentResult>("/payments", body(req)).also { notifyLocalMutation() }
    }
    suspend fun voidPayment(paymentId: String, reason: String): Unit {
        request("/payments/${pathId(paymentId)}/void", "POST", payload("reason" to reason))
        notifyLocalMutation()
    }
    suspend fun ensurePayrollMonthRun(periodMonth: String, cutDay: Int = 25): PayrollRunSummary =
        post("/payroll/runs/ensure-month", payload("periodMonth" to periodMonth, "cutDay" to cutDay))
    suspend fun getPayrollRuns(): List<PayrollRunSummary> = get("/payroll/runs")
    suspend fun getPayrollRunDetail(runId: String): PayrollRunDetail = get("/payroll/runs/${pathId(runId)}")
    suspend fun createPayrollEntry(runId: String, req: CreatePayrollEntryRequest): PayrollEntryItem = withContext(Dispatchers.IO) {
        post<PayrollEntryItem>("/payroll/runs/${pathId(runId)}/entries", body(req)).also { notifyLocalMutation() }
    }
    suspend fun deliverPayrollChange(entryId: String): PayrollEntryItem =
        post<PayrollEntryItem>("/payroll/entries/${pathId(entryId)}/deliver-change").also { notifyLocalMutation() }
    suspend fun skipPayrollClient(runId: String, clientId: Int, date: String): PayrollEntryItem =
        post<PayrollEntryItem>("/payroll/runs/${pathId(runId)}/skip", payload("clientId" to clientId, "date" to date))
            .also { notifyLocalMutation() }
    suspend fun unskipPayrollClient(runId: String, clientId: Int): Unit {
        request("/payroll/runs/${pathId(runId)}/skip/$clientId", "DELETE")
        notifyLocalMutation()
    }
    suspend fun voidPayrollEntry(entryId: String, reason: String? = null): Unit {
        request("/payroll/entries/${pathId(entryId)}", "DELETE", payload("reason" to reason))
        notifyLocalMutation()
    }
    suspend fun createVoucherCaptureSession(runId: String): VoucherCaptureSessionItem = post("/payroll/voucher-capture-sessions", payload("runId" to runId))
    suspend fun scanVoucherImage(token: String, file: File): VoucherScanResult = withContext(Dispatchers.IO) {
        decode(request("/payroll/voucher-capture-sessions/${pathId(token)}/scan", "POST",
            MultipartBody.Builder().setType(MultipartBody.FORM).addFormDataPart("file", file.name, upload(file)).build(), authenticated = false))
    }
    suspend fun confirmVoucherDraft(token: String, req: ConfirmVoucherDraftRequest): Unit = withContext(Dispatchers.IO) {
        request("/payroll/voucher-capture-sessions/${pathId(token)}/confirm", "POST", body(req), authenticated = false)
        Unit
    }
    suspend fun closeVoucherCaptureSession(token: String): Unit { request("/payroll/voucher-capture-sessions/${pathId(token)}/close", "POST") }
    suspend fun getCashLedger(date: String): CashLedgerDay = get("/cash", mapOf("date" to date))
    suspend fun getCashWeek(date: String): CashWeekSummary = get("/cash/week", mapOf("date" to date))
    suspend fun createCashMovement(req: CreateCashMovementRequest): CashLedgerMovement = withContext(Dispatchers.IO) {
        post<CashLedgerMovement>("/cash/movements", body(req)).also { notifyLocalMutation() }
    }
    suspend fun updateCashMovement(id: String, sourceType: String, req: UpdateCashMovementRequest): Unit = withContext(Dispatchers.IO) {
        request("/cash/movements/${pathId(sourceType)}/${pathId(id)}", "PATCH", body(req))
        notifyLocalMutation()
        Unit
    }
    suspend fun deleteCashMovement(id: String, sourceType: String): Unit {
        request("/cash/movements/${pathId(sourceType)}/${pathId(id)}", "DELETE")
        notifyLocalMutation()
    }
    suspend fun getCollectionPriorities(): List<CollectionPriority> = get("/reports/collections/priorities")
    suspend fun getVisitRoute(date: String, collectorId: String? = null): VisitRouteResponse =
        get("/visit-routes", mapOf("date" to date, "collectorId" to collectorId?.takeIf { it.isNotBlank() }))
    suspend fun updateVisitRouteItem(
        id: String,
        status: String,
        outcomeNote: String? = null,
    ): VisitRouteItem = withContext(Dispatchers.IO) {
        patch<VisitRouteItem>(
            "/visit-routes/items/${pathId(id)}",
            payload(
                "status" to status,
                "outcomeNote" to outcomeNote?.trim()?.takeIf { it.isNotBlank() },
            ),
        ).also { notifyLocalMutation() }
    }
    suspend fun generateVisitRoute(collectorId: String, date: String): VisitRouteResponse =
        withContext(Dispatchers.IO) {
            post<VisitRouteResponse>(
                "/visit-routes/generate",
                payload("collectorId" to collectorId, "routeDate" to date),
            ).also { notifyLocalMutation() }
        }
    suspend fun getPortfolios(): List<PortfolioItem> = get("/portfolios")
    suspend fun getPortfolio(id: String): PortfolioItem = get("/portfolios/${pathId(id)}")
    suspend fun getInvestors(): List<InvestorItem> = get("/investors")
    suspend fun getInvestor(id: String): InvestorItem = get("/investors/${pathId(id)}")
    suspend fun registerInvestorPayment(investmentId: String, amount: Double, paymentDate: String,
        paymentMethod: String, affectsBalance: Boolean, notes: String?): Unit = withContext(Dispatchers.IO) {
        // The server requires its current ledger period, rather than the payment date's month.
        val investment = get<JsonObject>("/investments/${pathId(investmentId)}")
        val month = (investment["currentPeriodMonth"] as? JsonPrimitive)?.intOrNull
        val year = (investment["currentPeriodYear"] as? JsonPrimitive)?.intOrNull
        if (month == null || year == null) throw ApiException(200, "La inversión no tiene un período de pago válido.")
        request("/investor-payments", "POST", payload("investmentId" to investmentId, "amount" to amount,
            "paymentDate" to paymentDate, "periodMonth" to month, "periodYear" to year,
            "paymentMethod" to paymentMethod, "affectsBalance" to affectsBalance, "notes" to notes))
        notifyLocalMutation()
        Unit
    }
    suspend fun getRequests(): List<LoanRequestItem> = withContext(Dispatchers.IO) {
        val result = mutableListOf<LoanRequestItem>()
        do {
            val page = get<List<LoanRequestItem>>("/requests", mapOf("take" to "100", "skip" to result.size.toString()))
            result.addAll(page)
        } while (page.size == 100)
        result
    }
    suspend fun createRequest(req: CreateRequestPayload): LoanRequestItem = withContext(Dispatchers.IO) {
        post<LoanRequestItem>("/requests", body(req)).also { notifyLocalMutation() }
    }
    suspend fun uploadRequestPhoto(requestId: String, file: File): Unit = withContext(Dispatchers.IO) {
        request(
            "/requests/${pathId(requestId)}/photos",
            "POST",
            MultipartBody.Builder().setType(MultipartBody.FORM)
                .addFormDataPart("file", file.name, upload(file))
                .build(),
        )
        Unit
    }
    suspend fun approveRequest(id: String): Unit {
        request("/requests/${pathId(id)}/approve", "PATCH")
        notifyLocalMutation()
    }
    suspend fun rejectRequest(id: String): Unit {
        request("/requests/${pathId(id)}/reject", "PATCH")
        notifyLocalMutation()
    }
    suspend fun getSettings(): SystemSettings = get("/settings")
    suspend fun updateSettings(req: UpdateSettingsRequest): SystemSettings = withContext(Dispatchers.IO) {
        patch<SystemSettings>("/settings", body(req)).also { notifyLocalMutation() }
    }
    suspend fun updateCardPinVault(currentPin: String?, newPin: String): Unit = withContext(Dispatchers.IO) {
        request(
            "/settings/card-pin-vault",
            "PATCH",
            payload(
                "currentPin" to currentPin?.takeIf { it.isNotBlank() },
                "newPin" to newPin,
            ),
        )
        Unit
    }
    suspend fun updateGeminiApiKey(apiKey: String): Boolean = withContext(Dispatchers.IO) {
        val obj = request("/settings/gemini-key", "PATCH", payload("apiKey" to apiKey.trim())) as? JsonObject
        (obj?.get("hasGeminiApiKey") as? JsonPrimitive)?.booleanOrNull ?: true
    }
    suspend fun getUsers(): List<ManagedUserItem> = get("/users")
    suspend fun createUser(req: CreateUserPayload): ManagedUserItem = withContext(Dispatchers.IO) {
        post<ManagedUserItem>("/users", body(req)).also { notifyLocalMutation() }
    }
    suspend fun updateUser(id: String, req: UpdateUserPayload): ManagedUserItem = withContext(Dispatchers.IO) {
        patch<ManagedUserItem>("/users/${pathId(id)}", body(req)).also { notifyLocalMutation() }
    }
    suspend fun toggleUserActive(id: String): ManagedUserItem =
        post<ManagedUserItem>("/users/${pathId(id)}/toggle-active").also { notifyLocalMutation() }
    suspend fun getRoleTemplates(): RoleTemplatesResponse = get("/users/role-templates")
    suspend fun updateRoleTemplate(
        role: String,
        permissions: Map<String, Boolean>,
        applyMode: String = "future_and_unmodified",
    ): RoleTemplatesResponse = withContext(Dispatchers.IO) {
        val payloadJson = buildJsonObject {
            put("permissions", buildJsonObject {
                permissions.forEach { (key, value) -> put(key, value) }
            })
            put("applyMode", applyMode)
        }.toString().toRequestBody(JSON_MEDIA)
        put<RoleTemplatesResponse>("/users/role-templates/${pathId(role)}", payloadJson).also { notifyLocalMutation() }
    }
    suspend fun getMarketRates(): DrMarketRates = get("/settings/market-rates")
    suspend fun getProfitLoss(from: String, to: String): ProfitLossReport = get("/reports/profit-loss", mapOf("from" to from, "to" to to))
    suspend fun getReportsOverview(): ReportsOverview = get("/reports/overview")
    suspend fun getCashFlowProjection(days: Int = 30): CashFlowProjectionReport =
        get("/reports/cashflow-projection", mapOf("days" to days.toString()))

    // ─── Remote Print Bridge ─────────────────────────────────────────────────

    suspend fun enqueuePrintJob(
        title: String,
        kind: String = "RECEIPT_THERMAL",
        html: String,
    ): RemotePrintJobCreated = withContext(Dispatchers.IO) {
        post(
            "/print-jobs",
            body(
                CreatePrintJobRequest(
                    title = title,
                    kind = kind,
                    html = html,
                    sourceDevice = "ANDROID",
                ),
            ),
        )
    }

    suspend fun getPrintBridgeStatus(): RemotePrintBridgeStatus = get("/print-jobs/bridge-status")

    suspend fun getPrintJobStatus(id: String): RemotePrintJobStatus = get("/print-jobs/${pathId(id)}")

    suspend fun sendToOfficePrinterAndConfirm(
        title: String,
        kind: String = "RECEIPT_THERMAL",
        html: String,
    ): String {
        val created = enqueuePrintJob(title = title, kind = kind, html = html)
        if (!created.bridgeOnline) {
            return "En cola · abre la app en la PC de oficina"
        }
        val bridgeName = created.activeBridgeName?.takeIf { it.isNotBlank() } ?: "PC oficina"
        repeat(8) {
            delay(700L)
            val job = runCatching { getPrintJobStatus(created.id) }.getOrNull() ?: return@repeat
            when (job.status.uppercase()) {
                "PRINTED" -> {
                    val target = job.printerName?.takeIf { it.isNotBlank() } ?: bridgeName
                    return "Impreso en $target ✓"
                }
                "FAILED" -> {
                    throw IllegalStateException(
                        job.errorMessage?.takeIf { it.isNotBlank() } ?: "No se pudo imprimir en la PC.",
                    )
                }
            }
        }
        return "Enviado a $bridgeName…"
    }

    private companion object {
        val JSON_MEDIA = "application/json; charset=utf-8".toMediaType()
        val sessionLocks = WeakHashMap<SessionManager, Mutex>()
    }
}
