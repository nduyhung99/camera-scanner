package expo.modules.documentscanner

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.content.IntentSender
import android.net.Uri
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
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import java.io.File
import java.util.UUID
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException

class DocumentScannerModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("CameraDocumentScanner")

    AsyncFunction("prepareDocumentPhoto") { uri: String ->
      photoProcessor().prepare(uri)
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

    AsyncFunction("recognizeDocumentText").SuspendBody<String, String> { uri ->
      withContext(Dispatchers.IO) {
        val context = requireNotNull(appContext.reactContext)
        val local = scannedPageFiles(context).localJpeg(uri)
        val image = InputImage.fromFilePath(context, Uri.parse(local))
        val recognizer = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
        try {
          suspendCancellableCoroutine { continuation ->
            recognizer.process(image).addOnCompleteListener { task ->
              if (!continuation.isActive) return@addOnCompleteListener
              when {
                task.isSuccessful -> continuation.resume(task.result.text)
                task.isCanceled -> continuation.cancel()
                else -> continuation.resumeWithException(task.exception ?: IllegalStateException("OCR failed"))
              }
            }
          }
        } finally {
          recognizer.close()
        }
      }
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

    AsyncFunction("captureLiveDocument").SuspendBody<Map<String, Any>> {
      withContext(Dispatchers.Main.immediate) {
        val activity = activeActivity()
        val result = try {
          launchActivity(activity, StartActivityForResult(), Intent(activity, LiveDocumentCameraActivity::class.java))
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

  private fun photoProcessor() = DocumentPhotoProcessor(appContext.cacheDirectory)

  private fun scannedPageFiles(context: Context) = ScannedPageFiles(
    appContext.cacheDirectory, context.contentResolver, File(context.filesDir, "scanned-documents")
  )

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
