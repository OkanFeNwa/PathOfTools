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
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.Scanner;
import java.util.Set;
import java.util.UUID;

/** Mostra gli strumenti inclusi nell'APK. Le pagine non vanno in rete: Internet serve solo a Updater. */
public class MainActivity extends Activity {
    // Dominio riservato da Android a questo scopo: non esiste in rete
    private static final String HOST = "appassets.androidplatform.net";
    private static final int PICK_IMAGE = 1;
    private static final Map<String, String> TYPES = Map.of(
            "html", "text/html", "json", "application/json", "js", "text/javascript", "mjs", "text/javascript", "css", "text/css", "svg", "image/svg+xml",
            "webp", "image/webp", "png", "image/png", "jpg", "image/jpeg");

    // Come su Windows (solver.rs): le pagine non possono inviare nulla in rete
    private static final String POLICY =
            "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; form-action 'none'; base-uri 'none'";
    private static final Map<String, String> HEADERS = Map.of("Content-Security-Policy", POLICY);
    // Gli unici collegamenti esterni, come LINKS in main.rs: questi e le pagine di PoE2DB
    private static final Set<String> LINKS = Set.of(
            "https://github.com/HonorCodes/a-temple-solver",
            "https://buymeacoffee.com/honorcodes",
            "https://pathofexile2.com/en/community/post/26966",
            "https://github.com/OkanFeNwa/PathOfTools",
            "https://github.com/repoe-fork/repoe-fork",
            "https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2",
            "https://github.com/JASYTIONLINE/poe2-data-1.0.0.5.3",
            "https://www.pathofexile.com/trade2",
            "https://tauri.app/");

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
        web.getSettings().setBlockNetworkLoads(true);
        web.getSettings().setAllowContentAccess(false);
        web.getSettings().setAllowFileAccess(false);
        web.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return HOST.equals(request.getUrl().getHost()) ? asset(request.getUrl().getPath()) : null;
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (HOST.equals(request.getUrl().getHost())) return false;
                String url = request.getUrl().toString();
                if (url.equals("pathoftools:aggiorna")) Updater.check(MainActivity.this, true);
                if (url.startsWith("https://poe2db.tw/") || LINKS.contains(url.split("#")[0]))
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
        if (saved == null) Updater.check(this, false);
    }

    private WebResourceResponse asset(String path) {
        if (path.equals("/versione.txt"))
            return new WebResourceResponse("text/plain", "utf-8", 200, "OK", HEADERS,
                    new ByteArrayInputStream(BuildConfig.VERSION_NAME.getBytes()));
        String type = TYPES.getOrDefault(path.substring(path.lastIndexOf('.') + 1), "application/octet-stream");
        try {
            if (path.equals("/temple/index.html")) return solverPage();
            return new WebResourceResponse(type, type.startsWith("text/") ? "utf-8" : null, 200, "OK", HEADERS,
                    getAssets().open(path.substring(1)));
        } catch (IOException e) {
            return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", Map.of(),
                    new ByteArrayInputStream(new byte[0]));
        }
    }

    /** La pagina del solver contiene script suoi: un codice nuovo a ogni apertura permette solo quelli. */
    private WebResourceResponse solverPage() throws IOException {
        String code = UUID.randomUUID().toString();
        try (Scanner page = new Scanner(getAssets().open("temple/index.html"), "utf-8").useDelimiter("\\A")) {
            return new WebResourceResponse("text/html", "utf-8", 200, "OK",
                    Map.of("Content-Security-Policy", POLICY + "; script-src 'self' 'nonce-" + code + "'"),
                    new ByteArrayInputStream(page.next().replace("<script", "<script nonce=\"" + code + "\"").getBytes(StandardCharsets.UTF_8)));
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
        web.evaluateJavascript("goBack()", closed -> { if (!"true".equals(closed)) finish(); });
    }
}
