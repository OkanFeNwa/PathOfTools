package local.pathoftools.templesolver;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.os.Build;
import android.widget.Toast;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Cerca una versione nuova tra le release pubbliche e la installa. Android accetta solo APK con la stessa firma. */
final class Updater {
    private static final String RELEASES = "https://github.com/OkanFeNwa/PathOfTools/releases";
    private static final Pattern VERSION = Pattern.compile("v?(\\d{1,5})\\.(\\d{1,5})\\.(\\d{1,5})");

    private Updater() {}

    /** All'avvio senza rete non dice nulla: l'app funziona lo stesso. Se lo chiede l'utente, l'esito si vede sempre. */
    static void check(Activity activity, boolean asked) {
        new Thread(() -> {
            try (InputStream in = get(RELEASES + "/latest/download/versione.json")) {
                ByteArrayOutputStream text = new ByteArrayOutputStream();
                copy(in, text);
                JSONObject release = new JSONObject(text.toString("UTF-8"));
                String tag = release.getString("tag");
                if (number(tag) <= number(BuildConfig.VERSION_NAME)) {
                    if (asked) say(activity, "Tutto aggiornato.");
                    return;
                }
                String notes = release.optString("notes");
                activity.runOnUiThread(() -> propose(activity, tag, notes));
            } catch (IOException | JSONException ignored) {
                if (asked) say(activity, "Controllo non riuscito: verifica la connessione e riprova.");
            }
        }).start();
    }

    private static void say(Activity activity, String text) {
        activity.runOnUiThread(() -> Toast.makeText(activity.getApplicationContext(), text, Toast.LENGTH_LONG).show());
    }

    /** -1 se non è nella forma v1.2.3: così un tag strano non viene mai installato. */
    private static long number(String version) {
        Matcher m = VERSION.matcher(version);
        if (!m.matches()) return -1;
        return (Long.parseLong(m.group(1)) * 100_000 + Long.parseLong(m.group(2))) * 100_000 + Long.parseLong(m.group(3));
    }

    private static void propose(Activity activity, String tag, String notes) {
        if (activity.isFinishing() || activity.isDestroyed()) return;
        new AlertDialog.Builder(activity)
                .setTitle("Aggiornamento disponibile")
                .setMessage("Versione " + tag.replace("v", "") + "\n" + notes)
                .setNegativeButton("Non ora", null)
                .setPositiveButton("Installa", (dialog, which) -> install(activity, tag))
                .show();
    }

    private static void install(Activity activity, String tag) {
        AlertDialog progress = new AlertDialog.Builder(activity)
                .setMessage("Scarico la nuova versione… L’app si chiude per installarla: poi riaprila.")
                .setCancelable(false)
                .show();
        Context app = activity.getApplicationContext();
        new Thread(() -> {
            String error = null;
            try {
                download(app, tag);
            } catch (IOException | RuntimeException e) {
                error = "Aggiornamento non riuscito: controlla la connessione e riavvia l’app.";
            }
            String message = error;
            activity.runOnUiThread(() -> {
                if (!activity.isDestroyed()) progress.dismiss();
                if (message != null) Toast.makeText(app, message, Toast.LENGTH_LONG).show();
            });
        }).start();
    }

    private static void download(Context app, String tag) throws IOException {
        PackageInstaller installer = app.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params =
                new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(app.getPackageName());
        // Dopo il primo consenso Android 12 e successivi possono saltare la loro conferma: quella dell'app resta
        if (Build.VERSION.SDK_INT >= 31)
            params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int id = installer.createSession(params);
        try (PackageInstaller.Session session = installer.openSession(id)) {
            try (InputStream in = get(RELEASES + "/download/" + tag + "/PathOfTools.apk");
                 OutputStream out = session.openWrite("app", 0, -1)) {
                copy(in, out);
                session.fsync(out);
            }
            // Android deve poter aggiungere l'esito all'intent
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            session.commit(PendingIntent.getBroadcast(app, id, new Intent(app, Result.class), flags).getIntentSender());
        } catch (IOException | RuntimeException e) {
            installer.abandonSession(id);
            throw e;
        }
    }

    private static InputStream get(String url) throws IOException {
        HttpURLConnection connection = (HttpURLConnection) new URL(url).openConnection();
        connection.setConnectTimeout(20_000);
        connection.setReadTimeout(30_000);
        if (connection.getResponseCode() != 200) throw new IOException("HTTP " + connection.getResponseCode());
        return connection.getInputStream();
    }

    private static void copy(InputStream in, OutputStream out) throws IOException {
        byte[] buffer = new byte[65536];
        for (int n; (n = in.read(buffer)) > 0; ) out.write(buffer, 0, n);
    }

    /** L'esito dell'installazione. Non è esportato: nessun'altra app può fargli aprire qualcosa. */
    public static final class Result extends BroadcastReceiver {
        @Override
        public void onReceive(Context context, Intent intent) {
            int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
            if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
                context.startActivity(confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            } else if (status != PackageInstaller.STATUS_SUCCESS && status != PackageInstaller.STATUS_FAILURE_ABORTED) {
                Toast.makeText(context, "Android non ha installato l’aggiornamento.", Toast.LENGTH_LONG).show();
            }
        }
    }
}
