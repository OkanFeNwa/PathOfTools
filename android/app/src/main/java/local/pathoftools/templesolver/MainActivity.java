package local.pathoftools.templesolver;

import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Color;
import android.net.Uri;
import android.os.Bundle;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.util.Map;

/** Mostra il solver incluso nell'APK. Non ha permesso Internet: tutto resta sul telefono. */
public class MainActivity extends Activity {
    // Dominio riservato da Android a questo scopo: non esiste in rete
    private static final String HOST = "appassets.androidplatform.net";
    private static final int PICK_IMAGE = 1;
    private static final Map<String, String> TYPES = Map.of(
            "html", "text/html", "mjs", "text/javascript", "css", "text/css", "svg", "image/svg+xml",
            "webp", "image/webp", "png", "image/png", "jpg", "image/jpeg");

    private WebView web;
    private ValueCallback<Uri[]> picked;

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG);
        web = new WebView(this);
        web.setBackgroundColor(Color.rgb(16, 15, 16));
        web.getSettings().setJavaScriptEnabled(true);
        web.getSettings().setDomStorageEnabled(true);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return HOST.equals(request.getUrl().getHost()) ? asset(request.getUrl().getPath()) : null;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (HOST.equals(request.getUrl().getHost())) return false;
                open(new Intent(Intent.ACTION_VIEW, request.getUrl()));
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (picked != null) picked.onReceiveValue(null);
                picked = callback;
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT)
                        .addCategory(Intent.CATEGORY_OPENABLE).setType("image/*");
                try {
                    startActivityForResult(intent, PICK_IMAGE);
                    return true;
                } catch (ActivityNotFoundException e) {
                    picked = null;
                    return false;
                }
            }
        });
        setContentView(web);
        web.loadUrl("https://" + HOST + "/index.html");
    }

    private WebResourceResponse asset(String path) {
        String type = TYPES.getOrDefault(path.substring(path.lastIndexOf('.') + 1), "application/octet-stream");
        try {
            return new WebResourceResponse(type, type.startsWith("text/") ? "utf-8" : null,
                    getAssets().open("solver" + path));
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Map.of(),
                    new ByteArrayInputStream(new byte[0]));
        }
    }

    private void open(Intent intent) {
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException ignored) {
            // Nessun browser installato: il link non fa nulla
        }
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request != PICK_IMAGE || picked == null) return;
        picked.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data));
        picked = null;
    }

    /** Indietro chiude la finestra aperta nel solver; se non ce n'è, esce. */
    @Override
    public void onBackPressed() {
        web.evaluateJavascript("(d => d ? (d.close(), true) : false)(document.querySelector('dialog[open]'))",
                closed -> { if (!"true".equals(closed)) finish(); });
    }
}
