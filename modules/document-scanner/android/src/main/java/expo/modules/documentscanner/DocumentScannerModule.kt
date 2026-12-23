package expo.modules.documentscanner

import android.accounts.Account
import android.accounts.AccountManager
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.IntentSender
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.result.ActivityResult
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContract
import androidx.activity.result.contract.ActivityResultContracts.StartActivityForResult
import androidx.activity.result.contract.ActivityResultContracts.StartIntentSenderForResult
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import com.google.android.gms.auth.api.identity.AuthorizationRequest
import com.google.android.gms.auth.api.identity.ClearTokenRequest
import com.google.android.gms.auth.api.identity.Identity
import com.google.android.gms.common.AccountPicker
import com.google.android.gms.common.api.ApiException
import com.google.android.gms.common.api.CommonStatusCodes
import com.google.android.gms.common.api.Scope
import com.google.android.gms.common.api.Status
import com.google.android.gms.tasks.Task
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.io.File
import java.security.MessageDigest
import java.util.UUID
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

class DocumentScannerModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("CameraDocumentScanner")

    AsyncFunction("getLauncherIcon").SuspendBody<String?> {
      withContext(Dispatchers.Main.immediate) {
        LauncherIcons.current(requireNotNull(appContext.reactContext))
      }
    }

    AsyncFunction("setLauncherIcon").SuspendBody<Unit, String> { id ->
      withContext(Dispatchers.Main.immediate) {
        LauncherIcons.set(requireNotNull(appContext.reactContext), id)
      }
    }

    AsyncFunction("canPinLauncherShortcut").SuspendBody<Boolean> {
      LauncherShortcut.canPin(requireNotNull(appContext.reactContext))
    }

    AsyncFunction("pinLauncherShortcut").SuspendBody<String, String> { hex ->
      withContext(Dispatchers.Main.immediate) {
        LauncherShortcut.pinOrUpdate(requireNotNull(appContext.reactContext), hex)
      }
    }

    AsyncFunction("chooseDriveAccount").SuspendBody<String?, String?> { email ->
      withContext(Dispatchers.Main.immediate) { chooseDriveAccount(email) }
    }

    AsyncFunction("authorizeDrive").SuspendBody<String, String?> { email ->
      withContext(Dispatchers.Main.immediate) { authorizeDrive(email) }
    }

    AsyncFunction("clearDriveToken").SuspendBody<Unit, String> { token ->
      withContext(Dispatchers.Main.immediate) {
        Identity.getAuthorizationClient(activeActivity())
          .clearToken(ClearTokenRequest.builder().setToken(token).build()).awaitResult()
      }
    }

    AsyncFunction("driveFingerprint").SuspendBody<String, String> { value ->
      withContext(Dispatchers.Default) {
        MessageDigest.getInstance("SHA-256").digest(value.toByteArray(Charsets.UTF_8))
          .joinToString("") { "%02x".format(it) }
      }
    }

    AsyncFunction("prepareDocumentPhoto") { uri: String ->
      photoProcessor().prepare(uri)
    }

    AsyncFunction("normalizeDocumentPhoto") { uri: String, degrees: Int ->
      photoProcessor().normalize(uri, degrees)
    }

    AsyncFunction("cropDocumentPhoto") { uri: String, corners: List<Double> ->
      photoProcessor().crop(uri, corners)
    }

    AsyncFunction("enhanceDocumentPhoto") { uri: String, mode: String ->
      photoProcessor().enhance(uri, mode)
    }

    AsyncFunction("documentFilterPreviews") { uri: String ->
      photoProcessor().filterPreviews(uri)
    }

    AsyncFunction("createDocumentPdf") { images: List<String>, name: String ->
      pdfProcessor().create(images, name)
    }

    AsyncFunction("createSearchableDocumentPdf") { images: List<String>, name: String, layouts: List<String> ->
      pdfProcessor().create(images, name, layouts)
    }

    AsyncFunction("prepareDocumentJpeg").SuspendBody<String, String> { uri ->
      withContext(Dispatchers.IO) {
        val context = requireNotNull(appContext.reactContext)
        scannedPageFiles(context).localJpeg(uri)
      }
    }

    AsyncFunction("saveDocumentJpeg").SuspendBody<Unit, String, String> { uri, name ->
      withContext(Dispatchers.IO) {
        val context = requireNotNull(appContext.reactContext)
        DocumentGallery(context, scannedPageFiles(context)).save(uri, name)
      }
    }

    AsyncFunction("recognizeDocumentText") { uri: String, promise: Promise ->
      val context = requireNotNull(appContext.reactContext)
      DocumentTextRecognition(scannedPageFiles(context)).recognize(uri, promise)
    }

    AsyncFunction("recognizeDocumentTextOffline") { uri: String ->
      recognizeOffline(uri)
    }

    AsyncFunction("recognizeDocumentLayout") { uri: String, promise: Promise ->
      val context = requireNotNull(appContext.reactContext)
      DocumentTextRecognition(scannedPageFiles(context)).recognize(uri, promise, includeLayout = true)
    }

    AsyncFunction("recognizeDocumentLayoutOffline") { uri: String ->
      recognizeOffline(uri, includeLayout = true)
    }

    AsyncFunction("saveDocumentPdf").SuspendBody<Boolean, String, String> { uri, name ->
      val result = withContext(Dispatchers.Main.immediate) {
        val intent = Intent(Intent.ACTION_CREATE_DOCUMENT).apply {
          addCategory(Intent.CATEGORY_OPENABLE)
          type = "application/pdf"
          putExtra(Intent.EXTRA_TITLE, name)
        }
        launchActivity(activeActivity(), StartActivityForResult(), intent)
      }
      if (result.resultCode != Activity.RESULT_OK) return@SuspendBody false
      val destination = requireNotNull(result.data?.data) { "No PDF destination was returned" }
      withContext(Dispatchers.IO) { pdfProcessor().save(uri, destination) }
      true
    }

    AsyncFunction("getLiveCameraAutoCapture") {
      val context = requireNotNull(appContext.reactContext)
      liveCameraPreferences(context).getBoolean("autoCapture", false)
    }

    AsyncFunction("setLiveCameraAutoCapture") { enabled: Boolean ->
      val context = requireNotNull(appContext.reactContext)
      check(liveCameraPreferences(context).edit().putBoolean("autoCapture", enabled).commit()) {
        "Could not save the camera settings"
      }
    }

    AsyncFunction("captureLiveDocument").SuspendBody<Map<String, Any>, String> { language ->
      withContext(Dispatchers.Main.immediate) {
        val activity = activeActivity()
        val intent = Intent(activity, LiveDocumentCameraActivity::class.java).putExtra(
          LiveDocumentCameraActivity.EXTRA_AUTO_CAPTURE,
          liveCameraPreferences(activity).getBoolean("autoCapture", false)
        ).putExtra(LiveDocumentCameraActivity.EXTRA_LANGUAGE, language)
        val result = try {
          launchActivity(activity, StartActivityForResult(), intent)
        } catch (error: CancellationException) {
          throw error
        } catch (error: Exception) {
          throw scanError("ERR_LIVE_CAMERA", error)
        }

        if (result.resultCode == Activity.RESULT_CANCELED) {
          return@withContext mapOf("status" to "cancel")
        }
        val data = result.data
        val uri = data?.getStringExtra(LiveDocumentCameraActivity.EXTRA_PHOTO_URI)
        if (result.resultCode != Activity.RESULT_OK || uri == null) {
          throw scanError("ERR_LIVE_CAMERA")
        }
        val captured = mutableMapOf<String, Any>("status" to "captured", "uri" to uri)
        data.getDoubleArrayExtra(LiveDocumentCameraActivity.EXTRA_MANUAL_CORNERS)?.let {
          captured["manualCorners"] = it.toList()
        }
        captured
      }
    }

    AsyncFunction("scanDocument").SuspendBody<Map<String, Any>> {
      withContext(Dispatchers.Main.immediate) {
        val activity = activeActivity()
        val sender = requestScanner(activity)
        if (activity !== activeActivity()) throw inactiveActivity()

        val result = try {
          launchActivity(activity, StartIntentSenderForResult(), IntentSenderRequest.Builder(sender).build())
        } catch (error: CancellationException) {
          throw error
        } catch (error: CodedException) {
          throw error
        } catch (error: Exception) {
          throw scanError("ERR_SCAN_LAUNCH", error)
        }

        if (result.data?.hasExtra(StartIntentSenderForResult.EXTRA_SEND_INTENT_EXCEPTION) == true) {
          throw scanError("ERR_SCAN_LAUNCH")
        }
        if (result.resultCode == Activity.RESULT_CANCELED) {
          return@withContext mapOf("status" to "cancel")
        }
        if (result.resultCode != Activity.RESULT_OK) {
          throw scanError("ERR_SCAN_RESULT")
        }

        val images = try {
          GmsDocumentScanningResult.fromActivityResultIntent(result.data)
            ?.pages.orEmpty()
            .map { it.imageUri.toString() }
        } catch (error: Exception) {
          throw scanError("ERR_SCAN_RESULT", error)
        }
        mapOf("status" to "success", "scannedImages" to images)
      }
    }
  }

  private fun pdfProcessor() = DocumentPdf(
    appContext.cacheDirectory,
    requireNotNull(appContext.reactContext)
  )

  private fun photoProcessor() = DocumentPhotoProcessor(
    appContext.cacheDirectory, scannedPageFiles(requireNotNull(appContext.reactContext))
  )

  private fun recognizeOffline(uri: String, includeLayout: Boolean = false): String {
    val context = requireNotNull(appContext.reactContext)
    val bitmap = DocumentTextRecognition(scannedPageFiles(context)).decodeSource(uri)
    return try {
      OfflineTextRecognition(context.applicationContext).recognize(bitmap, includeLayout)
    } finally {
      bitmap.recycle()
    }
  }

  private fun scannedPageFiles(context: Context) = ScannedPageFiles(
    appContext.cacheDirectory, context.contentResolver, File(appContext.persistentFilesDirectory, "scanned-documents")
  )

  private fun liveCameraPreferences(context: Context) =
    context.getSharedPreferences("document-camera", Context.MODE_PRIVATE)

  private suspend fun chooseDriveAccount(email: String?): String? {
    val options = AccountPicker.AccountChooserOptions.Builder()
      .setAllowableAccountsTypes(listOf("com.google"))
      .setAlwaysShowAccountPicker(true)
    if (!email.isNullOrBlank()) options.setSelectedAccount(Account(email, "com.google"))

    val result = try {
      launchActivity(activeActivity(), StartActivityForResult(), AccountPicker.newChooseAccountIntent(options.build()))
    } catch (error: ActivityNotFoundException) {
      throw CodedException("ERR_DRIVE_AUTH_LAUNCH", "Unable to open the Google account picker.", error)
    }
    if (result.resultCode == Activity.RESULT_CANCELED) return null
    return result.data?.getStringExtra(AccountManager.KEY_ACCOUNT_NAME)?.takeIf { it.isNotBlank() }
      ?: throw CodedException("ERR_DRIVE_AUTH_NO_RESULT", "Google did not return the selected account.", null)
  }

  private suspend fun authorizeDrive(email: String?): String {
    val activity = activeActivity()
    val client = Identity.getAuthorizationClient(activity)
    val request = AuthorizationRequest.builder()
      .setRequestedScopes(listOf(Scope("https://www.googleapis.com/auth/drive.appdata")))
      .setOptOutIncludingGrantedScopes(true)
    if (!email.isNullOrBlank()) request.setAccount(Account(email, "com.google"))
    try {
      var result = client.authorize(request.build()).awaitResult()
      if (result.hasResolution()) {
        val resolution = checkNotNull(result.pendingIntent)
        val response = launchActivity(activity, StartIntentSenderForResult(),
          IntentSenderRequest.Builder(resolution.intentSender).build())
        // Play Services can return an error status in the intent even when the activity is canceled.
        val data = response.data ?: throw CodedException(
          "ERR_DRIVE_AUTH_NO_RESULT", "Google did not return an authorization result.", null
        )
        if (data.hasExtra(StartIntentSenderForResult.EXTRA_SEND_INTENT_EXCEPTION)) {
          throw CodedException("ERR_DRIVE_AUTH_LAUNCH", "Unable to launch Google authorization.", null)
        }
        result = client.getAuthorizationResultFromIntent(data)
      }
      return result.accessToken?.takeIf { it.isNotBlank() } ?: throw CodedException(
        "ERR_DRIVE_AUTH_NO_TOKEN", "Google did not grant an access token.", null
      )
    } catch (error: ApiException) {
      throw CodedException(
        "ERR_DRIVE_AUTH_${error.statusCode}", "Google authorization failed (${error.statusCode}).", error
      )
    }
  }

  private suspend fun <T> Task<T>.awaitResult(): T = suspendCancellableCoroutine { continuation ->
    addOnCompleteListener { task ->
      if (!continuation.isActive) return@addOnCompleteListener
      when {
        task.isCanceled -> continuation.resumeWithException(ApiException(Status(CommonStatusCodes.CANCELED)))
        task.isSuccessful -> continuation.resume(task.result)
        else -> continuation.resumeWithException(requireNotNull(task.exception))
      }
    }
  }

  private fun activeActivity(): ComponentActivity {
    val activity = appContext.currentActivity as? ComponentActivity
    return activity?.takeUnless { it.isFinishing || it.isDestroyed } ?: throw inactiveActivity()
  }

  private fun inactiveActivity() = CodedException(
    "ERR_SCAN_ACTIVITY",
    "The scanner requires a running Android activity.",
    null
  )

  private suspend fun requestScanner(activity: ComponentActivity): IntentSender {
    try {
      val options = GmsDocumentScannerOptions.Builder()
        .setResultFormats(GmsDocumentScannerOptions.RESULT_FORMAT_JPEG)
        .setScannerMode(GmsDocumentScannerOptions.SCANNER_MODE_FULL)
        .build()
      return suspendCancellableCoroutine { continuation ->
        GmsDocumentScanning.getClient(options).getStartScanIntent(activity)
          .addOnCompleteListener { task ->
            if (!continuation.isActive) return@addOnCompleteListener
            val sender = if (task.isSuccessful) task.result else null
            if (sender == null) {
              continuation.resumeWithException(scanError("ERR_SCAN_SDK", task.exception))
            } else {
              continuation.resume(sender)
            }
          }
      }
    } catch (error: CancellationException) {
      throw error
    } catch (error: CodedException) {
      throw error
    } catch (error: Exception) {
      throw scanError("ERR_SCAN_SDK", error)
    }
  }

  private suspend fun <Input> launchActivity(
    activity: ComponentActivity,
    contract: ActivityResultContract<Input, ActivityResult>,
    input: Input
  ): ActivityResult {
    var launcher: ActivityResultLauncher<Input>? = null
    var observer: DefaultLifecycleObserver? = null

    try {
      return suspendCancellableCoroutine { continuation ->
        observer = object : DefaultLifecycleObserver {
          override fun onDestroy(owner: LifecycleOwner) {
            if (continuation.isActive) continuation.resumeWithException(inactiveActivity())
          }
        }.also(activity.lifecycle::addObserver)

        // Each request has its own callback, including when the previous scan was cancelled.
        launcher = activity.activityResultRegistry.register(
          "camera-document-scanner-${UUID.randomUUID()}",
          contract
        ) { result ->
          if (continuation.isActive) continuation.resume(result)
        }
        launcher?.launch(input)
      }
    } finally {
      launcher?.unregister()
      observer?.let(activity.lifecycle::removeObserver)
    }
  }

  private fun scanError(code: String, cause: Throwable? = null): CodedException {
    Log.w("CameraDocumentScanner", code, cause)
    return CodedException(code, "Android document scan failed.", cause)
  }
}
