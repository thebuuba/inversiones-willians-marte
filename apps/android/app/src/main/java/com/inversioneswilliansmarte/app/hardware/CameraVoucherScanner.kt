package com.inversioneswilliansmarte.app.hardware

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Matrix
import android.media.ExifInterface
import android.net.Uri
import android.provider.Settings
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.ImageCapture
import androidx.camera.core.ImageCaptureException
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.view.PreviewView
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CameraAlt
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.FlashOff
import androidx.compose.material.icons.rounded.FlashOn
import androidx.compose.material.icons.rounded.Settings
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.inversioneswilliansmarte.app.ui.components.IconMedallion
import com.inversioneswilliansmarte.app.ui.components.PolymetCard
import com.inversioneswilliansmarte.app.ui.components.PolymetPrimaryButton
import com.inversioneswilliansmarte.app.ui.components.PolymetSecondaryButton
import com.inversioneswilliansmarte.app.ui.theme.IwmColors
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.io.FileOutputStream
import kotlin.math.max

private const val MAX_IMAGE_DIMENSION_PX = 1600
private const val JPEG_COMPRESSION_QUALITY = 82

@Composable
fun CameraVoucherScannerDialog(
    title: String = "Escanear voucher",
    subtitle: String = "Enfoca el comprobante dentro del marco",
    onPhotoCaptured: (File) -> Unit,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val coroutineScope = rememberCoroutineScope()

    var hasCameraPermission by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) ==
                PackageManager.PERMISSION_GRANTED
        )
    }
    var permissionRequested by remember { mutableStateOf(false) }

    val permissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission()
    ) { granted ->
        hasCameraPermission = granted
        permissionRequested = true
    }

    LaunchedEffect(Unit) {
        if (!hasCameraPermission && !permissionRequested) {
            permissionLauncher.launch(Manifest.permission.CAMERA)
        }
    }

    var camera by remember { mutableStateOf<Camera?>(null) }
    var imageCapture by remember { mutableStateOf<ImageCapture?>(null) }
    var torchEnabled by remember { mutableStateOf(false) }
    var isCapturing by remember { mutableStateOf(false) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var cameraProviderRef by remember { mutableStateOf<ProcessCameraProvider?>(null) }

    DisposableEffect(Unit) {
        onDispose {
            runCatching { camera?.cameraControl?.enableTorch(false) }
            runCatching { cameraProviderRef?.unbindAll() }
        }
    }

    Dialog(
        onDismissRequest = { if (!isCapturing) onDismiss() },
        properties = DialogProperties(
            usePlatformDefaultWidth = false,
            decorFitsSystemWindows = false,
        ),
    ) {
        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black),
        ) {
            if (!hasCameraPermission) {
                CameraPermissionFallback(
                    title = title,
                    showSettingsButton = permissionRequested,
                    onRequestPermission = { permissionLauncher.launch(Manifest.permission.CAMERA) },
                    onOpenSettings = { openAppSettings(context) },
                    onDismiss = onDismiss,
                )
            } else {
                val previewView = remember {
                    PreviewView(context).apply {
                        scaleType = PreviewView.ScaleType.FILL_CENTER
                    }
                }

                LaunchedEffect(lifecycleOwner, hasCameraPermission) {
                    val cameraProviderFuture = ProcessCameraProvider.getInstance(context)
                    cameraProviderFuture.addListener(
                        {
                            try {
                                val provider = cameraProviderFuture.get()
                                cameraProviderRef = provider

                                val preview = Preview.Builder().build().also {
                                    it.surfaceProvider = previewView.surfaceProvider
                                }
                                val capture = ImageCapture.Builder()
                                    .setCaptureMode(ImageCapture.CAPTURE_MODE_MINIMIZE_LATENCY)
                                    .build()

                                provider.unbindAll()
                                val boundCamera = provider.bindToLifecycle(
                                    lifecycleOwner,
                                    CameraSelector.DEFAULT_BACK_CAMERA,
                                    preview,
                                    capture,
                                )
                                camera = boundCamera
                                imageCapture = capture
                                errorMessage = null
                            } catch (e: Exception) {
                                errorMessage = "No se pudo iniciar la cámara: ${e.message ?: "error desconocido"}"
                            }
                        },
                        ContextCompat.getMainExecutor(context),
                    )
                }

                AndroidView(
                    factory = { previewView },
                    modifier = Modifier.fillMaxSize(),
                )

                ViewfinderOverlay(modifier = Modifier.fillMaxSize())

                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .statusBarsPadding()
                        .navigationBarsPadding(),
                    verticalArrangement = Arrangement.SpaceBetween,
                ) {
                    // Top bar
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        IconButton(
                            onClick = { if (!isCapturing) onDismiss() },
                            modifier = Modifier
                                .size(44.dp)
                                .clip(CircleShape)
                                .background(Color.Black.copy(alpha = 0.45f)),
                        ) {
                            Icon(
                                imageVector = Icons.Rounded.Close,
                                contentDescription = "Cerrar cámara",
                                tint = Color.White,
                                modifier = Modifier.size(22.dp),
                            )
                        }

                        Spacer(Modifier.width(12.dp))

                        Column(modifier = Modifier.weight(1f)) {
                            Text(
                                text = title,
                                color = Color.White,
                                fontSize = 17.sp,
                                fontWeight = FontWeight.Bold,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = subtitle,
                                color = Color.White.copy(alpha = 0.8f),
                                fontSize = 12.sp,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }

                        Spacer(Modifier.width(12.dp))

                        val hasFlash = camera?.cameraInfo?.hasFlashUnit() == true
                        IconButton(
                            onClick = {
                                val nextTorch = !torchEnabled
                                val control = camera?.cameraControl ?: return@IconButton
                                control.enableTorch(nextTorch)
                                torchEnabled = nextTorch
                            },
                            enabled = hasFlash && !isCapturing,
                            modifier = Modifier
                                .size(44.dp)
                                .clip(CircleShape)
                                .background(
                                    if (torchEnabled) IwmColors.ActionPrimary
                                    else Color.Black.copy(alpha = 0.45f)
                                ),
                        ) {
                            Icon(
                                imageVector = if (torchEnabled) Icons.Rounded.FlashOn else Icons.Rounded.FlashOff,
                                contentDescription = if (torchEnabled) "Apagar linterna" else "Encender linterna",
                                tint = if (hasFlash) Color.White else Color.White.copy(alpha = 0.4f),
                                modifier = Modifier.size(21.dp),
                            )
                        }
                    }

                    // Bottom controls
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 24.dp, vertical = 22.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        if (!errorMessage.isNullOrBlank()) {
                            Surface(
                                shape = RoundedCornerShape(14.dp),
                                color = IwmColors.DangerSolid.copy(alpha = 0.92f),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(bottom = 14.dp),
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Icon(
                                        imageVector = Icons.Rounded.ErrorOutline,
                                        contentDescription = null,
                                        tint = Color.White,
                                        modifier = Modifier.size(18.dp),
                                    )
                                    Text(
                                        text = errorMessage.orEmpty(),
                                        color = Color.White,
                                        fontSize = 12.5.sp,
                                        fontWeight = FontWeight.Medium,
                                        modifier = Modifier.weight(1f),
                                    )
                                }
                            }
                        }

                        Text(
                            text = if (isCapturing) "Procesando comprobante..." else "Asegura buena luz y texto legible",
                            color = Color.White.copy(alpha = 0.88f),
                            fontSize = 12.5.sp,
                            fontWeight = FontWeight.Medium,
                            textAlign = TextAlign.Center,
                        )

                        Spacer(Modifier.height(18.dp))

                        // Shutter button
                        Box(
                            modifier = Modifier
                                .size(78.dp)
                                .clip(CircleShape)
                                .border(3.dp, Color.White, CircleShape)
                                .padding(5.dp)
                                .clip(CircleShape)
                                .background(
                                    if (isCapturing) IwmColors.ActionPrimaryPressed
                                    else IwmColors.ActionPrimary
                                )
                                .clickable(
                                    enabled = !isCapturing && imageCapture != null,
                                    interactionSource = remember { MutableInteractionSource() },
                                    indication = null,
                                ) {
                                    val capture = imageCapture ?: return@clickable
                                    isCapturing = true
                                    errorMessage = null

                                    val rawFile = File(
                                        context.cacheDir,
                                        "voucher_raw_${System.currentTimeMillis()}.jpg"
                                    )
                                    val outputOptions = ImageCapture.OutputFileOptions.Builder(rawFile).build()

                                    capture.takePicture(
                                        outputOptions,
                                        ContextCompat.getMainExecutor(context),
                                        object : ImageCapture.OnImageSavedCallback {
                                            override fun onImageSaved(outputFileResults: ImageCapture.OutputFileResults) {
                                                coroutineScope.launch {
                                                    val processed = compressVoucherImage(context, rawFile)
                                                    isCapturing = false
                                                    processed.onSuccess { finalFile ->
                                                        runCatching { camera?.cameraControl?.enableTorch(false) }
                                                        torchEnabled = false
                                                        onPhotoCaptured(finalFile)
                                                    }.onFailure { err ->
                                                        errorMessage = "No se pudo procesar la foto: ${err.message ?: "error"}"
                                                    }
                                                }
                                            }

                                            override fun onError(exception: ImageCaptureException) {
                                                runCatching { rawFile.delete() }
                                                isCapturing = false
                                                errorMessage = "No se pudo tomar la foto. Intenta de nuevo."
                                            }
                                        },
                                    )
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            if (isCapturing) {
                                CircularProgressIndicator(
                                    color = Color.White,
                                    strokeWidth = 3.dp,
                                    modifier = Modifier.size(28.dp),
                                )
                            } else {
                                Icon(
                                    imageVector = Icons.Rounded.CameraAlt,
                                    contentDescription = "Tomar foto",
                                    tint = Color.White,
                                    modifier = Modifier.size(28.dp),
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ViewfinderOverlay(modifier: Modifier = Modifier) {
    val emerald = IwmColors.ActionPrimary
    Canvas(modifier = modifier) {
        val frameWidth = size.width * 0.84f
        val frameHeight = (frameWidth * 1.18f).coerceAtMost(size.height * 0.56f)
        val left = (size.width - frameWidth) / 2f
        val top = (size.height - frameHeight) / 2f - size.height * 0.03f
        val cornerPx = 24.dp.toPx()

        val scrimPath = Path().apply {
            fillType = PathFillType.EvenOdd
            addRect(Rect(Offset.Zero, size))
            addRoundRect(
                RoundRect(
                    rect = Rect(Offset(left, top), Size(frameWidth, frameHeight)),
                    cornerRadius = CornerRadius(cornerPx, cornerPx),
                )
            )
        }
        drawPath(path = scrimPath, color = Color.Black.copy(alpha = 0.50f))

        drawRoundRect(
            color = Color.White.copy(alpha = 0.35f),
            topLeft = Offset(left, top),
            size = Size(frameWidth, frameHeight),
            cornerRadius = CornerRadius(cornerPx, cornerPx),
            style = Stroke(width = 1.5.dp.toPx()),
        )

        // Crisp emerald corner brackets
        val strokeWidth = 4.dp.toPx()
        val arm = 30.dp.toPx()
        val right = left + frameWidth
        val bottom = top + frameHeight

        // Top-left
        drawLine(emerald, Offset(left, top + arm), Offset(left, top + cornerPx), strokeWidth, StrokeCap.Round)
        drawLine(emerald, Offset(left + cornerPx, top), Offset(left + arm, top), strokeWidth, StrokeCap.Round)
        drawArc(
            color = emerald,
            startAngle = 180f,
            sweepAngle = 90f,
            useCenter = false,
            topLeft = Offset(left, top),
            size = Size(cornerPx * 2, cornerPx * 2),
            style = Stroke(width = strokeWidth, cap = StrokeCap.Round),
        )

        // Top-right
        drawLine(emerald, Offset(right - arm, top), Offset(right - cornerPx, top), strokeWidth, StrokeCap.Round)
        drawLine(emerald, Offset(right, top + cornerPx), Offset(right, top + arm), strokeWidth, StrokeCap.Round)
        drawArc(
            color = emerald,
            startAngle = 270f,
            sweepAngle = 90f,
            useCenter = false,
            topLeft = Offset(right - cornerPx * 2, top),
            size = Size(cornerPx * 2, cornerPx * 2),
            style = Stroke(width = strokeWidth, cap = StrokeCap.Round),
        )

        // Bottom-left
        drawLine(emerald, Offset(left, bottom - arm), Offset(left, bottom - cornerPx), strokeWidth, StrokeCap.Round)
        drawLine(emerald, Offset(left + cornerPx, bottom), Offset(left + arm, bottom), strokeWidth, StrokeCap.Round)
        drawArc(
            color = emerald,
            startAngle = 90f,
            sweepAngle = 90f,
            useCenter = false,
            topLeft = Offset(left, bottom - cornerPx * 2),
            size = Size(cornerPx * 2, cornerPx * 2),
            style = Stroke(width = strokeWidth, cap = StrokeCap.Round),
        )

        // Bottom-right
        drawLine(emerald, Offset(right - arm, bottom), Offset(right - cornerPx, bottom), strokeWidth, StrokeCap.Round)
        drawLine(emerald, Offset(right, bottom - arm), Offset(right, bottom - cornerPx), strokeWidth, StrokeCap.Round)
        drawArc(
            color = emerald,
            startAngle = 0f,
            sweepAngle = 90f,
            useCenter = false,
            topLeft = Offset(right - cornerPx * 2, bottom - cornerPx * 2),
            size = Size(cornerPx * 2, cornerPx * 2),
            style = Stroke(width = strokeWidth, cap = StrokeCap.Round),
        )
    }
}

@Composable
private fun CameraPermissionFallback(
    title: String,
    showSettingsButton: Boolean,
    onRequestPermission: () -> Unit,
    onOpenSettings: () -> Unit,
    onDismiss: () -> Unit,
) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(IwmColors.Canvas)
            .statusBarsPadding()
            .navigationBarsPadding()
            .padding(24.dp),
        contentAlignment = Alignment.Center,
    ) {
        PolymetCard(padding = 24.dp) {
            Column(
                modifier = Modifier.fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                IconMedallion(
                    icon = Icons.Rounded.CameraAlt,
                    backgroundColor = IwmColors.PrimarySoft,
                    iconTint = IwmColors.BrandInk,
                    size = 56.dp,
                    iconSize = 26.dp,
                )
                Spacer(Modifier.height(16.dp))
                Text(
                    text = title,
                    fontSize = 18.sp,
                    fontWeight = FontWeight.ExtraBold,
                    color = IwmColors.TextPrimary,
                    textAlign = TextAlign.Center,
                )
                Spacer(Modifier.height(8.dp))
                Text(
                    text = "Necesitamos permiso de cámara para fotografiar comprobantes, vouchers y documentos.",
                    fontSize = 13.sp,
                    color = IwmColors.TextSecondary,
                    textAlign = TextAlign.Center,
                )
                Spacer(Modifier.height(20.dp))
                PolymetPrimaryButton(
                    text = "Permitir cámara",
                    icon = Icons.Rounded.CameraAlt,
                    onClick = onRequestPermission,
                    modifier = Modifier.fillMaxWidth(),
                )
                if (showSettingsButton) {
                    Spacer(Modifier.height(10.dp))
                    PolymetSecondaryButton(
                        text = "Abrir ajustes",
                        icon = Icons.Rounded.Settings,
                        onClick = onOpenSettings,
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
                Spacer(Modifier.height(10.dp))
                PolymetSecondaryButton(
                    text = "Cancelar",
                    onClick = onDismiss,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

private suspend fun compressVoucherImage(context: Context, rawFile: File): Result<File> =
    withContext(Dispatchers.IO) {
        var decoded: Bitmap? = null
        var transformed: Bitmap? = null
        try {
            if (!rawFile.exists() || rawFile.length() == 0L) {
                return@withContext Result.failure(IllegalStateException("Archivo de foto vacío."))
            }

            val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
            BitmapFactory.decodeFile(rawFile.absolutePath, bounds)
            val srcW = bounds.outWidth
            val srcH = bounds.outHeight
            if (srcW <= 0 || srcH <= 0) {
                return@withContext Result.failure(IllegalStateException("No se pudo leer la imagen capturada."))
            }

            val sampleSize = calculateInSampleSize(srcW, srcH, MAX_IMAGE_DIMENSION_PX)
            val decodeOptions = BitmapFactory.Options().apply { inSampleSize = sampleSize }
            decoded = BitmapFactory.decodeFile(rawFile.absolutePath, decodeOptions)
                ?: return@withContext Result.failure(IllegalStateException("No se pudo decodificar la imagen."))

            val rotationDegrees = readExifRotation(rawFile)
            val flipHorizontal = isExifFlippedHorizontally(rawFile)
            val maxDim = max(decoded.width, decoded.height)
            val scale = if (maxDim > MAX_IMAGE_DIMENSION_PX) {
                MAX_IMAGE_DIMENSION_PX.toFloat() / maxDim.toFloat()
            } else {
                1f
            }

            val matrix = Matrix().apply {
                if (flipHorizontal) postScale(-1f, 1f)
                if (rotationDegrees != 0f) postRotate(rotationDegrees)
                if (scale < 1f) postScale(scale, scale)
            }

            transformed = if (!matrix.isIdentity) {
                Bitmap.createBitmap(decoded, 0, 0, decoded.width, decoded.height, matrix, true)
            } else {
                decoded
            }

            val finalFile = File(context.cacheDir, "voucher_${System.currentTimeMillis()}.jpg")
            FileOutputStream(finalFile).use { out ->
                transformed.compress(Bitmap.CompressFormat.JPEG, JPEG_COMPRESSION_QUALITY, out)
                out.flush()
            }

            Result.success(finalFile)
        } catch (e: Exception) {
            Result.failure(e)
        } finally {
            if (transformed != null && transformed !== decoded) {
                transformed.recycle()
            }
            decoded?.recycle()
            runCatching { rawFile.delete() }
        }
    }

private fun calculateInSampleSize(width: Int, height: Int, maxDimension: Int): Int {
    var sample = 1
    while (max(width / sample, height / sample) > maxDimension * 2) {
        sample *= 2
    }
    return sample
}

private fun readExifRotation(file: File): Float {
    return runCatching {
        val exif = ExifInterface(file.absolutePath)
        when (exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
            ExifInterface.ORIENTATION_ROTATE_90, ExifInterface.ORIENTATION_TRANSVERSE -> 90f
            ExifInterface.ORIENTATION_ROTATE_180, ExifInterface.ORIENTATION_FLIP_VERTICAL -> 180f
            ExifInterface.ORIENTATION_ROTATE_270, ExifInterface.ORIENTATION_TRANSPOSE -> 270f
            else -> 0f
        }
    }.getOrDefault(0f)
}

private fun isExifFlippedHorizontally(file: File): Boolean {
    return runCatching {
        val exif = ExifInterface(file.absolutePath)
        when (exif.getAttributeInt(ExifInterface.TAG_ORIENTATION, ExifInterface.ORIENTATION_NORMAL)) {
            ExifInterface.ORIENTATION_FLIP_HORIZONTAL,
            ExifInterface.ORIENTATION_FLIP_VERTICAL,
            ExifInterface.ORIENTATION_TRANSPOSE,
            ExifInterface.ORIENTATION_TRANSVERSE,
            -> true
            else -> false
        }
    }.getOrDefault(false)
}

private fun openAppSettings(context: Context) {
    val intent = Intent(
        Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
        Uri.fromParts("package", context.packageName, null),
    ).apply {
        addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    runCatching { context.startActivity(intent) }
}
