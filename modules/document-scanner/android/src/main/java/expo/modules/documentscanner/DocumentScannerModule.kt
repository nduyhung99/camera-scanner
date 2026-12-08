package expo.modules.documentscanner

import android.app.Activity
import android.content.IntentSender
import android.util.Log
import androidx.activity.ComponentActivity
import androidx.activity.result.ActivityResult
import androidx.activity.result.ActivityResultLauncher
import androidx.activity.result.IntentSenderRequest
import androidx.activity.result.contract.ActivityResultContracts.StartIntentSenderForResult
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import com.google.mlkit.vision.documentscanner.GmsDocumentScannerOptions
import com.google.mlkit.vision.documentscanner.GmsDocumentScanning
import com.google.mlkit.vision.documentscanner.GmsDocumentScanningResult
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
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

    AsyncFunction("scanDocument").SuspendBody<Map<String, Any>> {
      withContext(Dispatchers.Main.immediate) {
        val activity = activeActivity()
        val sender = requestScanner(activity)
        if (activity !== activeActivity()) throw inactiveActivity()

        val result = try {
          launchScanner(activity, sender)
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

  private fun photoProcessor() = DocumentPhotoProcessor(appContext.cacheDirectory)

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

  private suspend fun launchScanner(activity: ComponentActivity, sender: IntentSender): ActivityResult {
    var launcher: ActivityResultLauncher<IntentSenderRequest>? = null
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
          StartIntentSenderForResult()
        ) { result ->
          if (continuation.isActive) continuation.resume(result)
        }
        launcher?.launch(IntentSenderRequest.Builder(sender).build())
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
